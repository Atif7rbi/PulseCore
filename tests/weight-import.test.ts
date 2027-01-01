import "fake-indexeddb/auto";
import { test, expect } from "vitest";
import { parseWeight, weightShortcut } from "../src/app/weight-import";
import { LocalRecords } from "../src/db/database";

const sample = "PULSE_WEIGHT_V1\n80.20000305175781\n2026-12-30T10:00:00+03:00";
const now = Date.parse("2026-12-30T12:00:00Z");
const reading = {
  weight: 80.2,
  unit: "kg",
  measuredAt: "2026-12-30T07:00:00.000Z",
} as const;

test("shortcut name, decimal rounding and original measurement instant", () => {
  expect(weightShortcut).toBe(
    "shortcuts://run-shortcut?name=%D9%88%D8%B2%D9%86%20%D9%86%D8%A8%D8%B6",
  );
  expect(parseWeight(sample, now)).toEqual(reading);
  for (const [value, rounded] of [
    ["10", 10],
    ["80.249", 80.2],
    ["80.250", 80.3],
    ["699.99", 700],
  ] as const) {
    expect(
      parseWeight(sample.replace("80.20000305175781", value), now).weight,
    ).toBe(rounded);
  }
  expect(parseWeight(sample.replaceAll("\n", "\r\n") + "\r\n", now)).toEqual(
    reading,
  );
  expect(
    parseWeight(sample.replace("80.20000305175781", "80.25"), now).weight,
  ).toBe(80.3);
  expect(
    parseWeight(sample.replace("10:00:00+03:00", "07:00:00Z"), now),
  ).toEqual(reading);
  expect(
    parseWeight(sample.replace("10:00:00+03:00", "02:00:00.125-05:00"), now)
      .measuredAt,
  ).toBe("2026-12-30T07:00:00.125Z");
  expect(
    parseWeight(sample.replace("10:00:00+03:00", "00:02:05+03:00"), now)
      .measuredAt,
  ).toBe("2026-12-29T21:02:05.000Z");
});
test("reject malformed clipboard data, invalid weights and invalid or future timestamps", () => {
  for (const text of [
    "",
    sample.replace("V1", "V2"),
    sample + "\nextra",
    sample.replace("80.20000305175781\n", ""),
    sample.replace("V1\n", "V1\n\n"),
  ])
    expect(() => parseWeight(text, now)).toThrow();
  for (const value of [
    "1",
    "0",
    "-80",
    "700.01",
    "Infinity",
    "NaN",
    "80,5",
    "80kg",
    "8e1",
    "0x50",
    "80.2.3",
  ])
    expect(() =>
      parseWeight(sample.replace("80.20000305175781", value), now),
    ).toThrow();
  for (const time of [
    "2026-02-29T10:00:00+03:00",
    "2026-04-31T10:00:00Z",
    "2026-12-30T10:00:00",
    "2026-12-30",
    "2026-12-30T24:00:00Z",
    "2026-12-30T10:00:00+14:30",
    "2026-12-30T10:00:00+03:60",
    "2026-12-30T12:00:00.001Z",
  ])
    expect(() =>
      parseWeight(sample.replace("2026-12-30T10:00:00+03:00", time), now),
    ).toThrow();
});
test("replacement only applies to the confirmed record and preserves its measurement and waist", async () => {
  const name = "weight-" + crypto.randomUUID();
  const db = new LocalRecords(name);
  try {
    await db.open();
    const original = await db.importWeight(reading);
    const manual = await db.update("weight_records", original.id, {
      ...reading,
      weight: 83,
      waist: { value: 81, unit: "cm" },
    });
    await expect(db.importWeight(reading)).rejects.toThrow("قياس مختلف");
    const changed = await db.update("weight_records", original.id, {
      ...reading,
      weight: 84,
      waist: manual.waist,
    });
    await expect(db.importWeight(reading, manual)).rejects.toThrow(
      "تغيّر السجل",
    );
    const result = await db.importWeight(reading, changed);
    expect(result).toMatchObject({
      ...reading,
      id: original.id,
      createdAt: original.createdAt,
      waist: manual.waist,
    });
    expect(await db.list("weight_records")).toEqual([result]);
    await db.remove("weight_records", result.id);
    await expect(db.importWeight(reading, changed)).rejects.toThrow(
      "تغيّر السجل",
    );
    expect(await db.list("weight_records")).toHaveLength(0);
  } finally {
    db.close();
    await indexedDB.deleteDatabase(name);
  }
});
test("concurrent imports deduplicate atomically and respect manual and deleted records", async () => {
  const name = "weight-" + crypto.randomUUID();
  const a = new LocalRecords(name),
    b = new LocalRecords(name);
  try {
    await Promise.all([a.open(), b.open()]);
    const results = await Promise.allSettled([
      a.importWeight(reading),
      b.importWeight(parseWeight(sample, now)),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const saved = await a.list("weight_records");
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject(reading);
    const equivalent = parseWeight(
      sample.replace("10:00:00+03:00", "07:00:00Z"),
      now,
    );
    await expect(a.importWeight(equivalent)).rejects.toThrow("محفوظة بالفعل");
    await a.remove("weight_records", saved[0]!.id);
    await expect(b.importWeight(reading)).rejects.toThrow("سبق حذف");
    await expect(b.importWeight({ ...reading, weight: 90 })).rejects.toThrow(
      "سبق حذف",
    );
    expect(await a.list("weight_records")).toHaveLength(0);
    const manual = await a.create("weight_records", {
      ...reading,
      weight: 91,
      measuredAt: "2026-12-30T07:01:00.000Z",
    });
    await expect(
      b.importWeight({ ...reading, measuredAt: manual.measuredAt }),
    ).rejects.toThrow("قياس مختلف");
    expect(await a.list("weight_records")).toEqual([manual]);
    await b.importWeight({
      ...reading,
      measuredAt: "2026-12-30T07:02:00.000Z",
    });
    expect(await a.list("weight_records")).toHaveLength(2);
  } finally {
    a.close();
    b.close();
    await indexedDB.deleteDatabase(name);
  }
});
