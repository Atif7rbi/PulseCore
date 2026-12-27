import { LocalRecords } from "../db/database";
import type {
  Settings,
  Profile,
  Medication,
  MedicationLog,
  MedicationChange,
  Weight,
  BloodPressure,
  FastingSession,
} from "../db/models";
export type Extra = {
  kind: string;
  title: string;
  value: string;
  time: string;
  detail?: string;
};
export type Data = {
  settings?: Settings;
  profile?: Profile;
  bp: BloodPressure[];
  weights: Weight[];
  meds: Medication[];
  logs: MedicationLog[];
  changes: MedicationChange[];
  fasts: FastingSession[];
  extra: Extra[];
};
export const empty: Data = {
  bp: [],
  weights: [],
  meds: [],
  logs: [],
  changes: [],
  fasts: [],
  extra: [],
};
export const demo = import.meta.env.DEV && location.search.includes("demo=1");
export async function load(): Promise<Data> {
  if (import.meta.env.DEV && demo) return (await import("./demo")).sample();
  const db = new LocalRecords();
  await db.open();
  try {
    const [settings, profile, bp, weights, meds, logs, changes, fasts] =
      await Promise.all([
        db.current("settings"),
        db.current("profile"),
        db.list("blood_pressure_records"),
        db.list("weight_records"),
        db.list("medications"),
        db.list("medication_logs"),
        db.list("medication_changes"),
        db.list("fasting_sessions"),
      ]);
    return {
      settings,
      profile,
      bp,
      weights,
      meds,
      logs,
      changes,
      fasts: fasts.sort((a, b) => b.startAt.localeCompare(a.startAt)),
      extra: [],
    };
  } finally {
    db.close();
  }
}
export const zone = "Asia/Riyadh";
export const day = (v: Date | string = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date(v));
export const wall = (v: Date | string = new Date()) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(v));
export const date = (v: string) =>
  new Date(v).toLocaleDateString("ar-EG-u-nu-latn", {
    timeZone: zone,
    month: "short",
    day: "numeric",
  });
export const kg = (w: { value: number; unit: string }) =>
  w.value * (w.unit === "lb" ? 0.45359237 : 1);
export const kilos = (w: Weight) => kg({ value: w.weight, unit: w.unit });
export const number = (n: number) => Number(n.toFixed(1));
export const clock = (t: string, h12: boolean) =>
  h12
    ? (Number(t.slice(0, 2)) % 12 || 12) +
      t.slice(2) +
      (Number(t.slice(0, 2)) >= 12 ? " م" : " ص")
    : t;
export function elapsed(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
