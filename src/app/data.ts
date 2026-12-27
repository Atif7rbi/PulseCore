import { history, type Entry } from "./history";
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
  entry?: Entry;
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
    const [settings, profile, bp, weights, meds, logs, changes, fasts, extra] =
      await Promise.all([
        db.current("settings"),
        db.current("profile"),
        db.list("blood_pressure_records"),
        db.list("weight_records"),
        db.list("medications"),
        db.list("medication_logs"),
        db.list("medication_changes"),
        db.list("fasting_sessions"),
        history(db),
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
      extra,
    };
  } finally {
    db.close();
  }
}
export * from "./time";
