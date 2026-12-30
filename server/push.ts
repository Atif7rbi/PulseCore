import { createHash, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { IncomingMessage, ServerResponse } from "node:http";
import webpush from "web-push";
import { z } from "zod";
import type { Job, PushKind } from "../src/app/push-schedule";

const labels: Record<Exclude<PushKind, "fasting">, string> = {
  injection: "موعد الحقنة الأسبوعية",
  medication: "موعد الدواء",
  pressure: "وقت قياس الضغط",
  weight: "وقت قياس الوزن",
  water: "وقت شرب الماء",
  backup: "موعد النسخ الاحتياطي",
};
const hour = 3600000;
const timestamp = z.number().int().positive().max(8640000000000000);
const job = z
  .strictObject({
    kind: z.enum([
      "injection",
      "medication",
      "pressure",
      "weight",
      "water",
      "backup",
      "fasting",
    ]),
    at: timestamp,
    every: z.union([z.literal(2), z.literal(4), z.literal(24), z.literal(168)]),
    hours: z.number().int().positive().max(1000000).optional(),
    until: timestamp.optional(),
  })
  .refine((j) => {
    if (j.kind === "fasting")
      return (
        (j.every === 2 || j.every === 4) &&
        !!j.hours &&
        j.hours % j.every === 0 &&
        !j.until
      );
    if (j.hours || (j.until && (j.kind !== "medication" || j.until <= j.at)))
      return false;
    return (
      j.every === (j.kind === "medication" || j.kind === "injection" ? 168 : 24)
    );
  });
const endpoint = z
  .url()
  .max(2048)
  .refine((value) => {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      !u.hash &&
      (u.hostname === "web.push.apple.com" ||
        u.hostname.endsWith(".push.apple.com") ||
        u.hostname === "fcm.googleapis.com" ||
        u.hostname === "updates.push.services.mozilla.com")
    );
  });
const subscription = z.strictObject({
  endpoint,
  keys: z.strictObject({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});
const input = z.strictObject({
  subscription,
  hidden: z.boolean(),
  jobs: z.array(job).max(2048),
});
export type Subscription = z.infer<typeof subscription>;
type Device = {
  id: string;
  subscription: string;
  hidden: number;
  jobs: string;
};
export const hash = (key: string) =>
  createHash("sha256").update(key).digest("hex");
export function matches(a: string, b: string) {
  return (
    !!a && !!b && timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)))
  );
}
export function payload(job: Job, hidden: boolean) {
  return JSON.stringify({
    kind: job.kind,
    at: job.at,
    body: hidden
      ? "لديك تذكير"
      : job.kind === "fasting"
        ? "مرّت " + job.hours + " ساعات على بدء الصيام"
        : labels[job.kind],
  });
}
export type Owner = "legacy" | "qstash";
export class Scheduler {
  protected db: DatabaseSync;
  constructor(path: string, initial: Owner = "legacy") {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS dispatch_control(slot INTEGER PRIMARY KEY CHECK(slot=1),owner TEXT NOT NULL CHECK(owner IN ('legacy','qstash')));
      CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,endpoint TEXT UNIQUE,subscription TEXT,hidden INTEGER,jobs TEXT);
      CREATE TABLE IF NOT EXISTS sent(id TEXT,kind TEXT,at INTEGER,PRIMARY KEY(id,kind,at));
      CREATE TABLE IF NOT EXISTS revoked(id TEXT PRIMARY KEY,at INTEGER);`);
    this.db
      .prepare("INSERT OR IGNORE INTO dispatch_control VALUES(1,?)")
      .run(initial);
  }
  owner(): Owner {
    return this.db
      .prepare("SELECT owner FROM dispatch_control WHERE slot=1")
      .get()!.owner as Owner;
  }
  close() {
    this.db.close();
  }
  protected transaction<T>(fn: () => T) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  replace(token: string, body: unknown, enroll: boolean) {
    const data = input.parse(body);
    const id = hash(token);
    return this.transaction(() => {
      const prior = this.db
        .prepare("SELECT endpoint FROM devices WHERE id=?")
        .get(id);
      if (
        !prior &&
        (!enroll || this.db.prepare("SELECT 1 FROM revoked WHERE id=?").get(id))
      )
        return false;
      const endpoint = hash(data.subscription.endpoint);
      if (prior && prior.endpoint !== endpoint) return false;
      const owner = this.db
        .prepare("SELECT id FROM devices WHERE endpoint=?")
        .get(endpoint);
      if (owner && owner.id !== id) return false;
      this.db
        .prepare("INSERT OR REPLACE INTO devices VALUES(?,?,?,?,?)")
        .run(
          id,
          endpoint,
          JSON.stringify(data.subscription),
          Number(data.hidden),
          JSON.stringify(data.jobs),
        );
      return true;
    });
  }
  cancel(token: string) {
    const id = hash(token);
    this.transaction(() => {
      const removed = this.db.prepare("DELETE FROM devices WHERE id=?").run(id);
      if (removed.changes)
        this.db
          .prepare("INSERT OR REPLACE INTO revoked VALUES(?,?)")
          .run(id, Date.now());
      this.db.prepare("DELETE FROM sent WHERE id=?").run(id);
    });
  }
  async tick(
    now: number,
    send: (sub: Subscription, body: string) => Promise<unknown>,
    target?: { id: string; at: number; kind: PushKind },
  ) {
    const pending = this.transaction(() => {
      const queue: {
        id: string;
        sub: Subscription;
        job: Job;
        revision: string;
      }[] = [];
      if (this.owner() !== (target ? "qstash" : "legacy")) return queue;
      this.db.prepare("DELETE FROM sent WHERE at<?").run(now - 24 * hour);
      this.db.prepare("DELETE FROM revoked WHERE at<?").run(now - 24 * hour);
      for (const device of this.db
        .prepare("SELECT * FROM devices")
        .all() as Device[]) {
        if (target && device.id !== target.id) continue;
        const jobs = JSON.parse(device.jobs) as Job[];
        const future: Job[] = [];
        const due: Job[] = [];
        for (const j of jobs) {
          if (
            j.at > now ||
            (target && (j.kind !== target.kind || j.at !== target.at))
          ) {
            future.push(j);
            continue;
          }
          const steps = Math.floor((now - j.at) / (j.every * hour)) + 1;
          const next = { ...j, at: j.at + steps * j.every * hour };
          if (j.hours) next.hours = j.hours + steps * j.every;
          if (!next.until || next.at < next.until) future.push(next);
          if (now - j.at > 10 * 60000) continue;
          const first = this.db
            .prepare("INSERT OR IGNORE INTO sent VALUES(?,?,?)")
            .run(device.id, j.kind, j.at);
          if (first.changes) due.push(j);
        }
        const revision = JSON.stringify(future);
        if (revision !== device.jobs)
          this.db
            .prepare("UPDATE devices SET jobs=? WHERE id=?")
            .run(revision, device.id);
        for (const job of due)
          queue.push({
            id: device.id,
            sub: JSON.parse(device.subscription),
            job,
            revision,
          });
      }
      return queue;
    });
    let delivered = 0,
      failed = 0;
    for (const item of pending) {
      const device = this.db
        .prepare("SELECT hidden, jobs FROM devices WHERE id=?")
        .get(item.id);
      if (!device || device.jobs !== item.revision) continue;
      try {
        await send(item.sub, payload(item.job, !!device.hidden));
        delivered++;
      } catch (e) {
        failed++;
        if (
          [404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)
        ) {
          this.db.prepare("DELETE FROM devices WHERE id=?").run(item.id);
        }
      }
    }
    return { delivered, failed };
  }
}
export function sender(
  keys: { publicKey: string; privateKey: string },
  subject: string,
) {
  return (sub: Subscription, body: string) =>
    webpush.sendNotification(sub, body, {
      vapidDetails: { subject, ...keys },
      TTL: 600,
      urgency: "high",
      timeout: 12000,
    });
}
export async function api(
  req: IncomingMessage,
  res: ServerResponse,
  db: Scheduler,
  publicKey: string,
  enroll: boolean,
  pairing = false,
  sync?: (id: string) => Promise<void>,
) {
  const done = (code: number, body = "") => {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(body);
  };
  if (req.url === "/push/config" && req.method === "GET")
    return done(200, JSON.stringify({ publicKey, pairing }));
  if (req.url !== "/push" || !["PUT", "DELETE"].includes(req.method ?? ""))
    return done(404);
  const token = req.headers.authorization?.match(
    /^Bearer ([a-f0-9]{64})$/,
  )?.[1];
  if (!token) return done(401);
  if (req.method === "DELETE") {
    db.cancel(token);
    if (sync) await sync(hash(token));
    return done(204);
  }
  if (req.headers["content-type"] !== "application/json") return done(415);
  let raw = "";
  req.setEncoding("utf8");
  for await (const part of req) {
    raw += part;
    if (raw.length > 262144) return done(413);
  }
  try {
    if (
      !db.replace(
        token,
        JSON.parse(raw),
        enroll && req.headers["x-pulse-enrollment"] !== undefined,
      )
    )
      return done(403);
    if (sync) await sync(hash(token));
    return done(204);
  } catch (e) {
    return done(
      e instanceof z.ZodError || e instanceof SyntaxError ? 400 : 503,
    );
  }
}
