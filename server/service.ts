import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { api, matches, Scheduler, sender } from "./push.ts";
import { openQueue, queueService } from "./qstash-service.ts";

process.umask(0o077);
const dir = process.env.PULSE_PUSH_DIR;
const subject = process.env.PULSE_PUSH_SUBJECT;
if (!dir || !subject)
  throw new Error("Missing private directory or VAPID contact");
const keys = JSON.parse(readFileSync(dir + "/vapid.json", "utf8"));
const action = process.argv[2];
const db = new Scheduler(dir + "/push.sqlite");
if (action === "tick") {
  const result = await db.tick(Date.now(), sender(keys, subject));
  db.close();
  if (result.failed) process.exitCode = 1;
} else if (action === "activate-qstash" || action === "rollback-qstash") {
  db.close();
  const { scheduler } = openQueue(dir, subject, "push.sqlite");
  try {
    const failures = await scheduler.switchOwner(
      action === "activate-qstash" ? "qstash" : "legacy",
    );
    console.log(scheduler.owner(), "unconfirmed cancellations", failures);
    if (failures) process.exitCode = 1;
  } finally {
    scheduler.close();
  }
} else if (process.env.PULSE_QSTASH === "1") {
  db.close();
  queueService(dir, subject, "push.sqlite").listen(
    Number(process.env.PORT ?? 4326),
    "127.0.0.1",
  );
} else {
  const enrollment = readFileSync(dir + "/enrollment", "utf8").trim();
  if (enrollment.length < 32) throw new Error("Invalid enrollment key");
  createServer((req, res) => {
    const approved = matches(
      req.headers["x-pulse-enrollment"]?.toString() ?? "",
      enrollment,
    );
    void api(req, res, db, keys.publicKey, approved, true).catch(() => {
      res.writeHead(503);
      res.end();
    });
  }).listen(Number(process.env.PORT ?? 4326), "127.0.0.1");
}
