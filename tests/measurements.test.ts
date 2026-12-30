import { test, expect } from "vitest";
import {
  homePressure,
  weightProgress,
  weightPeriod,
} from "../src/app/measurements";
import { pressureErrors, pressureLimits } from "../src/db/models";
import { fastingContext } from "../src/app/session";

test("home pressure boundaries and priority for mixed readings", () => {
  for (const [systolic, diastolic, label] of [
    [89, 60, "منخفض"],
    [90, 60, "طبيعي"],
    [91, 61, "طبيعي"],
    [134, 84, "طبيعي"],
    [135, 84, "مرتفع"],
    [136, 86, "مرتفع"],
    [179, 119, "مرتفع"],
    [180, 80, "مرتفع جدًا"],
    [181, 70, "مرتفع جدًا"],
    [150, 120, "مرتفع جدًا"],
    [150, 121, "مرتفع جدًا"],
    [220, 130, "مرتفع جدًا"],
    [136, 84, "مرتفع"],
    [134, 85, "مرتفع"],
    [134, 86, "مرتفع"],
    [100, 59, "منخفض"],
    [135, 59, "مرتفع"],
    [89, 85, "مرتفع"],
    [89, 59, "منخفض"],
  ] as const)
    expect(homePressure({ systolic, diastolic })).toBe(label);
});
test("input guard allows extreme readings within limits but rejects typing errors", () => {
  const base = { systolic: 120, diastolic: 80, pulse: 70, oxygenPercent: 98 };
  for (const [field, [lo, hi]] of Object.entries(pressureLimits)) {
    for (const value of [lo - 1, hi + 1])
      expect(pressureErrors({ ...base, [field]: value })).toHaveProperty(field);
    for (const value of [lo, hi]) {
      const reading = { ...base, [field]: value };
      if (field === "systolic") reading.diastolic = 30;
      if (field === "diastolic") reading.systolic = 300;
      expect(pressureErrors(reading)).toEqual({});
    }
  }
  expect(
    pressureErrors({ ...base, systolic: 5000, diastolic: 2000 }),
  ).toMatchObject({
    systolic: expect.any(String),
    diastolic: expect.any(String),
  });
  expect(pressureErrors({ ...base, systolic: 250, diastolic: 140 })).toEqual(
    {},
  );
});
test("change uses initial weight; progress uses distance to goal", () => {
  expect(weightProgress(100, 95, 80)).toEqual({
    change: -5,
    percent: -5,
    progress: 25,
    remaining: 15,
  });
  expect(weightProgress(100, 95)).toEqual({
    change: -5,
    percent: -5,
    progress: undefined,
    remaining: undefined,
  });
  expect(weightProgress(100, 100, 100).progress).toBe(100);
  expect(weightProgress(100, 95, 100).progress).toBe(0);
  expect(weightProgress(80, 85, 100).progress).toBe(25);
  expect(weightProgress(undefined, 95, 80).progress).toBeUndefined();
});
test("fasting explanations overlap and remain conditional", () => {
  expect(fastingContext(5)).toMatch(/الإنسولين.*الكبد/);
  expect(fastingContext(9)).toMatch(/الكبد.*الدهنية/);
  expect(fastingContext(13)).toMatch(/الدهنية.*الكيتونات/);
  expect(fastingContext(40)).toContain("يختلف");
});

test("weekly weight counts every valid reading inside Riyadh calendar boundaries", () => {
  const reading = (
    measuredAt: string,
    weight: number,
    unit: "kg" | "lb" = "kg",
  ) => ({ measuredAt, weight, unit });
  const rows = [
    reading("2026-03-30T20:59:59.999Z", 115),
    reading("2026-03-30T21:00:00.000Z", 80),
    reading("2026-04-06T10:00:00.000Z", 82),
    reading("2026-04-06T20:59:59.999Z", 84),
    reading("2026-04-06T21:00:00.000Z", 120),
    reading("2026-04-02T08:00:00.000Z", 1),
    {
      ...reading("2026-04-03T08:00:00.000Z", 90),
      deletedAt: "2026-04-04T10:00:00.000Z",
    },
  ];
  expect(weightPeriod(rows, 7, 0, "2026-04-06")).toEqual({
    meanKg: 82,
    count: 3,
    excluded: 1,
  });
  expect(weightPeriod(rows, 7, 7, "2026-04-06")).toEqual({
    meanKg: 115,
    count: 1,
    excluded: 0,
  });
  expect(weightPeriod(rows, 7, 0, "2026-04-14")).toEqual({
    meanKg: undefined,
    count: 0,
    excluded: 0,
  });
  expect(weightPeriod(rows, 7, 0, "2026-04-07").count).toBe(3);
});

test("mixed weight units retain full precision until the final average", () => {
  const measuredAt = "2026-04-06T10:00:00Z";
  const readings = [
    { measuredAt, weight: 80, unit: "kg" as const },
    { measuredAt, weight: 180, unit: "lb" as const },
  ];
  const mean = weightPeriod(readings, 7, 0, "2026-04-06");
  expect(mean.meanKg).toBeCloseTo((80 + 180 * 0.45359237) / 2, 10);
  expect(mean.count).toBe(2);
  expect(
    weightPeriod([{ ...readings[0]!, weight: 9000 }], 7, 0, "2026-04-06"),
  ).toEqual({ count: 0, excluded: 1, meanKg: undefined });
});
