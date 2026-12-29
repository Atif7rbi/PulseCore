import { afterEach, beforeEach, expect, test } from "vitest";
import { createHash, createHmac, randomBytes } from "node:crypto";
import {
  ReminderQueue,
  signedCallback,
  wakeAt,
  type Queue,
} from "../server/qstash";
import { hash } from "../server/push";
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
