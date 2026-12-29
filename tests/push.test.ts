import { expect, test } from "vitest";
import {
  pushSchedule,
  nextToday,
  nextFasting,
  type Job,
} from "../src/app/push-schedule";
import { defaultRules } from "../src/app/reminders";
import type { Data } from "../src/app/data";
import { Scheduler, payload } from "../server/push";
import { createServer } from "node:http";
import { api } from "../server/push";
const hour = 3600000;
const now = Date.parse("2026-04-06T17:00:00.000Z");
const meta = {
  id: crypto.randomUUID(),
  createdAt: new Date(now).toISOString(),
  updatedAt: new Date(now).toISOString(),
};
const empty: Data = {
  bp: [],
  weights: [],
  meds: [],
  logs: [],
  changes: [],
  fasts: [],
  extra: [],
};
const sub = {
  endpoint: "https://web.push.apple.com/synthetic",
  keys: { p256dh: "A".repeat(87), auth: "A".repeat(22) },
};
const token = "a".repeat(64);
test("fasting schedules only the next milestone, recalculates edits and cancels on end or deletion", () => {
  const startAt = new Date(now - 5 * hour).toISOString();
  const active = { ...meta, startAt };
  const data = { ...empty, fasts: [active] };
  expect(nextFasting(data, 2, now)).toEqual({
    kind: "fasting",
    hours: 6,
    at: now + hour,
    every: 2,
  });
  expect(nextFasting(data, 4, now)?.at).toBe(now + 3 * hour);
  expect(nextFasting(data, 2, now + hour)?.hours).toBe(8);
  expect(
    nextFasting(
      {
        ...empty,
        fasts: [
          {
            ...active,
            startAt: new Date(now - 3 * hour + 12000).toISOString(),
          },
        ],
      },
      2,
      now,
    )?.at,
  ).toBe(now + hour + 12000);
  expect(nextFasting(data, 0, now)).toBeUndefined();
  for (const record of [
    { ...active, endAt: meta.createdAt },
    { ...active, deletedAt: meta.createdAt },
  ])
    expect(
      pushSchedule(
        { ...empty, fasts: [record] },
        { ...defaultRules, fasting: 2 },
        now,
      ),
    ).toEqual([]);
});
test("Riyadh day, privacy filtering, prescription change and completed records", () => {
  const rules = {
    ...defaultRules,
    injection: { enabled: true, weekday: 1, time: "20:04" },
  };
  const med = {
    ...meta,
    state: "active" as const,
    name: "اسم خاص",
    prescription: {
      dosage: "جرعة",
      schedule: { frequency: "weekly" as const, days: [1], times: ["20:15"] },
    },
  };
  const data = { ...empty, meds: [med] };
  expect(nextToday(data, rules, now)?.time).toBe("20:04");
  expect(nextToday(data, rules, now + 4 * 60000)?.time).toBe("20:15");
  const jobs = pushSchedule(data, rules, now);
  expect(jobs).toEqual([
    { kind: "injection", at: now + 240000, every: 168 },
    { kind: "medication", at: now + 900000, every: 168 },
  ]);
  expect(JSON.stringify(jobs)).not.toMatch(/اسم|جرعة|[a-f0-9]{8}-/);
  const logged = {
    ...data,
    logs: [
      {
        ...meta,
        medicationId: med.id,
        scheduledAt: new Date(now + 900000).toISOString(),
        takenAt: meta.createdAt,
        status: "taken" as const,
        dosageSnapshot: "جرعة",
      },
    ],
  };
  expect(
    pushSchedule(logged, rules, now).some((j) => j.at === now + 900000),
  ).toBe(false);
  const changed = {
    ...med.prescription,
    schedule: { ...med.prescription.schedule, times: ["21:00"] },
  };
  const revised = {
    ...empty,
    meds: [{ ...med, prescription: changed }],
    changes: [
      {
        ...meta,
        medicationId: med.id,
        previous: med.prescription,
        updated: changed,
        effectiveAt: new Date(now + 600000).toISOString(),
      },
    ],
  };
  expect(pushSchedule(revised, defaultRules, now).map((j) => j.at)).toEqual([
    now + hour,
  ]);
  expect(
    pushSchedule(
      { ...empty, meds: [{ ...med, state: "archived" }] },
      defaultRules,
      now,
    ),
  ).toEqual([]);
  expect(pushSchedule(data, rules, now + 240000)[0]!.kind).toBe("medication");
  expect(nextToday(empty, rules, now + hour * 4)).toBeUndefined();
});
test("scheduler replaces, deduplicates, repeats and cancels, without names in payloads", async () => {
  const db = new Scheduler(":memory:");
  const messages: string[] = [];
  const send = async (_: unknown, body: string) => {
    messages.push(JSON.parse(body).body);
  };
  const fasting: Job = { kind: "fasting", at: now, every: 2, hours: 4 };
  const injection: Job = { kind: "injection", at: now, every: 168 };
  const device = {
    subscription: sub,
    hidden: false,
    jobs: [injection, fasting, fasting],
  };
  try {
    expect(db.replace(token, device, false)).toBe(false);
    expect(db.replace(token, device, true)).toBe(true);
    expect(db.replace("b".repeat(64), device, true)).toBe(false);
    expect(() =>
      db.replace(token, { ...device, name: "خاص" }, false),
    ).toThrow();
    expect(() =>
      db.replace(
        token,
        {
          ...device,
          subscription: { ...sub, endpoint: "https://example.org/" },
        },
        false,
      ),
    ).toThrow();
    await db.tick(now - 1, send);
    expect(messages).toEqual([]);
    await Promise.all([db.tick(now, send), db.tick(now, send)]);
    expect(messages).toEqual([
      "موعد الحقنة الأسبوعية",
      "مرّت 4 ساعات على بدء الصيام",
    ]);
    db.replace(token, device, false);
    await db.tick(now, send);
    expect(messages).toHaveLength(2);
    await db.tick(now + 2 * hour, send);
    expect(messages[2]).toBe("مرّت 6 ساعات على بدء الصيام");
    db.replace(
      token,
      { ...device, hidden: true, jobs: [{ ...injection, at: now + 4 * hour }] },
      false,
    );
    await db.tick(now + 4 * hour, send);
    expect(messages[3]).toBe("لديك تذكير");
    db.cancel(token);
    await db.tick(now + 172 * hour, send);
    expect(messages).toHaveLength(4);
    expect(db.replace(token, device, true)).toBe(false);
    expect(
      JSON.parse(payload({ kind: "medication", at: now, every: 168 }, false))
        .body,
    ).toBe("موعد الدواء");
  } finally {
    db.close();
  }
});
test("HTTP enrollment and device authorization, update and revocation", async () => {
  const db = new Scheduler(":memory:");
  const server = createServer(
    (req, res) =>
      void api(
        req,
        res,
        db,
        "test",
        req.headers["x-pulse-enrollment"] === "test",
      ),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string")
    throw Error("Missing loopback address");
  const url = "http://127.0.0.1:" + addr.port + "/push";
  const send = async (id: string, enroll = false, method = "PUT") =>
    (
      await fetch(url, {
        method,
        headers: {
          authorization: "Bearer " + id,
          "content-type": "application/json",
          ...(enroll ? { "x-pulse-enrollment": "test" } : {}),
        },
        body:
          method === "PUT"
            ? JSON.stringify({
                subscription: sub,
                hidden: true,
                jobs: [{ kind: "pressure", at: now, every: 24 }],
              })
            : undefined,
      })
    ).status;
  try {
    expect(await send("")).toBe(401);
    expect(await send(token)).toBe(403);
    expect(await send(token, true)).toBe(204);
    expect(await send("b".repeat(64))).toBe(403);
    expect(await send(token)).toBe(204);
    await send("b".repeat(64), false, "DELETE");
    expect((await db.tick(now, async () => {})).delivered).toBe(1);
    expect(await send(token, false, "DELETE")).toBe(204);
    expect((await db.tick(now + 24 * hour, async () => {})).delivered).toBe(0);
    expect(await send(token)).toBe(403);
  } finally {
    server.close();
    server.closeAllConnections();
    db.close();
  }
});
