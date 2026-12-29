import { readFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { api, matches, sender } from "./push.ts";
import { qstash, ReminderQueue, signedCallback } from "./qstash.ts";

export function queueService(dir: string, origin: string) {
  const url = new URL("/qstash", origin).href;
  const { token, currentSigningKey, nextSigningKey, baseUrl } = JSON.parse(
    readFileSync(dir + "/qstash.json", "utf8"),
  );
  if (!token || !currentSigningKey || !nextSigningKey)
    throw new Error("Missing QStash credentials");
  const keys = JSON.parse(readFileSync(dir + "/vapid.json", "utf8"));
  const enrollment = readFileSync(dir + "/enrollment", "utf8").trim();
  const scheduler = new ReminderQueue(
    dir + "/queue.sqlite",
    qstash(token, url, baseUrl),
  );
  const send = sender(keys, "https://pulse.sewarsky.online");
  const callback = signedCallback(
    scheduler,
    async (sub, payload) => {
      const started = Date.now();
      const { at } = JSON.parse(payload);
      if (started < at) throw new Error("Early dispatch");
      console.log(JSON.stringify({ at, started, delayMs: started - at }));
      const result = await send(sub, payload);
      console.log("Web Push HTTP", result.statusCode);
    },
    url,
    currentSigningKey,
    nextSigningKey,
  );
  const server = createServer(
    async (req: IncomingMessage, res: ServerResponse) => {
      try {
        if (req.method === "POST" && req.url === "/qstash") {
          let raw = "";
          req.setEncoding("utf8");
          for await (const chunk of req) {
            raw += chunk;
            if (raw.length > 2048) {
              res.writeHead(413);
              res.end();
              return;
            }
          }
          const status = await callback(
            raw,
            String(req.headers["upstash-signature"] ?? ""),
          );
          res.writeHead(status);
          res.end();
          return;
        }
        const approved = matches(
          String(req.headers["x-pulse-enrollment"] ?? ""),
          enrollment,
        );
        await api(req, res, scheduler, keys.publicKey, approved, true, (id) =>
          scheduler.sync(id),
        );
      } catch {
        res.writeHead(503);
        res.end();
      }
    },
  );
  server.on("close", () => scheduler.close());
  return server;
}
