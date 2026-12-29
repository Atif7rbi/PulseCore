import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { api, matches, Scheduler, sender } from "./push.ts";

process.umask(0o077);
const dir = process.env.PULSE_PUSH_DIR;
const subject = process.env.PULSE_PUSH_SUBJECT;
if (!dir || !subject)
  throw new Error("Missing private directory or VAPID contact");
const keys = JSON.parse(readFileSync(dir + "/vapid.json", "utf8"));
const db = new Scheduler(dir + "/push.sqlite");
if (process.argv[2] === "tick") {
  const result = await db.tick(Date.now(), sender(keys, subject));
  db.close();
  if (result.failed) process.exitCode = 1;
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
