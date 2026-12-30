import { randomUUID } from "node:crypto";
import { Client, Receiver } from "@upstash/qstash";
import { z } from "zod";
import { Scheduler, type Owner, type Subscription } from "./push.ts";
import type { Job, PushKind } from "../src/app/push-schedule";

type Ticket = {
  ref: string;
  device: string;
  at: number;
  kind: PushKind;
  message: string | null;
};
type Sender = (sub: Subscription, body: string) => Promise<unknown>;
export type Queue = {
  publish: (ref: string, notBefore: number) => Promise<string>;
  cancel: (id: string) => Promise<unknown>;
};
const secondsPerWeek = 7 * 24 * 3600;
// QStash accepts UTC seconds. Round up so fractional seconds never fire early.
export function wakeAt(at: number, now: number) {
  return Math.min(
    Math.ceil(at / 1000),
    Math.floor(now / 1000) + secondsPerWeek,
  );
}
export function qstash(token: string, url: string, baseUrl?: string): Queue {
  const client = new Client({ token, baseUrl, devMode: false });
  return {
    publish: async (ref, notBefore) => {
      const reply = await client.publishJSON({
        url,
        body: { ref },
        notBefore,
        deduplicationId: ref,
        retries: 3,
      });
      return reply.messageId;
    },
    cancel: (id) => client.messages.cancel(id),
  };
}

export class ReminderQueue extends Scheduler {
  private queue: Queue;
  private clock: () => number;
  constructor(
    path: string,
    queue: Queue,
    clock = Date.now,
    initial: Owner = "qstash",
  ) {
    super(path, initial);
    this.queue = queue;
    this.clock = clock;
    this.db.exec(`CREATE TABLE IF NOT EXISTS wakeups(
      ref TEXT PRIMARY KEY,device TEXT,kind TEXT,at INTEGER,message TEXT,
      UNIQUE(device,kind,at)
    )`);
  }

  // Both workers share the same SQLite file and the same occurrence ledger.
  async prepare() {
    const devices = this.db
      .prepare("SELECT id FROM devices UNION SELECT device FROM wakeups")
      .all();
    for (const { id } of devices) await this.sync(String(id));
  }
  async switchOwner(owner: Owner) {
    if (owner === "qstash") await this.prepare();
    const retired = this.transaction(() => {
      if (owner === "qstash") {
        const devices = this.db.prepare("SELECT id,jobs FROM devices").all();
        const ready = this.db.prepare(
          "SELECT 1 FROM wakeups WHERE device=? AND kind=? AND at=? AND message IS NOT NULL",
        );
        for (const device of devices) {
          const jobs: Job[] = JSON.parse(String(device.jobs));
          if (jobs.some((j) => !ready.get(String(device.id), j.kind, j.at)))
            throw new Error("Incomplete schedule");
        }
      }
      this.db
        .prepare("UPDATE dispatch_control SET owner=? WHERE slot=1")
        .run(owner);
      if (owner === "qstash") return [];
      const retired = this.db
        .prepare("SELECT message FROM wakeups WHERE message IS NOT NULL")
        .all();
      this.db.exec("DELETE FROM wakeups");
      return retired;
    });
    const cancelled = await Promise.allSettled(
      retired.map((row) => this.queue.cancel(String(row.message))),
    );
    return cancelled.filter((result) => result.status === "rejected").length;
  }
  // The database is authoritative. A remote wake-up cannot carry health data
  // or override a later edit. Only the random reference goes to QStash.
  async sync(device: string) {
    const { stale, missing } = this.transaction(() => {
      const row = this.db
        .prepare("SELECT jobs FROM devices WHERE id=?")
        .get(device);
      const jobs: Job[] = row ? JSON.parse(String(row.jobs)) : [];
      const tickets = this.db
        .prepare("SELECT * FROM wakeups WHERE device=?")
        .all(device) as Ticket[];
      const stale = tickets.filter(
        (t) => !jobs.some((j) => j.at === t.at && j.kind === t.kind),
      );
      for (const t of stale)
        this.db.prepare("DELETE FROM wakeups WHERE ref=?").run(t.ref);
      for (const j of jobs) {
        this.db
          .prepare(
            "INSERT OR IGNORE INTO wakeups(ref,device,kind,at) VALUES(?,?,?,?)",
          )
          .run(randomUUID(), device, j.kind, j.at);
      }
      const missing = this.db
        .prepare("SELECT * FROM wakeups WHERE device=? AND message IS NULL")
        .all(device) as Ticket[];
      return { stale, missing };
    });
    // Cancel by ID only. A callback racing cancellation sees no matching ticket.
    await Promise.allSettled(
      stale.filter((t) => t.message).map((t) => this.queue.cancel(t.message!)),
    );
    for (const t of missing) {
      const id = await this.queue.publish(t.ref, wakeAt(t.at, this.clock()));
      const kept = this.db
        .prepare("UPDATE wakeups SET message=? WHERE ref=?")
        .run(id, t.ref);
      if (!kept.changes) await this.queue.cancel(id).catch(() => {});
    }
  }
  async dispatch(ref: string, send: Sender) {
    const ticket = this.db
      .prepare("SELECT * FROM wakeups WHERE ref=?")
      .get(ref) as Ticket | undefined;
    if (!ticket) return "stale";
    if (this.owner() !== "qstash") return "standby";
    const now = this.clock();
    if (now < ticket.at) {
      // A far-future event may require a renewal before the final date.
      this.db
        .prepare("UPDATE wakeups SET ref=?,message=NULL WHERE ref=?")
        .run(randomUUID(), ref);
      await this.sync(ticket.device);
      return "early";
    }
    const result = await this.tick(now, send, {
      id: ticket.device,
      kind: ticket.kind,
      at: ticket.at,
    });
    // If publishing fails the consumed reference remains available for retries.
    await this.sync(ticket.device);
    if (result.failed) return "failed";
    return result.delivered ? "sent" : "skipped";
  }
}
const bodySchema = z.strictObject({ ref: z.uuid() });
export function signedCallback(
  scheduler: ReminderQueue,
  send: Sender,
  url: string,
  currentSigningKey: string,
  nextSigningKey: string,
) {
  const verifier = new Receiver({
    currentSigningKey,
    nextSigningKey,
    devMode: false,
  });
  return async (body: string, signature: string) => {
    try {
      await verifier.verify({ body, signature, url });
    } catch {
      return 401;
    }
    let ref: string;
    try {
      ref = bodySchema.parse(JSON.parse(body)).ref;
    } catch {
      return 400;
    }
    const outcome = await scheduler.dispatch(ref, send);
    return outcome === "failed" || outcome === "standby" ? 503 : 204;
  };
}
