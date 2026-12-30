import { queueService } from "../server/qstash-service";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import {
  ReminderQueue,
  signedCallback,
  wakeAt,
  type Queue,
} from "../server/qstash";
import { hash, Scheduler } from "../server/push";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Job } from "../src/app/push-schedule";

const week = 7 * 86400000;
const start = Date.parse("2026-04-06T17:04:00.123Z");
const url = "https://preview.example.org/qstash";
const signing = randomBytes(32).toString("hex");
const next = randomBytes(32).toString("hex");
const token = randomBytes(32).toString("hex");
const subscription = {
  endpoint: "https://web.push.apple.com/synthetic",
  keys: { auth: "A".repeat(22), p256dh: "A".repeat(87) },
};
const weekJob: Job = { kind: "injection", at: start, every: 168 };
const body = (ref: string) => JSON.stringify({ ref });
function signed(input: string, key = signing, subject = url) {
  const encode = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const claims = {
    iss: "Upstash",
    sub: subject,
    exp: Math.floor(Date.now() / 1000) + 300,
    nbf: Math.floor(Date.now() / 1000) - 1,
    body: createHash("sha256").update(input).digest("base64url"),
  };
  const raw = encode({ alg: "HS256", typ: "JWT" }) + "." + encode(claims);
  return raw + "." + createHmac("sha256", key).update(raw).digest("base64url");
}
let db: ReminderQueue,
  now: number,
  queue: Queue,
  callback: ReturnType<typeof signedCallback>;
let sent: { at: number; started: number }[],
  published: { ref: string; notBefore: number }[],
  cancelled: string[];
beforeEach(() => {
  now = start - 60000;
  sent = [];
  published = [];
  cancelled = [];
  queue = {
    publish: async (ref, notBefore) => {
      published.push({ ref, notBefore });
      return ref;
    },
    cancel: async (id) => cancelled.push(id),
  };
  db = new ReminderQueue(":memory:", queue, () => now);
  callback = signedCallback(
    db,
    async (_, payload) => {
      sent.push({ at: JSON.parse(payload).at, started: now });
    },
    url,
    signing,
    next,
  );
});
afterEach(() => db.close());
const save = async (jobs: Job[]) => {
  expect(db.replace(token, { subscription, hidden: false, jobs }, true)).toBe(
    true,
  );
  await db.sync(hash(token));
};
test("signature verifies raw body, destination and both keys, with no early or double dispatch", async () => {
  await save([weekJob]);
  const ref = published[0]!.ref;
  expect(published[0]!.notBefore).toBe(Math.ceil(start / 1000));
  const data = body(ref);
  now = start;
  expect(await callback(data, "")).toBe(401);
  expect(await callback(data, signed(data, "unrelated"))).toBe(401);
  expect(
    await callback(
      data,
      signed(data, signing, "https://another.example.org/qstash"),
    ),
  ).toBe(401);
  expect(await callback(data + " ", signed(data))).toBe(401);
  expect(sent).toEqual([]);
  now = start - 1;
  expect(await callback(data, signed(data))).toBe(204);
  expect(sent).toEqual([]);
  const later = body(published[1]!.ref);
  now = start + 990;
  const signature = signed(later, next);
  expect(
    await Promise.all([callback(later, signature), callback(later, signature)]),
  ).toEqual([204, 204]);
  expect(sent).toEqual([{ at: start, started: now }]);
  expect(await callback(later, signature)).toBe(204);
  expect(sent).toHaveLength(1);
});
test("repeated updates replace the last schedule only and cancel messages even if callbacks race", async () => {
  await save([weekJob]);
  await save([weekJob]);
  expect(published).toHaveLength(1);
  const old = published[0]!.ref;
  const edited = { ...weekJob, at: start + 120000 };
  await save([edited]);
  expect(cancelled).toEqual([old]);
  const current = published[1]!.ref;
  now = edited.at;
  await callback(body(old), signed(body(old)));
  expect(sent).toEqual([]);
  db.cancel(token);
  await db.sync(hash(token));
  expect(cancelled).toEqual([old, current]);
  await callback(body(current), signed(body(current)));
  expect(sent).toEqual([]);
});
test("weekly recurrence renews without app launches within seven days, fractional seconds and distant starts", async () => {
  await save([weekJob]);
  for (let i = 0; i < 4; i++) {
    const scheduled = published.at(-1)!;
    expect(scheduled.notBefore - Math.floor(now / 1000)).toBeLessThanOrEqual(
      604800,
    );
    now = scheduled.notBefore * 1000;
    const input = body(scheduled.ref);
    await callback(input, signed(input));
    expect(sent[i]).toEqual({ at: start + i * week, started: now });
    expect(now - (start + i * week)).toBeLessThan(1000);
  }
  await save([{ ...weekJob, at: now + week * 3 + 3600000 }]);
  const checkpoint = published.at(-1)!;
  expect(checkpoint.notBefore - Math.floor(now / 1000)).toBe(604800);
  now = checkpoint.notBefore * 1000;
  await callback(body(checkpoint.ref), signed(body(checkpoint.ref)));
  expect(sent.length).toBe(4);
  expect(published.at(-1)!.notBefore - Math.floor(now / 1000)).toBe(604800);
  expect(wakeAt(now + week + 1000, now)).toBe(Math.floor(now / 1000) + 604800);
});
test("a failed publish is retried without changing the latest appointment", async () => {
  const publish = queue.publish;
  queue.publish = async () => {
    throw new Error("Unavailable");
  };
  await expect(save([weekJob])).rejects.toThrow();
  queue.publish = publish;
  await save([weekJob]);
  expect(published).toHaveLength(1);
  const input = body(published[0]!.ref);
  now = start;
  await callback(input, signed(input));
  expect(sent.length).toBe(1);
});
test("the signed callback only processes its own job, including simultaneous times", async () => {
  await save([weekJob, { kind: "pressure", at: start, every: 24 }]);
  now = start;
  const first = body(published[0]!.ref);
  await callback(first, signed(first));
  expect(sent).toHaveLength(1);
  const second = body(published[1]!.ref);
  await callback(second, signed(second));
  expect(sent).toHaveLength(2);
  expect(published).toHaveLength(4);
});

test("handoff and rollback share the original device, its schedule and its sent ledger", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pulse-handoff-"));
  const path = join(dir, "push.sqlite");
  const legacy = new Scheduler(path);
  const active = new ReminderQueue(path, queue, () => now);
  const db = new DatabaseSync(path);
  const send = async (_: unknown, payload: string) => {
    sent.push({ at: JSON.parse(payload).at, started: now });
    expect(JSON.parse(payload).body).toBe("لديك تذكير");
  };
  const receive = signedCallback(active, send, url, signing, next);
  const original = { subscription, hidden: true, jobs: [weekJob] };
  try {
    expect(legacy.replace(token, original, true)).toBe(true);
    const rows = () => db.prepare("SELECT * FROM devices").all();
    const before = rows();
    await active.prepare();
    expect(rows()).toEqual(before);
    const input = body(published[0]!.ref);
    now = start;
    expect(await receive(input, signed(input))).toBe(503);
    expect(sent).toHaveLength(0);
    await active.switchOwner("qstash");
    expect(rows()).toEqual(before);
    await Promise.all([
      legacy.tick(now, send),
      receive(input, signed(input)),
      receive(input, signed(input)),
    ]);
    expect(sent).toEqual([{ at: start, started: now }]);
    const nextInput = body(published.at(-1)!.ref);
    const after = rows();
    expect(JSON.parse(String(after[0]!.jobs))[0].at).toBe(start + week);
    expect(await active.switchOwner("legacy")).toBe(0);
    expect(rows()).toEqual(after);
    expect(db.prepare("SELECT count(*) AS n FROM sent").get()!.n).toBe(1);
    expect(legacy.replace(token, original, false)).toBe(true);
    await legacy.tick(now, send);
    expect(sent).toHaveLength(1);
    now = start + week;
    await Promise.all([
      receive(nextInput, signed(nextInput)),
      legacy.tick(now, send),
    ]);
    expect(sent.map((s) => s.at)).toEqual([start, start + week]);
    expect(cancelled).toContain(published.at(-1)!.ref);
  } finally {
    db.close();
    active.close();
    legacy.close();
    rmSync(dir, { recursive: true });
  }
});

test("an incomplete queue leaves the legacy sender active", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pulse-stage-"));
  const path = join(dir, "push.sqlite");
  const legacy = new Scheduler(path);
  const active = new ReminderQueue(path, queue, () => now);
  try {
    legacy.replace(
      token,
      { subscription, hidden: false, jobs: [weekJob] },
      true,
    );
    queue.publish = async () => {
      throw new Error("unavailable");
    };
    await expect(active.switchOwner("qstash")).rejects.toThrow();
    expect(active.owner()).toBe("legacy");
    expect((await legacy.tick(start, async () => {})).delivered).toBe(1);
  } finally {
    active.close();
    legacy.close();
    rmSync(dir, { recursive: true });
  }
});

test("the production route stays in standby on first open, including the Passenger alias", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pulse-standby-"));
  const origin = new URL(url).origin;
  writeFileSync(
    join(dir, "qstash.json"),
    JSON.stringify({ token, currentSigningKey: signing, nextSigningKey: next }),
  );
  writeFileSync(
    join(dir, "vapid.json"),
    JSON.stringify({ publicKey: "test", privateKey: "test" }),
  );
  writeFileSync(join(dir, "enrollment"), token);
  const service = queueService(dir, origin, "push.sqlite");
  const legacy = new Scheduler(join(dir, "push.sqlite"));
  try {
    expect(legacy.owner()).toBe("legacy");
    await new Promise<void>((resolve) =>
      service.listen(0, "127.0.0.1", resolve),
    );
    const port = (service.address() as AddressInfo).port;
    const input = body(randomUUID());
    for (const path of ["/qstash", "/push/qstash"]) {
      const post = (signature: string) =>
        fetch("http://127.0.0.1:" + port + path, {
          method: "POST",
          headers: { "upstash-signature": signature },
          body: input,
        });
      expect((await post("")).status).toBe(401);
      expect((await post(signed(input))).status).toBe(204);
    }
    expect(legacy.owner()).toBe("legacy");
  } finally {
    await new Promise<void>((resolve) => service.close(() => resolve()));
    legacy.close();
    rmSync(dir, { recursive: true });
  }
});
