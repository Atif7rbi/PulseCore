import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import { LocalRecords } from "../src/db/database";
import { exportBackup, inspectBackup } from "../src/db/backup";
import { fields, reminderRules } from "../src/db/models";
import { rotatingTopic, topics } from "../src/app/education";
import { lastMeal, since } from "../src/app/session";
import { dueReminders, defaultRules } from "../src/app/reminders";
import type { Data, Extra } from "../src/app/data";
const midnight = "2026-04-05T21:00:00.000Z";
const now = Date.parse(midnight);
const empty: Data = {
  bp: [],
  weights: [],
  meds: [],
  logs: [],
  changes: [],
  extra: [],
  fasts: [],
};
const metadata = {
  createdAt: midnight,
  updatedAt: midnight,
  id: crypto.randomUUID(),
};
const rules = {
  ...defaultRules,
  injection: { enabled: true, weekday: 1, time: "00:00" },
  water: { enabled: true, times: ["00:00", "01:00"] },
  pressure: { enabled: true, times: ["00:00"] },
  weight: { enabled: true, times: ["00:00"] },
  backup: { enabled: true, times: ["00:00"] },
};
test("educational rotation uses session age only, every card stays available", () => {
  expect(topics).toHaveLength(10);
  expect(rotatingTopic(undefined, now)).toBe(0);
  expect(rotatingTopic(midnight, now + 3599999)).toBe(0);
  expect(rotatingTopic(midnight, now + 3600000)).toBe(1);
  expect(rotatingTopic(midnight, now + 10 * 3600000)).toBe(0);
  for (const topic of topics) {
    expect(topic.url).toMatch(/^https:\/\//);
    expect(topic.body).not.toMatch(
      /بعد .*ساعة|نسبة حرق|إنجاز|استمر|بدأ جسمك|الآن يدخل|التهام ذاتي/,
    );
  }
});
test("latest meal excludes water, beverages, removed and future records", () => {
  const meal = (
    time: string,
    type: "فطور" | "مشروب",
    deletedAt?: string,
  ): Extra => ({
    time,
    title: "اختبار",
    kind: "وجبة",
    value: type,
    entry: {
      kind: "وجبة",
      row: {
        ...metadata,
        eatenAt: time,
        type,
        contents: "اختبار",
        name: "اختبار",
        deletedAt,
      },
    },
  });
  const first = meal("2026-04-05T19:30:00.000Z", "فطور");
  const entries = [
    meal(midnight, "مشروب"),
    meal("2026-04-05T20:00:00.000Z", "فطور", midnight),
    meal("2026-04-06T20:00:00.000Z", "فطور"),
    first,
  ];
  expect(lastMeal(entries, now)).toBe(first);
  expect(since(first.time, now)).toBe("01:30:00");
  expect(since(midnight, now + 86461000)).toBe("24:01:01");
  expect(lastMeal([], now)).toBeUndefined();
});
test("Riyadh midnight, daily times, weekly injections and deduplication", () => {
  expect(dueReminders(empty, rules, now - 1).map((x) => x.kind)).not.toContain(
    "injection",
  );
  const monday = dueReminders(empty, rules, now);
  expect(monday.map((x) => x.kind).sort()).toEqual([
    "backup",
    "injection",
    "pressure",
    "water",
    "weight",
  ]);
  expect(
    dueReminders(empty, rules, now + 3600000).filter((x) => x.kind === "water"),
  ).toHaveLength(2);
  expect(
    dueReminders(empty, rules, now + 86400000).some(
      (x) => x.kind === "injection",
    ),
  ).toBe(false);
  expect(
    dueReminders(empty, rules, now + 7 * 86400000).some(
      (x) => x.kind === "injection",
    ),
  ).toBe(true);
  const duplicated = {
    ...rules,
    water: { enabled: true, times: ["00:00", "00:00"] },
  };
  expect(reminderRules.safeParse(duplicated).success).toBe(false);
  expect(
    dueReminders(empty, duplicated, now).filter((x) => x.kind === "water"),
  ).toHaveLength(1);
  expect(
    dueReminders(
      {
        ...empty,
        extra: [{ kind: "حقنة", time: midnight, title: "اختبار", value: "" }],
      },
      rules,
      now,
    ).some((x) => x.kind === "injection"),
  ).toBe(false);
  expect(dueReminders(empty, defaultRules, now)).toEqual([]);
});
test("daily and weekly dose reminders use effective prescriptions and exclude logged or archived doses", () => {
  const med = {
    ...metadata,
    name: "اختبار",
    state: "active" as const,
    prescription: {
      dosage: "A",
      schedule: { frequency: "daily" as const, times: ["00:00", "01:00"] },
    },
  };
  const weekly = {
    ...med,
    id: crypto.randomUUID(),
    prescription: {
      dosage: "B",
      schedule: { frequency: "weekly" as const, days: [1], times: ["00:00"] },
    },
  };
  const data = { ...empty, meds: [med, weekly] };
  expect(dueReminders(data, defaultRules, now)).toHaveLength(2);
  expect(dueReminders(data, defaultRules, now + 3600000)).toHaveLength(3);
  expect(dueReminders(data, defaultRules, now + 86400000)).toHaveLength(1);
  const log = {
    ...metadata,
    id: crypto.randomUUID(),
    medicationId: med.id,
    scheduledAt: midnight,
    takenAt: midnight,
    status: "taken" as const,
    dosageSnapshot: "A",
  };
  expect(
    dueReminders({ ...data, logs: [log] }, defaultRules, now),
  ).toHaveLength(1);
  expect(
    dueReminders(
      { ...data, meds: [{ ...med, state: "archived" }] },
      defaultRules,
      now,
    ),
  ).toHaveLength(0);
  expect(
    dueReminders(data, { ...defaultRules, medication: false }, now),
  ).toEqual([]);
  const updated = {
    ...med.prescription,
    schedule: { ...med.prescription.schedule, times: ["02:00"] },
  };
  const change = {
    ...metadata,
    id: crypto.randomUUID(),
    medicationId: med.id,
    effectiveAt: "2026-04-05T21:30:00.000Z",
    previous: med.prescription,
    updated,
  };
  const changed = {
    ...empty,
    meds: [{ ...med, prescription: updated }],
    changes: [change],
  };
  expect(
    dueReminders(changed, defaultRules, now + 7200000).map((x) => x.time),
  ).toEqual(["00:00", "02:00"]);
});
test("optional reminder preferences preserve older settings and survive encrypted backup and reopen", async () => {
  const db = new LocalRecords();
  try {
    const base = fields.settings.parse({
      appearance: "dark",
      timeFormat: "24h",
      weightUnit: "kg",
      lengthUnit: "cm",
      cards: [],
      reminders: { enabled: true, times: ["07:30"] },
      privacy: { hideValues: false },
      backup: { encrypted: true },
      onboardingComplete: true,
    });
    const old = await db.create("settings", base);
    const snapshot = await exportBackup(db);
    await db.update("settings", old.id, {
      ...base,
      reminders: { ...base.reminders, rules },
    });
    const encrypted = await exportBackup(db, "synthetic-test");
    await (await inspectBackup(snapshot)).restore(db);
    expect((await db.current("settings"))?.reminders).toEqual(base.reminders);
    await (await inspectBackup(encrypted, "synthetic-test")).restore(db);
    db.close();
    const next = new LocalRecords();
    try {
      expect((await next.current("settings"))?.reminders).toEqual({
        ...base.reminders,
        rules,
      });
      expect((await next.open()).version).toBe(2);
    } finally {
      next.close();
    }
  } finally {
    db.close();
    indexedDB.deleteDatabase("PulseCoreDB");
  }
}, 15000);
test("weekly reminder reviews early and late records across Riyadh Sunday/Monday without assigning a dose", () => {
  const injection = (
    time: string,
    confirmed = true,
    deletedAt?: string,
  ): Extra => ({
    kind: "حقنة",
    time,
    title: "اختبار",
    value: "",
    entry: {
      kind: "حقنة",
      row: {
        ...metadata,
        injectedAt: time,
        deletedAt,
        prescribedMg: 2.5,
        site: "الذراع",
        ...(confirmed
          ? { confirmed: true, actualMg: 2.5 }
          : { confirmed: false }),
      },
    },
  });
  const at = (date: string, extra: Extra[], weekday = 1) =>
    dueReminders(
      { ...empty, extra },
      { ...defaultRules, injection: { enabled: true, weekday, time: "00:00" } },
      Date.parse(date),
    )[0];
  const sunday = injection("2026-04-05T20:59:00.000Z");
  const late = injection("2026-04-01T15:00:00.000Z");
  const future = injection("2026-04-06T21:00:00.000Z");
  const deleted = injection(midnight, true, midnight);
  for (const entry of [sunday, late]) {
    expect(at(midnight, [future, deleted, entry])).toMatchObject({
      title: "مراجعة سجل الحقن",
      latestInjection: entry.time,
    });
  }
  expect(at(midnight, [late, sunday])?.latestInjection).toBe(sunday.time);
  expect(at(midnight, [injection(midnight)])).toBeUndefined();
  expect(at(midnight, [injection(midnight, false)])).toMatchObject({
    title: "مراجعة سجل الحقن",
    latestInjection: midnight,
  });
  expect(at(midnight, [deleted, future])?.latestInjection).toBeUndefined();
  const sameDay = {
    ...defaultRules,
    injection: { enabled: true, weekday: 1, time: "09:00" },
  };
  const afterSlot = Date.parse("2026-04-06T08:00:00.000Z");
  expect(
    dueReminders(
      { ...empty, extra: [injection(midnight)] },
      sameDay,
      afterSlot,
    )[0]?.title,
  ).toBe("مراجعة سجل الحقن");
  expect(
    dueReminders(
      { ...empty, extra: [injection("2026-04-06T07:30:00.000Z")] },
      sameDay,
      afterSlot,
    ),
  ).toHaveLength(0);
  const nextSunday = "2026-04-11T21:00:00.000Z";
  expect(at(nextSunday, [injection(midnight)], 7)).toMatchObject({
    title: "مراجعة سجل الحقن",
    latestInjection: midnight,
  });
});
test("backup initiation satisfies elapsed Riyadh slots only, never future or previous-day slots", () => {
  const schedule = {
    ...defaultRules,
    backup: { enabled: true, times: ["00:00", "10:00", "15:00"] },
  };
  const at = (instant: string, started?: string) =>
    dueReminders(empty, schedule, Date.parse(instant), started).map(
      (x) => x.time,
    );
  const start = "2026-04-06T07:30:00.000Z";
  expect(at(start)).toEqual(["00:00", "10:00"]);
  expect(at(start, start)).toEqual([]);
  expect(at("2026-04-06T12:00:00.000Z", start)).toEqual(["15:00"]);
  expect(at("2026-04-06T21:00:00.000Z", start)).toEqual(["00:00"]);
  expect(at(midnight, start)).toEqual(["00:00"]);
  expect(at(midnight, "2026-04-05T20:59:59.000Z")).toEqual(["00:00"]);
});
