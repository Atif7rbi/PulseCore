import { z } from "zod";
import { LocalRecords, schemaV1, schemaV2 } from "./database";
import { fields, utc, type RecordsByStore as Rows } from "./models";
import { version as appVersion } from "../../package.json";

type Store = keyof Rows;
type Stores = Record<Store, Rows[Store][]>;
const keys = Object.keys(schemaV2) as Store[];
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const maxBytes = 64 * 1024 * 1024;
const invalid = () => new Error("ملف النسخة غير صالح أو غير مكتمل");
const metadata = z.strictObject({
  id: z.uuid(),
  createdAt: utc,
  updatedAt: utc,
  deletedAt: utc.optional(),
});
const header = z.strictObject({
  database: z.literal("PulseCoreDB"),
  version: z.union([z.literal(1), z.literal(2)]),
  exportedAt: utc,
  stores: z.record(z.string(), z.array(z.unknown())),
});
const current = header.extend({
  appVersion: z.string().trim().min(1).max(80),
  format: z.literal(1),
  counts: z.record(z.string(), z.number().int().nonnegative()),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
});
const encryption = z.strictObject({
  format: z.literal("PulseCore-encrypted"),
  version: z.literal(1),
  cipher: z.literal("AES-GCM"),
  kdf: z.literal("PBKDF2-SHA256"),
  iterations: z.literal(600000),
  salt: z.string(),
  iv: z.string(),
  payload: z.string(),
});
function base64(bytes: Uint8Array) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 8192)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return btoa(chunks.join(""));
}
function decode(value: string) {
  const raw = atob(value);
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  if (base64(bytes) !== value) throw invalid();
  return bytes;
}
async function digest(value: unknown) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(JSON.stringify(value)),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  const secret = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    secret,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function exportBackup(db: LocalRecords, password?: string) {
  const snapshot = await db.snapshot();
  const profiles = [];
  for (const row of snapshot.stores.profile ?? []) {
    if ("photo" in row && row.photo instanceof Blob) {
      const photo = row.photo;
      profiles.push({
        ...row,
        photo: {
          type: photo.type,
          base64: base64(new Uint8Array(await photo.arrayBuffer())),
        },
      });
    } else profiles.push(row);
  }
  const stores = { ...snapshot.stores, profile: profiles };
  const counts = Object.fromEntries(
    Object.entries(stores).map(([name, items]) => [name, items.length]),
  );
  const body = { ...snapshot, stores, format: 1, appVersion, counts };
  const json = JSON.stringify({ ...body, checksum: await digest(body) });
  if (password === undefined) {
    if (encoder.encode(json).length > maxBytes) throw invalid();
    return json;
  }
  if (password.length < 8) throw new Error("استخدم ثمانية أحرف على الأقل");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const params = {
    format: "PulseCore-encrypted",
    version: 1,
    cipher: "AES-GCM",
    kdf: "PBKDF2-SHA256",
    iterations: 600000,
    salt: base64(salt),
    iv: base64(iv),
  };
  const result = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: encoder.encode(JSON.stringify(params)),
    },
    await key(password, salt),
    encoder.encode(json),
  );
  const encrypted = JSON.stringify({
    ...params,
    payload: base64(new Uint8Array(result)),
  });
  if (encrypted.length > maxBytes) throw invalid();
  return encrypted;
}
function validateRow(store: Store, input: unknown) {
  const raw = z.record(z.string(), z.unknown()).parse(input);
  if (
    !input ||
    typeof input !== "object" ||
    Object.keys(input).length !== Object.keys(raw).length
  )
    throw invalid();
  const { id, createdAt, updatedAt, deletedAt, ...values } = raw;
  const meta = metadata.parse({ id, createdAt, updatedAt, deletedAt });
  if (
    meta.updatedAt < meta.createdAt ||
    (meta.deletedAt && meta.deletedAt < meta.createdAt)
  )
    throw invalid();
  if (store === "profile" && values.photo !== undefined) {
    const photo = z
      .strictObject({
        type: z.string().regex(/^image\/[a-zA-Z0-9.+-]+$/),
        base64: z.string().min(1),
      })
      .parse(values.photo);
    const bytes = decode(photo.base64);
    if (bytes.length > 8000000) throw invalid();
    values.photo = new Blob([bytes], { type: photo.type });
  }
  const extras: Record<string, unknown> = {};
  if (store === "medications" && "archivedAt" in values) {
    extras.archivedAt = utc.parse(values.archivedAt);
    if (values.state !== "archived") throw invalid();
    delete values.archivedAt;
  }
  if (store === "fasting_sessions") {
    const active = !values.endAt && !meta.deletedAt;
    if (values.activeKey !== (active ? "active" : undefined)) throw invalid();
    if (active) extras.activeKey = "active";
    delete values.activeKey;
  }
  const parsed = fields[store].parse(values);
  return { ...parsed, ...extras, ...meta } as Rows[Store];
}
function validateLinks(stores: Stores) {
  const active = (name: Store) => stores[name].filter((x) => !x.deletedAt);
  for (const name of ["profile", "settings", "fasting_sessions"] as const) {
    if (
      active(name).filter((row) => !("endAt" in row) || !row.endAt).length > 1
    )
      throw invalid();
  }
  const pairs = new Map<string, Set<string>>();
  for (const row of stores.blood_pressure_records as Rows["blood_pressure_records"][]) {
    if (!row.comparisonId) continue;
    const arms = pairs.get(row.comparisonId) ?? new Set<string>();
    if (!row.arm || arms.has(row.arm)) throw invalid();
    arms.add(row.arm);
    pairs.set(row.comparisonId, arms);
  }
  const meds = new Map(
    (stores.medications as Rows["medications"][]).map((m) => [m.id, m]),
  );
  const seen = new Set<string>();
  for (const log of stores.medication_logs as Rows["medication_logs"][]) {
    const med = meds.get(log.medicationId);
    const slot = log.medicationId + log.scheduledAt.slice(0, 16);
    if (
      !med ||
      med.deletedAt ||
      seen.has(slot) ||
      (med.startsAt && log.scheduledAt < med.startsAt)
    )
      throw invalid();
    seen.add(slot);
  }
  const changes = (stores.medication_changes as Rows["medication_changes"][])
    .slice()
    .sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt));
  const prescriptions = new Map<string, string>();
  for (const c of changes) {
    const med = meds.get(c.medicationId);
    const slot = c.medicationId + c.effectiveAt;
    if (
      !med ||
      med.deletedAt ||
      seen.has(slot) ||
      (med.startsAt && c.effectiveAt < med.startsAt)
    )
      throw invalid();
    seen.add(slot);
    const expected =
      prescriptions.get(c.medicationId) ?? JSON.stringify(med.prescription);
    if (expected !== JSON.stringify(c.updated)) throw invalid();
    prescriptions.set(c.medicationId, JSON.stringify(c.previous));
  }
}
export async function inspectBackup(json: string, password?: string) {
  if (encoder.encode(json).length > maxBytes) throw invalid();
  let raw: unknown = JSON.parse(json);
  const encrypted =
    typeof raw === "object" &&
    raw !== null &&
    "format" in raw &&
    raw.format === "PulseCore-encrypted";
  if (encrypted) {
    if (!password) throw new Error("أدخل كلمة مرور النسخة");
    const { payload, ...params } = encryption.parse(raw);
    const salt = decode(params.salt),
      iv = decode(params.iv);
    if (salt.length !== 16 || iv.length !== 12) throw invalid();
    try {
      const decrypted = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv,
          additionalData: encoder.encode(JSON.stringify(params)),
        },
        await key(password, salt),
        decode(payload),
      );
      raw = JSON.parse(decoder.decode(decrypted));
    } catch {
      throw new Error("كلمة المرور غير صحيحة أو الملف تالف");
    }
  }
  const modern = typeof raw === "object" && raw !== null && "format" in raw;
  if (encrypted && !modern) throw invalid();
  const verified = modern ? current.parse(raw) : undefined;
  const backup = verified ?? header.parse(raw);
  if (verified) {
    const body = { ...(raw as Record<string, unknown>) };
    delete body.checksum;
    if (backup.version !== 2 || (await digest(body)) !== verified.checksum)
      throw invalid();
  }
  const expected = backup.version === 1 ? Object.keys(schemaV1) : keys;
  if (
    Object.keys(backup.stores).length !== expected.length ||
    expected.some((k) => !Object.hasOwn(backup.stores, k))
  )
    throw invalid();
  if (
    verified &&
    (Object.keys(verified.counts).length !== expected.length ||
      expected.some((k) => verified.counts[k] !== backup.stores[k]?.length))
  )
    throw invalid();
  const stores = {} as Stores;
  const ids = new Set<string>();
  for (const store of keys) {
    stores[store] = (backup.stores[store] ?? []).map((input) => {
      const row = validateRow(store, input);
      if (ids.has(row.id)) throw invalid();
      ids.add(row.id);
      return row;
    });
  }
  validateLinks(stores);
  return {
    version: backup.version,
    exportedAt: backup.exportedAt,
    appVersion: verified?.appVersion,
    encrypted,
    counts: keys.map((name) => ({ name, count: stores[name].length })),
    restore: (db: LocalRecords) => db.replaceAll(stores),
  };
}
