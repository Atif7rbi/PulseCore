import { canMarkMissed, prescriptionAt } from "./occurrences";
import Dexie from "dexie";
import {
  fields,
  pressureErrors,
  weightError,
  validPressure,
  utc,
  type RecordsByStore as Rows,
  type Prescription,
} from "./models";
type Store = keyof Rows;
type Editable = Exclude<
  Store,
  "medication_logs" | "medication_changes" | "medications"
>;
type Input<K extends Store> = ReturnType<(typeof fields)[K]["parse"]>;
export const schemaV1 = {
  profile: "id,updatedAt",
  blood_pressure_records: "id,measuredAt",
  weight_records: "id,measuredAt",
  medications: "id,state,name",
  medication_logs: "id,&[medicationId+scheduledAt],scheduledAt,medicationId",
  medication_changes: "id,medicationId,effectiveAt",
  fasting_sessions: "id,startAt,&activeKey",
  settings: "id,updatedAt",
} as const;
export const schemaV2 = {
  ...schemaV1,
  meal_logs: "id,eatenAt",
  water_logs: "id,drankAt",
  sleep_logs: "id,endAt",
  activity_logs: "id,recordedAt",
  lab_results: "id,testDate,[category+test+unit]",
  injection_logs: "id,injectedAt",
} satisfies Record<Store, string>;
const now = () => new Date().toISOString();
export class StorageError extends Error {}
function occurrenceMinute(value: string) {
  return utc.parse(value).slice(0, 16) + ":00.000Z";
}
export type ProfileField = keyof Input<"profile">;
function validateStatus(status: string, scheduledAt: string) {
  if (status === "missed" && !canMarkMissed(scheduledAt))
    throw new StorageError("لا يمكن تسجيل جرعة فائتة قبل موعدها");
}
export class LocalRecords {
  private db: Dexie;
  constructor(name = "PulseCoreDB") {
    this.db = new Dexie(name);
    this.db.version(1).stores(schemaV1);
    this.db.version(2).stores(schemaV2);
    this.db.on("blocked", () =>
      console.warn("Close other PulseCore tabs to finish the upgrade."),
    );
  }
  async open() {
    try {
      await this.db.open();
      return {
        version: this.db.verno,
        stores: this.db.tables.map((t) => t.name),
      };
    } catch (cause) {
      throw new StorageError("Cannot open local storage", { cause });
    }
  }
  close() {
    this.db.close();
  }
  private table<K extends Store>(key: K) {
    return this.db.table<Rows[K], string>(key);
  }
  async atomic<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await this.db.transaction("rw", this.db.tables, work);
    } catch (cause) {
      if (cause instanceof Dexie.ConstraintError)
        throw new StorageError("Duplicate scheduled dose or active fast", {
          cause,
        });
      if (cause instanceof Dexie.DexieError)
        throw new StorageError("Storage transaction failed: " + cause.name, {
          cause,
        });
      throw cause;
    }
  }
  // WebKit can reject Blob writes. Store the bytes and restore the public Blob on reads.
  private async encodePhoto<K extends Store>(
    key: K,
    row: Rows[K],
  ): Promise<Rows[K]> {
    if (key !== "profile" || !("photo" in row) || !(row.photo instanceof Blob))
      return row;
    const bytes = await Dexie.waitFor(row.photo.arrayBuffer());
    return { ...row, photo: { type: row.photo.type, bytes } };
  }
  private decodePhoto<K extends Store>(key: K, row: Rows[K]): Rows[K] {
    if (
      key !== "profile" ||
      !("photo" in row) ||
      !row.photo ||
      row.photo instanceof Blob
    )
      return row;
    const photo = row.photo as { bytes: ArrayBuffer; type: string };
    return { ...row, photo: new Blob([photo.bytes], { type: photo.type }) };
  }
  async snapshot() {
    return this.db.transaction("r", this.db.tables, async () => {
      const stores: [string, Rows[Store][]][] = await Promise.all(
        this.db.tables.map(async (table) => [
          table.name,
          await table.toArray(),
        ]),
      );
      for (const entry of stores)
        if (entry[0] === "profile")
          entry[1] = entry[1].map((row) =>
            this.decodePhoto("profile", row as Rows["profile"]),
          );
      return {
        database: this.db.name,
        version: this.db.verno,
        exportedAt: now(),
        stores: Object.fromEntries(stores),
      };
    });
  }
  async clearAll() {
    await this.atomic(async () => {
      for (const table of this.db.tables) await table.clear();
    });
  }
  async replaceAll(stores: Record<Store, Rows[Store][]>) {
    await this.atomic(async () => {
      for (const table of this.db.tables) {
        const key = table.name as Store;
        await table.clear();
        const rows = await Promise.all(
          stores[key].map((row) => this.encodePhoto(key, row)),
        );
        await table.bulkAdd(rows);
      }
    });
  }
  async list<K extends Store>(key: K) {
    return this.table(key)
      .filter((row) => !row.deletedAt)
      .toArray()
      .then((rows) => rows.map((row) => this.decodePhoto(key, row)));
  }
  async get<K extends Store>(key: K, id: string) {
    try {
      const row = await this.table(key).get(id);
      return !row || row.deletedAt ? undefined : this.decodePhoto(key, row);
    } catch (cause) {
      throw new StorageError("Cannot read " + key, { cause });
    }
  }
  // Resolve legacy UUIDs without choosing between conflicting records.
  async current<K extends "profile" | "settings">(key: K) {
    const rows = await this.table(key)
      .filter((row) => !row.deletedAt)
      .limit(2)
      .toArray();
    if (rows.length > 1)
      throw new StorageError("Multiple active records require review: " + key);
    return rows[0] && this.decodePhoto(key, rows[0]);
  }
  private async require<K extends Store>(key: K, id: string) {
    const row = await this.get(key, id);
    if (!row) throw new StorageError("Missing record in " + key);
    return row;
  }
  private make<K extends Store>(key: K, input: Input<K>, old?: Rows[K]) {
    const data = fields[key].parse(input);
    const weight =
      "weight" in data
        ? { value: data.weight, unit: data.unit }
        : "targetWeight" in input
          ? input.targetWeight
          : undefined;
    if (weight) {
      const error = weightError(weight.value, weight.unit);
      if (error) throw new StorageError(error);
    }
    if ("systolic" in data) {
      const message = Object.values(pressureErrors(data))[0];
      if (message) throw new StorageError(message);
    }
    const stamp = now();
    return {
      // Undefined form values are omissions, never instructions to erase.
      ...(key === "profile" ? old : {}),
      ...Object.fromEntries(
        Object.entries(data).filter(([, value]) => value !== undefined),
      ),
      ...(key === "medications" && "state" in data && data.state === "archived"
        ? { archivedAt: stamp }
        : {}),
      ...(key === "fasting_sessions" && !("endAt" in data && data.endAt)
        ? { activeKey: "active" }
        : {}),
      id: old?.id ?? crypto.randomUUID(),
      createdAt: old?.createdAt ?? stamp,
      updatedAt: stamp,
    } as Rows[K];
  }
  private async orderWeightSave(row: Rows["weight_records"]) {
    const table = this.table("weight_records");
    // Two saves can share a clock tick. Keep their order across reloads.
    let stamp = Date.parse(row.updatedAt);
    await table.each((other) => {
      if (!other.deletedAt)
        stamp = Math.max(stamp, Date.parse(other.updatedAt) + 1);
    });
    row.updatedAt = new Date(stamp).toISOString();
  }
  private async insert<K extends Store>(key: K, input: Input<K>) {
    const row = this.make(key, input);
    if ("weight" in row) await this.orderWeightSave(row);
    await this.table(key).add(await this.encodePhoto(key, row));
    return row;
  }
  create<K extends Editable | "medications">(key: K, input: Input<K>) {
    return this.atomic(async () => {
      // IndexedDB serializes read/write transactions across connections.
      if (
        (key === "profile" || key === "settings") &&
        (await this.current(key))
      )
        throw new StorageError("Active record already exists: " + key);
      if ("comparisonId" in input && input.comparisonId)
        throw new StorageError("استخدم مسار المقارنة");
      return this.insert(key, input);
    });
  }
  importWeight(input: Input<"weight_records">) {
    return this.atomic(async () => {
      const record = fields.weight_records.parse(input);
      // The manual form has minute precision. Keep the shortcut's exact UTC time.
      const minute = record.measuredAt.slice(0, 16);
      const rows = await this.table("weight_records")
        .where("measuredAt")
        .between(minute + ":00.000Z", minute + ":59.999Z", true, true)
        .toArray();
      const active = rows.filter((row) => !row.deletedAt);
      const exact = active.filter(
        (row) => row.measuredAt === record.measuredAt,
      );
      const matches = exact.length ? exact : active;
      if (matches.length > 1)
        throw new StorageError(
          "يوجد أكثر من قياس في هذا الوقت. راجع سجل القياسات.",
        );
      const existing = matches[0];
      if (!exact.length && rows.some((row) => row.deletedAt))
        throw new StorageError("سبق حذف قياس في هذا الوقت. لم تُستعد القراءة.");
      if (!existing) return this.insert("weight_records", record);
      const updated = this.make(
        "weight_records",
        { ...record, waist: existing.waist },
        existing,
      );
      await this.orderWeightSave(updated);
      await this.table("weight_records").put(updated);
      return updated;
    });
  }
  update<K extends Editable>(key: K, id: string, input: Input<K>) {
    return this.atomic(async () => {
      if (key === "profile" || key === "settings") await this.current(key);
      const old = await this.require(key, id);
      const row = this.make(key, input, old);
      if ("weight" in row) await this.orderWeightSave(row);
      if (
        "systolic" in old &&
        "systolic" in row &&
        !old.comparisonId &&
        row.comparisonId
      )
        throw new StorageError("استخدم مسار المقارنة");
      if ("systolic" in old && "systolic" in row && old.comparisonId) {
        if (row.arm !== old.arm)
          throw new StorageError("لا يمكن تغيير الذراع في مقارنة مرتبطة");
        row.comparisonId = old.comparisonId;
      }
      await this.table(key).put(await this.encodePhoto(key, row));
      return row;
    });
  }
  pairPressure(firstId: string, second: Input<"blood_pressure_records">) {
    return this.atomic(async () => {
      const first = await this.require("blood_pressure_records", firstId);
      if (
        !first.arm ||
        !second.arm ||
        first.arm === second.arm ||
        first.comparisonId ||
        !validPressure(first)
      )
        throw new StorageError("اختر قراءتين مستقلتين من ذراعين مختلفتين");
      const comparisonId = crypto.randomUUID();
      await this.table("blood_pressure_records").put({
        ...first,
        comparisonId,
        updatedAt: now(),
      });
      return this.insert("blood_pressure_records", { ...second, comparisonId });
    });
  }
  patchProfile(id: string, input: Input<"profile">, clear: ProfileField[]) {
    return this.atomic(async () => {
      await this.current("profile");
      const old = await this.require("profile", id);
      const row = this.make("profile", input, old);
      for (const field of clear) {
        if (
          !Object.hasOwn(fields.profile.shape, field) ||
          input[field] !== undefined
        )
          throw new StorageError("Invalid profile removal");
        delete row[field];
      }
      await this.table("profile").put(await this.encodePhoto("profile", row));
      return row;
    });
  }
  remove<K extends Editable | "medication_logs">(key: K, id: string) {
    return this.atomic(async () => {
      const row = await this.require(key, id);
      if ("systolic" in row && row.comparisonId) {
        const other = (await this.list("blood_pressure_records")).find(
          (x) => x.id !== id && x.comparisonId === row.comparisonId,
        );
        if (other) {
          delete other.comparisonId;
          await this.table("blood_pressure_records").put({
            ...other,
            updatedAt: now(),
          });
        }
        delete row.comparisonId;
      }
      if ("activeKey" in row) delete row.activeKey;
      row.updatedAt = row.deletedAt = now();
      await this.table(key).put(await this.encodePhoto(key, row));
    });
  }
  reviseDose(id: string, status: "taken" | "missed", takenAt?: string) {
    return this.atomic(async () => {
      const row = await this.require("medication_logs", id);
      validateStatus(status, row.scheduledAt);
      const input = fields.medication_logs.parse({
        status,
        takenAt,
        medicationId: row.medicationId,
        scheduledAt: row.scheduledAt,
        dosageSnapshot: row.dosageSnapshot,
      });
      await this.table("medication_logs").put({
        ...row,
        ...input,
        updatedAt: now(),
      });
    });
  }
  archive(id: string) {
    return this.atomic(async () => {
      const med = await this.require("medications", id);
      if (med.state === "archived") return;
      const archivedAt = now();
      await this.table("medications").put({
        ...med,
        state: "archived",
        archivedAt,
        updatedAt: archivedAt,
      });
    });
  }
  changePrescription(
    medicationId: string,
    updated: Prescription,
    effectiveAt: string,
  ) {
    return this.atomic(async () => {
      const med = await this.require("medications", medicationId);
      if (med.state === "archived")
        throw new StorageError("Medication archived");
      if (med.startsAt && effectiveAt < med.startsAt)
        throw new StorageError("Change before prescription");
      const changes = await this.table("medication_changes")
        .where("medicationId")
        .equals(medicationId)
        .toArray();
      if (changes.some((c) => c.effectiveAt >= effectiveAt))
        throw new StorageError("Prescription changes must be chronological");
      const change = await this.insert("medication_changes", {
        medicationId,
        previous: med.prescription,
        updated,
        effectiveAt,
      });
      await this.table("medications").put({
        ...med,
        prescription: change.updated,
        updatedAt: change.createdAt,
      });
      return change;
    });
  }
  logDose(input: Omit<Input<"medication_logs">, "dosageSnapshot">) {
    return this.atomic(async () => {
      const med = await this.require("medications", input.medicationId);
      const scheduledAt = occurrenceMinute(input.scheduledAt);
      validateStatus(input.status, scheduledAt);
      if (med.startsAt && scheduledAt < med.startsAt)
        throw new StorageError("Occurrence before prescription");
      // Older archived rows have only an update timestamp.
      if (
        med.state === "archived" &&
        scheduledAt >= (med.archivedAt ?? med.updatedAt)
      )
        throw new StorageError("Occurrence at or after archival");
      // A late entry uses the prescription at the scheduled occurrence.
      const history = await this.table("medication_changes")
        .where("medicationId")
        .equals(med.id)
        .sortBy("effectiveAt");
      const prescription = prescriptionAt(med, history, scheduledAt);
      if (!prescription)
        throw new StorageError("Occurrence outside prescription schedule");
      // The original unique index may contain non-zero seconds from v1.
      const end = scheduledAt.slice(0, 16) + ":59.999Z";
      const existing = await this.table("medication_logs")
        .where("[medicationId+scheduledAt]")
        .between([med.id, scheduledAt], [med.id, end], true, true)
        .first();
      if (existing) {
        if (!existing.deletedAt)
          throw new StorageError("Duplicate scheduled dose");
        const validated = fields.medication_logs.parse({
          ...input,
          scheduledAt,
          dosageSnapshot: existing.dosageSnapshot,
        });
        const restored = {
          ...validated,
          id: existing.id,
          createdAt: existing.createdAt,
          updatedAt: now(),
        };
        await this.table("medication_logs").put(restored);
        return restored;
      }
      return this.insert("medication_logs", {
        ...input,
        scheduledAt,
        dosageSnapshot: prescription.dosage,
      });
    });
  }
}
