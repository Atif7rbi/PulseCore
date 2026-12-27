import "fake-indexeddb/auto";
import { beforeEach, afterEach, test, expect } from "vitest";
import { LocalRecords } from "../src/db/database";
import { dateOnly, utc, riyadhDate } from "../src/db/models";
let db: LocalRecords;
let name: string;
beforeEach(() => {
  name = "test-" + crypto.randomUUID();
  db = new LocalRecords(name);
});
afterEach(() => db.close());
const t = "2024-02-29T21:00:00.000Z";
const later = "2024-03-01T05:30:00.000Z";
const weight = { weight: 120, unit: "lb", measuredAt: t } as const;
const prescription = {
  dosage: "A",
  schedule: { frequency: "daily" as const, times: ["00:00", "17:00"] },
};
const med = () =>
  db.create("medications", { name: "Test", state: "active", prescription });
test("version and fourteen stores", async () => {
  const info = await db.open();
  expect(info.version).toBe(2);
  expect(info.stores.sort()).toEqual([
    "activity_logs",
    "blood_pressure_records",
    "fasting_sessions",
    "injection_logs",
    "lab_results",
    "meal_logs",
    "medication_changes",
    "medication_logs",
    "medications",
    "profile",
    "settings",
    "sleep_logs",
    "water_logs",
    "weight_records",
  ]);
});
test("CRUD with stable identity and safe removal", async () => {
  const a = await db.create("weight_records", weight);
  expect(await db.get("weight_records", a.id)).toEqual(a);
  const b = await db.update("weight_records", a.id, { ...weight, weight: 121 });
  expect(b).toMatchObject({
    id: a.id,
    createdAt: a.createdAt,
    weight: 121,
    unit: "lb",
  });
  expect(b.updatedAt >= b.createdAt).toBe(true);
  expect(utc.parse(b.createdAt)).toBe(a.createdAt);
  await db.remove("weight_records", a.id);
  expect(await db.get("weight_records", a.id)).toBeUndefined();
  await expect(db.update("weight_records", a.id, weight)).rejects.toThrow(
    /Missing/,
  );
});
test("reopen preserves original units", async () => {
  const a = await db.create("weight_records", weight);
  db.close();
  db = new LocalRecords(name);
  expect(await db.get("weight_records", a.id)).toEqual(a);
});
test("reject invalid inputs", async () => {
  await expect(
    db.create("weight_records", { ...weight, weight: -1 }),
  ).rejects.toThrow();
  await expect(
    db.create("fasting_sessions", { startAt: later, endAt: t }),
  ).rejects.toThrow();
});
test("rollback across stores", async () => {
  let id = "";
  await expect(
    db.atomic(async () => {
      id = (await db.create("weight_records", weight)).id;
      await db.create("fasting_sessions", { startAt: later, endAt: t });
    }),
  ).rejects.toThrow();
  expect(id).toBeTruthy();
  expect(await db.get("weight_records", id)).toBeUndefined();
});
test("immutable history survives changes and archival", async () => {
  const m = await med();
  const log = await db.logDose({
    medicationId: m.id,
    scheduledAt: t,
    takenAt: t,
    status: "taken",
  });
  const updated = { ...prescription, dosage: "B" };
  const change = await db.changePrescription(m.id, updated, later);
  expect(await db.get("medication_changes", change.id)).toMatchObject({
    previous: prescription,
    updated,
  });
  await db.archive(m.id);
  expect(await db.get("medications", m.id)).toMatchObject({
    state: "archived",
    prescription: updated,
  });
  expect((await db.get("medication_logs", log.id))?.dosageSnapshot).toBe("A");
});
test("one log per occurrence", async () => {
  const m = await med();
  const input = {
    medicationId: m.id,
    scheduledAt: t,
    status: "missed" as const,
  };
  await db.logDose(input);
  await expect(db.logDose(input)).rejects.toThrow(/Duplicate/);
});
test("one active fast across connections, then restart", async () => {
  const other = new LocalRecords(name);
  try {
    const a = await db.create("fasting_sessions", { startAt: t });
    await expect(
      other.create("fasting_sessions", { startAt: later }),
    ).rejects.toThrow(/Duplicate/);
    await db.update("fasting_sessions", a.id, { startAt: t, endAt: later });
    await other.create("fasting_sessions", { startAt: later });
    expect((await db.get("fasting_sessions", a.id))?.endAt).toBe(later);
  } finally {
    other.close();
  }
});
test("Riyadh midnight and canonical UTC", () => {
  expect(riyadhDate(t)).toBe("2024-03-01");
  expect(utc.safeParse("2024-02-29T21:00:00").success).toBe(false);
});
test("calendar dates stay date-only", () => {
  expect(dateOnly.parse("2024-02-29")).toBe("2024-02-29");
  expect(dateOnly.safeParse("2023-02-29").success).toBe(false);
  expect(dateOnly.safeParse(t).success).toBe(false);
});
test("late dose uses the prescription effective when scheduled", async () => {
  const m = await med();
  await db.changePrescription(m.id, { ...prescription, dosage: "B" }, later);
  const log = await db.logDose({
    medicationId: m.id,
    scheduledAt: t,
    status: "missed",
  });
  expect(log.dosageSnapshot).toBe("A");
  await expect(db.changePrescription(m.id, prescription, t)).rejects.toThrow(
    /chronological/,
  );
});
test("a deleted occurrence can be recorded again without changing its identity or snapshot", async () => {
  const m = await med();
  const input = {
    medicationId: m.id,
    scheduledAt: t,
    status: "missed" as const,
  };
  const log = await db.logDose(input);
  await db.remove("medication_logs", log.id);
  expect(await db.get("medication_logs", log.id)).toBeUndefined();
  await db.changePrescription(m.id, { ...prescription, dosage: "B" }, t);
  const restored = await db.logDose(input);
  expect(restored.id).toBe(log.id);
  expect(restored.dosageSnapshot).toBe("A");
  await db.reviseDose(log.id, "taken", later);
  expect(await db.get("medication_logs", log.id)).toMatchObject({
    dosageSnapshot: "A",
    takenAt: later,
    scheduledAt: t,
  });
});
test("backup includes all stores, archived prescriptions, deleted records and photo bytes", async () => {
  const p = await db.create("profile", {
    photo: new Blob(["sample"], { type: "image/png" }),
  });
  const m = await med();
  await db.archive(m.id);
  await db.remove("profile", p.id);
  const snapshot = await db.snapshot();
  expect(Object.keys(snapshot.stores)).toHaveLength(14);
  expect(snapshot.stores.medications?.[0]).toMatchObject({ state: "archived" });
  const row = snapshot.stores.profile?.[0];
  expect(row?.deletedAt).toBeTruthy();
  expect(row && "photo" in row && (await row.photo?.text())).toBe("sample");
});
