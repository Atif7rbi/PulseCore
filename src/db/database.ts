import Dexie from "dexie";
import {
  fields,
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
  async get<K extends Store>(key: K, id: string) {
    try {
      const row = await this.table(key).get(id);
      return row?.deletedAt ? undefined : row;
    } catch (cause) {
      throw new StorageError("Cannot read " + key, { cause });
    }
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
      ...data,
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
    return this.atomic(() => this.insert(key, input));
  }
  update<K extends Editable>(key: K, id: string, input: Input<K>) {
    return this.atomic(async () => {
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
      await this.table("medications").put({
        ...med,
        state: "archived",
        updatedAt: now(),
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
      // A late entry uses the prescription at the scheduled occurrence.
      const next = (
        await this.table("medication_changes")
          .where("medicationId")
          .equals(med.id)
          .sortBy("effectiveAt")
      ).find((change) => change.effectiveAt > input.scheduledAt);
      return this.insert("medication_logs", {
        ...input,
        dosageSnapshot: (next?.previous ?? med.prescription).dosage,
      });
    });
  }
}
