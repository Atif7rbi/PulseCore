import "fake-indexeddb/auto";
import Dexie from "dexie";
import { test, expect, afterEach, beforeEach } from "vitest";
import { LocalRecords, schemaV1 } from "../src/db/database";
import { fields, labCategories } from "../src/db/models";
import {
  compareLabs,
  history,
  sleepDuration,
  weekStart,
} from "../src/app/history";
let db: LocalRecords;
let name: string;
beforeEach(() => {
  name = crypto.randomUUID();
  db = new LocalRecords(name);
});
afterEach(() => db.close());
const start = "2024-03-01T19:30:00.000Z";
const end = "2024-03-02T03:15:00.000Z";
const meal = {
  name: "اختبار",
  contents: "محتويات",
  type: "عشاء",
  eatenAt: start,
  proteinG: 6,
  calories: 0,
} as const;
const water = { ml: 250, drankAt: start };
const sleep = { startAt: start, endAt: end, notes: "سجل" };
const activity = {
  type: "المشي",
  minutes: 30,
  steps: 0,
  recordedAt: start,
  distance: { value: 1.25, unit: "mi" },
} as const;
const lab = {
  category: "الدهون",
  test: "LDL",
  result: "<5",
  unit: "mg/dL",
  range: "1–9",
  testDate: "2024-03-01",
} as const;
const injection = {
  injectedAt: start,
  site: "الفخذ",
  prescribedMg: 2.5,
  confirmed: false,
} as const;

test("v1 upgrade preserves all existing rows and medication snapshots exactly", async () => {
  const old = new Dexie(name);
  old.version(1).stores(schemaV1);
  await old.open();
  const meta = { id: crypto.randomUUID(), createdAt: start, updatedAt: end };
  const prescription = {
    dosage: "A",
    schedule: { frequency: "daily", times: ["22:30"] },
  };
  const changed = { ...prescription, dosage: "B" };
  const rows = {
    profile: { ...meta, name: "Test", height: { value: 170, unit: "cm" } },
    settings: {
      ...meta,
      appearance: "dark",
      timeFormat: "24h",
      weightUnit: "lb",
      lengthUnit: "in",
      cards: [],
      reminders: { enabled: false, times: [] },
      privacy: { hideValues: false },
      backup: { encrypted: false },
      onboardingComplete: true,
    },
    blood_pressure_records: {
      ...meta,
      measuredAt: start,
      systolic: 120,
      diastolic: 80,
      pulse: 70,
      arm: "left",
      pressureUnit: "mmHg",
    },
    weight_records: {
      ...meta,
      weight: 145,
      unit: "lb",
      measuredAt: start,
      deletedAt: end,
    },
    medications: {
      ...meta,
      name: "Test",
      state: "active",
      prescription: changed,
    },
    medication_logs: {
      ...meta,
      medicationId: meta.id,
      scheduledAt: start,
      status: "taken",
      takenAt: start,
      dosageSnapshot: "A",
    },
    medication_changes: {
      ...meta,
      medicationId: meta.id,
      previous: prescription,
      updated: changed,
      effectiveAt: end,
    },
    fasting_sessions: { ...meta, startAt: start, activeKey: "active" },
  };
  for (const [key, row] of Object.entries(rows)) await old.table(key).add(row);
  old.close();
  expect((await db.open()).version).toBe(2);
  const snapshot = await db.snapshot();
  for (const [key, row] of Object.entries(rows))
    expect(snapshot.stores[key]).toEqual([row]);
  expect(Object.keys(snapshot.stores)).toHaveLength(14);
  expect(await db.get("medication_logs", meta.id)).toMatchObject({
    dosageSnapshot: "A",
  });
  await db.create("water_logs", water);
  db.close();
  db = new LocalRecords(name);
  expect(await db.list("water_logs")).toHaveLength(1);
  expect(await db.current("profile")).toEqual(rows.profile);
});

test("six stores support validated CRUD, preserving original units and timestamps", async () => {
  const a = await db.create("meal_logs", meal);
  const b = await db.create("water_logs", water);
  const c = await db.create("sleep_logs", sleep);
  const d = await db.create("activity_logs", activity);
  const e = await db.create("lab_results", lab);
  const f = await db.create("injection_logs", injection);
  await db.update("meal_logs", a.id, { ...meal, carbsG: 8 });
  await db.update("water_logs", b.id, { ...water, ml: 400 });
  await db.update("sleep_logs", c.id, { ...sleep, notes: "تعديل" });
  await db.update("activity_logs", d.id, { ...activity, steps: 75 });
  await db.update("lab_results", e.id, { ...lab, result: "<4" });
  await db.update("injection_logs", f.id, {
    ...injection,
    confirmed: true,
    actualMg: 1.25,
  });
  db.close();
  db = new LocalRecords(name);
  expect(await db.get("meal_logs", a.id)).toMatchObject({
    ...meal,
    carbsG: 8,
    createdAt: a.createdAt,
  });
  expect(await db.get("water_logs", b.id)).toMatchObject({ ...water, ml: 400 });
  expect(await db.get("sleep_logs", c.id)).toMatchObject({
    ...sleep,
    notes: "تعديل",
  });
  expect(await db.get("activity_logs", d.id)).toMatchObject({
    ...activity,
    steps: 75,
  });
  expect(await db.get("lab_results", e.id)).toMatchObject({
    ...lab,
    result: "<4",
  });
  expect(await db.get("injection_logs", f.id)).toMatchObject({
    ...injection,
    confirmed: true,
    actualMg: 1.25,
  });
  expect((await history(db)).length).toBe(6);
  await db.remove("meal_logs", a.id);
  await db.remove("water_logs", b.id);
  await db.remove("sleep_logs", c.id);
  await db.remove("activity_logs", d.id);
  await db.remove("lab_results", e.id);
  await db.remove("injection_logs", f.id);
  expect(await history(db)).toEqual([]);
  const snapshot = await db.snapshot();
  for (const key of [
    "meal_logs",
    "water_logs",
    "sleep_logs",
    "activity_logs",
    "lab_results",
    "injection_logs",
  ])
    expect(snapshot.stores[key]?.[0]?.deletedAt).toBeTruthy();
});
test("invalid values, future dates and ambiguous dose states are rejected", async () => {
  await expect(
    db.create("meal_logs", { ...meal, contents: " " }),
  ).rejects.toThrow();
  await expect(
    db.create("meal_logs", { ...meal, calories: -1 }),
  ).rejects.toThrow();
  await expect(db.create("water_logs", { ...water, ml: 0 })).rejects.toThrow();
  await expect(
    db.create("water_logs", { ...water, drankAt: "2099-01-01T00:00:00.000Z" }),
  ).rejects.toThrow();
  await expect(
    db.create("sleep_logs", { ...sleep, endAt: start }),
  ).rejects.toThrow();
  await expect(
    db.create("activity_logs", { ...activity, steps: 1.2 }),
  ).rejects.toThrow();
  await expect(
    db.create("activity_logs", { ...activity, minutes: -1 }),
  ).rejects.toThrow();
  await expect(
    db.create("lab_results", { ...lab, unit: "" }),
  ).rejects.toThrow();
  await expect(
    db.create("lab_results", { ...lab, testDate: "2024-02-30" }),
  ).rejects.toThrow();
  await expect(
    db.create("injection_logs", { ...injection, prescribedMg: 0 }),
  ).rejects.toThrow();
  expect(
    fields.injection_logs.safeParse({ ...injection, confirmed: true }).success,
  ).toBe(false);
  expect(
    fields.injection_logs.safeParse({ ...injection, actualMg: 2 }).success,
  ).toBe(false);
  expect(await history(db)).toEqual([]);
});
test("overnight duration, Riyadh week boundary and like-for-like lab comparisons", async () => {
  expect(sleepDuration(start, end)).toBe("07:45:00");
  expect(weekStart("2024-03-03T20:59:00.000Z")).toBe("2024-02-26");
  expect(weekStart("2024-03-03T21:00:00.000Z")).toBe("2024-03-04");
  for (const category of labCategories)
    expect(fields.lab_results.parse({ ...lab, category }).category).toBe(
      category,
    );
  const older = await db.create("lab_results", lab);
  const recent = await db.create("lab_results", {
    ...lab,
    result: "4.00",
    testDate: "2024-03-02",
  });
  await db.create("lab_results", {
    ...lab,
    unit: "mmol/L",
    testDate: "2024-03-03",
  });
  await db.create("lab_results", { ...lab, test: "HDL" });
  expect(compareLabs(await db.list("lab_results"))).toEqual([
    { previous: older, recent },
  ]);
});
