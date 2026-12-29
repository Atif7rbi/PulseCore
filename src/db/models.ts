import { z } from "zod";
export const dateOnly = z.iso.date();
export const utc = z.iso
  .datetime({ precision: 3 })
  .refine(
    (v) => Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v,
  );
export const riyadhDate = (instant: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Riyadh" }).format(
    new Date(utc.parse(instant)),
  );
const text = z.string().trim().min(1);
const positive = z.number().positive();
const weightUnit = z.enum(["kg", "lb"]);
const lengthUnit = z.enum(["cm", "in"]);
const length = z.strictObject({ value: positive, unit: lengthUnit });
const times = z
  .array(z.iso.time({ precision: -1 }))
  .min(1)
  .refine((a) => new Set(a).size === a.length);
const days = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .refine((a) => new Set(a).size === a.length);
const reminderTimes = times.refine((list) => list.length <= 24);
const dailyReminder = z.strictObject({
  enabled: z.boolean(),
  times: reminderTimes,
});
export const reminderRules = z.strictObject({
  medication: z.boolean(),
  fasting: z.union([z.literal(0), z.literal(2), z.literal(4)]).optional(),
  injection: z.strictObject({
    enabled: z.boolean(),
    weekday: z.number().int().min(1).max(7),
    time: z.iso.time({ precision: -1 }),
  }),
  pressure: dailyReminder,
  weight: dailyReminder,
  water: dailyReminder,
  backup: dailyReminder,
});
export type ReminderRules = z.infer<typeof reminderRules>;
const prescription = z.strictObject({
  dosage: text,
  schedule: z.discriminatedUnion("frequency", [
    z.strictObject({ frequency: z.literal("daily"), times }),
    z.strictObject({ frequency: z.literal("weekly"), days, times }),
  ]),
});
export type Prescription = z.infer<typeof prescription>;
export const mealTypes = [
  "فطور",
  "غداء",
  "عشاء",
  "وجبة خفيفة",
  "مشروب",
] as const;
export const labCategories = [
  "الدهون",
  "الجلوكوز",
  "HbA1c",
  "صورة الدم",
  "الكلى",
  "الكبد",
  "الغدة الدرقية",
  "أخرى",
] as const;
export const injectionSites = ["البطن", "الفخذ", "الذراع", "أخرى"] as const;
const recorded = utc.refine((value) => Date.parse(value) <= Date.now());
const notes = text.optional();
const nutrition = z.number().nonnegative().optional();
const injection = {
  injectedAt: recorded,
  prescribedMg: positive,
  site: z.enum(injectionSites),
  notes,
};

export const fields = {
  meal_logs: z.strictObject({
    name: text,
    contents: text,
    type: z.enum(mealTypes),
    eatenAt: recorded,
    notes,
    calories: nutrition,
    proteinG: nutrition,
    carbsG: nutrition,
    fatG: nutrition,
  }),
  water_logs: z.strictObject({ ml: positive, drankAt: recorded }),
  sleep_logs: z
    .strictObject({ startAt: recorded, endAt: recorded, notes })
    .refine((x) => x.endAt > x.startAt),
  activity_logs: z.strictObject({
    type: text,
    minutes: positive,
    steps: z.number().int().nonnegative().optional(),
    distance: z
      .strictObject({ value: positive, unit: z.enum(["km", "mi"]) })
      .optional(),
    recordedAt: recorded,
    notes,
  }),
  lab_results: z.strictObject({
    category: z.enum(labCategories),
    test: text,
    result: text,
    unit: text.optional(),
    range: text.optional(),
    testDate: dateOnly.refine((d) => d <= riyadhDate(new Date().toISOString())),
    notes,
  }),
  injection_logs: z.discriminatedUnion("confirmed", [
    z.strictObject({
      ...injection,
      confirmed: z.literal(true),
      actualMg: positive,
    }),
    z.strictObject({ ...injection, confirmed: z.literal(false) }),
  ]),
  profile: z
    .strictObject({
      name: text,
      birthDate: dateOnly,
      sex: z.enum(["male", "female"]),
      height: length,
      bloodType: z.enum([
        "A+",
        "A-",
        "B+",
        "B-",
        "AB+",
        "AB-",
        "O+",
        "O-",
        "unknown",
      ]),
      photo: z
        .instanceof(Blob)
        .refine((b) => b.type.startsWith("image/"))
        .optional(),
      targetWeight: z.strictObject({ value: positive, unit: weightUnit }),
      trackingStart: dateOnly,
    })
    .partial(),
  blood_pressure_records: z.strictObject({
    systolic: positive,
    diastolic: positive,
    pressureUnit: z.literal("mmHg"),
    pulse: positive,
    oxygenPercent: positive.max(100).optional(),
    arm: z.enum(["left", "right"]).optional(),
    comparisonId: z.uuid().optional(),
    measuredAt: utc,
    conditions: text.optional(),
    notes: text.optional(),
  }),
  weight_records: z.strictObject({
    weight: positive,
    unit: weightUnit,
    measuredAt: utc,
    waist: length.optional(),
  }),
  medications: z.strictObject({
    name: text,
    prescription,
    startsAt: utc.optional(),
    state: z.enum(["active", "archived"]),
  }),
  medication_logs: z
    .strictObject({
      medicationId: z.uuid(),
      scheduledAt: utc,
      takenAt: utc.optional(),
      status: z.enum(["taken", "skipped", "missed"]),
      dosageSnapshot: text,
    })
    .refine((r) => (r.status === "taken") === (r.takenAt !== undefined)),
  medication_changes: z.strictObject({
    medicationId: z.uuid(),
    previous: prescription,
    updated: prescription,
    effectiveAt: utc,
  }),
  fasting_sessions: z
    .strictObject({ startAt: utc, endAt: utc.optional() })
    .refine((r) => !r.endAt || r.endAt >= r.startAt),
  settings: z.strictObject({
    appearance: z.enum(["system", "light", "dark"]),
    timeFormat: z.enum(["12h", "24h"]),
    weightUnit,
    lengthUnit,
    cards: z.array(z.strictObject({ key: text, visible: z.boolean() })),
    reminders: z.strictObject({
      enabled: z.boolean(),
      times: z.array(z.iso.time({ precision: -1 })),
      rules: reminderRules.optional(),
    }),
    privacy: z.strictObject({ hideValues: z.boolean() }),
    backup: z.strictObject({ encrypted: z.boolean() }),
    onboardingComplete: z.boolean(),
  }),
};
export interface Metadata {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}
export interface Profile extends Metadata, z.infer<typeof fields.profile> {}
// Historical backups are validated structurally. Only new writes require ordered readings.
export const pressureLimits = {
  systolic: [50, 300],
  diastolic: [30, 200],
  pulse: [20, 300],
  oxygenPercent: [70, 100],
} as const;
type PressureField = keyof typeof pressureLimits;
export function pressureErrors(values: Partial<Record<PressureField, number>>) {
  const errors: Partial<Record<PressureField, string>> = {};
  for (const field of Object.keys(pressureLimits) as PressureField[]) {
    const value = values[field];
    if (field === "oxygenPercent" && value === undefined) continue;
    const [min, max] = pressureLimits[field];
    if (
      value === undefined ||
      !Number.isFinite(value) ||
      value < min ||
      value > max
    )
      errors[field] =
        (field === "oxygenPercent" ? "راجع الإدخال · " : "") +
        "أدخل قيمة بين " +
        min +
        " و" +
        max;
  }
  if (
    values.systolic !== undefined &&
    values.diastolic !== undefined &&
    !errors.systolic &&
    !errors.diastolic &&
    values.systolic <= values.diastolic
  )
    errors.systolic = "يجب أن يكون الانقباضي أعلى من الانبساطي";
  return errors;
}
// Entry checks are deliberately separate from the historical backup schema.
export function toKg(value: number, unit: string) {
  return unit === "lb" ? value * 0.45359237 : value;
}
export function weightError(value: number, unit: string) {
  const kg = toKg(value, unit);
  if (!Number.isFinite(kg) || kg < 10 || kg > 700)
    return "راجع الإدخال · وزن البالغين من 10 إلى 700 كجم أو ما يعادله بالرطل";
}
export function validPressure(
  row: Pick<BloodPressure, "systolic" | "diastolic">,
) {
  const errors = pressureErrors(row);
  return !errors.systolic && !errors.diastolic;
}
export function validPulse(row: Pick<BloodPressure, "pulse">) {
  return !pressureErrors(row).pulse;
}
export function validWeight(row: Pick<Weight, "weight" | "unit">) {
  return !weightError(row.weight, row.unit);
}
export interface BloodPressure
  extends Metadata, z.infer<typeof fields.blood_pressure_records> {}
export interface Weight
  extends Metadata, z.infer<typeof fields.weight_records> {}
export interface Medication
  extends Metadata, z.infer<typeof fields.medications> {
  archivedAt?: string;
}
export interface MedicationLog
  extends Metadata, z.infer<typeof fields.medication_logs> {}
export interface MedicationChange
  extends Metadata, z.infer<typeof fields.medication_changes> {}
export interface FastingSession
  extends Metadata, z.infer<typeof fields.fasting_sessions> {
  activeKey?: "active";
}
export interface Settings extends Metadata, z.infer<typeof fields.settings> {}
export type Meal = Metadata & z.infer<typeof fields.meal_logs>;
export type Water = Metadata & z.infer<typeof fields.water_logs>;
export type Sleep = Metadata & z.infer<typeof fields.sleep_logs>;
export type ActivityLog = Metadata & z.infer<typeof fields.activity_logs>;
export type Lab = Metadata & z.infer<typeof fields.lab_results>;
export type Injection = Metadata & z.infer<typeof fields.injection_logs>;
export interface RecordsByStore {
  meal_logs: Meal;
  water_logs: Water;
  sleep_logs: Sleep;
  activity_logs: ActivityLog;
  lab_results: Lab;
  injection_logs: Injection;
  profile: Profile;
  blood_pressure_records: BloodPressure;
  weight_records: Weight;
  medications: Medication;
  medication_logs: MedicationLog;
  medication_changes: MedicationChange;
  fasting_sessions: FastingSession;
  settings: Settings;
}
