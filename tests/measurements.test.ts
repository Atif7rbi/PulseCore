import { test, expect } from "vitest";
import { homePressure, weightProgress } from "../src/app/measurements";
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
