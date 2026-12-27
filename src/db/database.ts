import Dexie from "dexie";
import {
  fields,
  utc,
  riyadhDate,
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
} satisfies Record<Store, string>;
const now = () => new Date().toISOString();
export class StorageError extends Error {}
function occurrenceMinute(value: string) {
  return utc.parse(value).slice(0, 16) + ":00.000Z";
}
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Riyadh",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});
function checkSchedule({ schedule }: Prescription, instant: string) {
  const time = clock.format(new Date(instant));
  const day = new Date(riyadhDate(instant)).getUTCDay() || 7;
  if (
    !schedule.times.includes(time) ||
    (schedule.frequency === "weekly" && !schedule.days.includes(day))
  )
    throw new StorageError("Occurrence outside prescription schedule");
}
export class LocalRecords {
  private db: Dexie;
  constructor(name = "PulseCoreDB") {
    this.db = new Dexie(name);
    this.db.version(1).stores(schemaV1);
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
  async list<K extends Store>(key: K) {
    return this.table(key)
      .filter((row) => !row.deletedAt)
      .toArray();
  }
  async get<K extends Store>(key: K, id: string) {
    try {
      const row = await this.table(key).get(id);
      return row?.deletedAt ? undefined : row;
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
    return rows[0];
  }
  private async require<K extends Store>(key: K, id: string) {
    const row = await this.get(key, id);
    if (!row) throw new StorageError("Missing record in " + key);
    return row;
  }
  private make<K extends Store>(key: K, input: Input<K>, old?: Rows[K]) {
    const data = fields[key].parse(input);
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
  private async insert<K extends Store>(key: K, input: Input<K>) {
    const row = this.make(key, input);
    await this.table(key).add(row);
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
      return this.insert(key, input);
    });
  }
  update<K extends Editable>(key: K, id: string, input: Input<K>) {
    return this.atomic(async () => {
      if (key === "profile" || key === "settings") await this.current(key);
      const row = this.make(key, input, await this.require(key, id));
      await this.table(key).put(row);
      return row;
    });
  }
  remove<K extends Editable>(key: K, id: string) {
    return this.atomic(async () => {
      const row = await this.require(key, id);
      if ("activeKey" in row) delete row.activeKey;
      row.updatedAt = row.deletedAt = now();
      await this.table(key).put(row);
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
      // Older archived rows have only an update timestamp.
      if (
        med.state === "archived" &&
        scheduledAt >= (med.archivedAt ?? med.updatedAt)
      )
        throw new StorageError("Occurrence at or after archival");
      // A late entry uses the prescription at the scheduled occurrence.
      const next = (
        await this.table("medication_changes")
          .where("medicationId")
          .equals(med.id)
          .sortBy("effectiveAt")
      ).find((change) => change.effectiveAt > scheduledAt);
      const prescription = next?.previous ?? med.prescription;
      checkSchedule(prescription, scheduledAt);
      // The original unique index may contain non-zero seconds from v1.
      const end = scheduledAt.slice(0, 16) + ":59.999Z";
      const existing = await this.table("medication_logs")
        .where("[medicationId+scheduledAt]")
        .between([med.id, scheduledAt], [med.id, end], true, true)
        .first();
      if (existing) throw new StorageError("Duplicate scheduled dose");
      return this.insert("medication_logs", {
        ...input,
        scheduledAt,
        dosageSnapshot: prescription.dosage,
      });
    });
  }
}
