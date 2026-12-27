import "fake-indexeddb/auto";
import { fields } from "../src/db/models";
import Dexie from "dexie";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LocalRecords, schemaV1 } from "../src/db/database";

let db: LocalRecords, other: LocalRecords, legacy: Dexie;
beforeEach(async () => {
  const name = "test-" + crypto.randomUUID();
  legacy = new Dexie(name);
  legacy.version(1).stores(schemaV1);
  await legacy.open();
  db = new LocalRecords(name);
  other = new LocalRecords(name);
});
afterEach(() => {
  vi.useRealTimers();
  db.close();
  other.close();
  legacy.close();
});

const height = { value: 170, unit: "cm" } as const;
const settings = fields.settings.parse({
  appearance: "system",
  timeFormat: "24h",
  weightUnit: "kg",
  lengthUnit: "cm",
  cards: [],
  reminders: { enabled: false, times: [] },
  privacy: { hideValues: true },
  backup: { encrypted: false },
  onboardingComplete: false,
});
const start = "2024-02-29T21:00:00.000Z"; // Friday midnight in Riyadh
const offset = "2024-02-29T21:00:59.999Z";
const evening = "2024-03-01T14:00:00.000Z";
const meta = () => ({
  id: crypto.randomUUID(),
  createdAt: start,
  updatedAt: start,
});

test("height only, then partial edits preserve omitted values", async () => {
  const p = await db.create("profile", { height });
  expect(Object.keys(p).sort()).toEqual([
    "createdAt",
    "height",
    "id",
    "updatedAt",
  ]);
  await db.update("profile", p.id, { name: "Test", height: undefined });
  await other.update("profile", p.id, { trackingStart: "2024-03-01" });
  expect(await db.current("profile")).toMatchObject({
    id: p.id,
    height,
    name: "Test",
    trackingStart: "2024-03-01",
  });
});
test("invalid partial writes are atomic", async () => {
  await expect(
    db.create("profile", { height: { ...height, value: 0 } }),
  ).rejects.toThrow();
  const p = await db.create("profile", { height });
  for (const patch of [
    { name: " " },
    { birthDate: "2023-02-29" },
    { trackingStart: "tomorrow" },
    { targetWeight: { value: -1, unit: "kg" as const } },
    { photo: new Blob() },
  ])
    await expect(db.update("profile", p.id, patch)).rejects.toThrow();
  expect(await db.current("profile")).toEqual(p);
});

for (const key of ["profile", "settings"] as const) {
  const data = key === "profile" ? { height } : settings;
  test(
    key + " serializes concurrent creation and ignores deleted rows",
    async () => {
      const results = await Promise.allSettled([
        db.create(key, data),
        other.create(key, data),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await legacy.table(key).count()).toBe(1);
      const row = await db.current(key);
      await db.remove(key, row!.id);
      const fresh = await db.create(key, data);
      expect(fresh.id).not.toBe(row!.id);
      expect(await legacy.table(key).count()).toBe(2);
    },
  );
  test(
    key + " preserves legacy UUID and surfaces conflicting rows",
    async () => {
      const a = { ...meta(), ...data };
      await legacy.table(key).add(a);
      expect(await db.current(key)).toEqual(a);
      await expect(db.create(key, data)).rejects.toThrow(/already exists/);
      const b = { ...meta(), ...data };
      await legacy.table(key).add(b);
      await expect(db.current(key)).rejects.toThrow(/Multiple active/);
      await expect(db.create(key, data)).rejects.toThrow(/Multiple active/);
      await expect(db.update(key, a.id, data)).rejects.toThrow(
        /Multiple active/,
      );
      expect(await db.get(key, a.id)).toEqual(a);
      expect(await db.get(key, b.id)).toEqual(b);
    },
  );
}

const daily = {
  dosage: "first",
  schedule: { frequency: "daily" as const, times: ["00:00", "17:00"] },
};
const weekly = {
  dosage: "second",
  schedule: {
    frequency: "weekly" as const,
    days: [5, 7],
    times: ["00:00", "09:00"],
  },
};
const med = () =>
  db.create("medications", {
    name: "Test",
    state: "active",
    prescription: daily,
  });
const dose = (medicationId: string, scheduledAt: string) => ({
  medicationId,
  scheduledAt,
  status: "missed" as const,
});

test("daily slots, independent intake and minute normalization", async () => {
  const m = await med();
  const log = await db.logDose({
    ...dose(m.id, offset),
    status: "taken",
    takenAt: evening,
  });
  expect(log).toMatchObject({ scheduledAt: start, takenAt: evening });
  await expect(db.logDose(dose(m.id, start))).rejects.toThrow(/Duplicate/);
  await db.logDose(dose(m.id, evening));
  await expect(
    db.logDose(dose(m.id, "2024-03-01T14:01:00.000Z")),
  ).rejects.toThrow(/schedule/);
});
test("concurrent equivalent slots cannot both commit", async () => {
  const m = await med();
  const results = await Promise.allSettled([
    db.logDose(dose(m.id, start)),
    other.logDose(dose(m.id, offset)),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(await legacy.table("medication_logs").count()).toBe(1);
});
test("legacy noncanonical occurrence blocks an equivalent minute without rewriting", async () => {
  const m = await med();
  const old = { ...meta(), ...dose(m.id, offset), dosageSnapshot: "original" };
  await legacy.table("medication_logs").add(old);
  await expect(db.logDose(dose(m.id, start))).rejects.toThrow(/Duplicate/);
  expect(await db.get("medication_logs", old.id)).toEqual(old);
});
test("effective schedule handles local day rollover, Sunday and multiple changes", async () => {
  const m = await med();
  await db.changePrescription(m.id, weekly, start);
  await db.changePrescription(
    m.id,
    { ...daily, dosage: "third" },
    "2024-03-03T21:00:00.000Z",
  );
  const record = (time: string) => db.logDose(dose(m.id, time));
  expect((await record("2024-02-29T14:00:00.000Z")).dosageSnapshot).toBe(
    "first",
  );
  expect((await record(start)).dosageSnapshot).toBe("second");
  await record("2024-03-01T06:00:00.000Z");
  await expect(record(evening)).rejects.toThrow(/schedule/);
  await expect(record("2024-03-01T21:00:00.000Z")).rejects.toThrow(/schedule/);
  await record("2024-03-02T21:00:00.000Z");
  expect((await record("2024-03-03T21:00:00.000Z")).dosageSnapshot).toBe(
    "third",
  );
});
test("archival has a stable cutoff and permits historical entries", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(start));
  const m = await med();
  vi.setSystemTime(new Date(evening));
  await db.archive(m.id);
  vi.setSystemTime(new Date("2024-03-02T00:00:00.000Z"));
  await db.archive(m.id);
  expect((await db.get("medications", m.id))?.archivedAt).toBe(evening);
  await db.logDose(dose(m.id, start));
  await expect(db.logDose(dose(m.id, evening))).rejects.toThrow(/archival/);
  await expect(
    db.logDose(dose(m.id, "2024-03-01T21:00:00.000Z")),
  ).rejects.toThrow(/archival/);
  await expect(db.changePrescription(m.id, weekly, evening)).rejects.toThrow(
    /archived/,
  );
});
test("legacy archived medication uses its last update as cutoff", async () => {
  const old = {
    ...meta(),
    name: "Test",
    state: "archived",
    prescription: daily,
    updatedAt: evening,
  };
  await legacy.table("medications").add(old);
  await db.logDose(dose(old.id, start));
  await expect(db.logDose(dose(old.id, evening))).rejects.toThrow(/archival/);
});

test("missed status is rejected before the scheduled minute on insert, edit and restoration", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse(start) - 1);
  const medication = await med();
  const input = dose(medication.id, offset);
  await expect(db.logDose(input)).rejects.toThrow(/قبل موعدها/);
  const log = await db.logDose({
    ...input,
    status: "taken",
    takenAt: new Date().toISOString(),
  });
  await expect(db.reviseDose(log.id, "missed")).rejects.toThrow(/قبل موعدها/);
  expect(await db.get("medication_logs", log.id)).toEqual(log);
  await db.remove("medication_logs", log.id);
  await expect(db.logDose(input)).rejects.toThrow(/قبل موعدها/);
  expect(await db.list("medication_logs")).toEqual([]);
  vi.setSystemTime(new Date(start));
  expect((await db.logDose(input)).status).toBe("missed");
});

test("explicit profile removals preserve omitted fields and reject conflicting edits", async () => {
  const profile = await db.create("profile", {
    height,
    name: "Test",
    photo: new Blob(["sample"], { type: "image/png" }),
    birthDate: "2000-01-01",
  });
  await db.patchProfile(profile.id, { name: undefined }, ["photo"]);
  expect(await other.current("profile")).toMatchObject({
    height,
    name: "Test",
    birthDate: "2000-01-01",
  });
  expect(await other.current("profile")).not.toHaveProperty("photo");
  await expect(
    db.patchProfile(profile.id, { name: "New" }, ["name"]),
  ).rejects.toThrow();
  await expect(
    db.patchProfile(profile.id, {}, ["id" as "name"]),
  ).rejects.toThrow();
  await db.patchProfile(profile.id, {}, ["birthDate"]);
  expect(await db.current("profile")).not.toHaveProperty("birthDate");
  expect(await db.current("profile")).toMatchObject({
    name: "Test",
    id: profile.id,
    createdAt: profile.createdAt,
  });
});
