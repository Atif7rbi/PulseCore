import type {
  Meal,
  Water,
  Sleep,
  ActivityLog,
  Lab,
  Injection,
} from "../db/models";
import type { LocalRecords } from "../db/database";
import { day, elapsed, wall } from "./time";

export type Entry =
  | { kind: "وجبة"; row: Meal }
  | { kind: "الماء"; row: Water }
  | { kind: "النوم"; row: Sleep }
  | { kind: "النشاط"; row: ActivityLog }
  | { kind: "التحاليل"; row: Lab }
  | { kind: "حقنة"; row: Injection };

export function sleepDuration(start: string, end: string) {
  return elapsed(Math.floor((Date.parse(end) - Date.parse(start)) / 1000));
}
// Isolate each Latin measurement within the Arabic row.
const doseText = (mg: number) => "\u2066" + mg + " mg\u2069";
const join = (...values: (string | undefined)[]) =>
  values.filter(Boolean).join(" · ");
export async function history(db: LocalRecords) {
  const [meals, water, sleep, activities, labs, injections] = await Promise.all(
    [
      db.list("meal_logs"),
      db.list("water_logs"),
      db.list("sleep_logs"),
      db.list("activity_logs"),
      db.list("lab_results"),
      db.list("injection_logs"),
    ],
  );
  return [
    ...meals.map((row) => ({
      kind: "وجبة",
      title: row.name,
      time: row.eatenAt,
      value: row.type,
      detail: join(
        row.contents,
        ...(
          [
            [row.calories, "سعرة"],
            [row.proteinG, "غ بروتين"],
            [row.carbsG, "غ كربوهيدرات"],
            [row.fatG, "غ دهون"],
          ] as const
        ).map(([n, u]) => (n === undefined ? undefined : n + " " + u)),
        row.notes,
      ),
      entry: { kind: "وجبة", row } as const,
    })),
    ...water.map((row) => ({
      kind: "الماء",
      title: "شرب الماء",
      time: row.drankAt,
      value: row.ml + " مل",
      entry: { kind: "الماء", row } as const,
    })),
    ...sleep.map((row) => ({
      kind: "النوم",
      title: "النوم",
      time: row.endAt,
      value: sleepDuration(row.startAt, row.endAt),
      detail: join(
        day(row.startAt) +
          " " +
          wall(row.startAt) +
          " ← " +
          day(row.endAt) +
          " " +
          wall(row.endAt),
        row.notes,
      ),
      entry: { kind: "النوم", row } as const,
    })),
    ...activities.map((row) => ({
      kind: "النشاط",
      title: row.type,
      time: row.recordedAt,
      value: row.minutes + " دقيقة",
      detail: join(
        row.steps === undefined ? undefined : row.steps + " خطوة",
        row.distance
          ? "\u2066" + row.distance.value + " " + row.distance.unit + "\u2069"
          : undefined,
        row.notes,
      ),
      entry: { kind: "النشاط", row } as const,
    })),
    ...labs.map((row) => ({
      kind: "التحاليل",
      title: row.test,
      time: row.testDate,
      value: row.unit ? row.result + " " + row.unit : row.result,
      detail: join(
        row.category,
        row.range ? "المرجع " + row.range : undefined,
        row.notes,
      ),
      entry: { kind: "التحاليل", row } as const,
    })),
    ...injections.map((row) => ({
      kind: "حقنة",
      title: "تيرزيباتيد",
      time: row.injectedAt,
      value: row.confirmed
        ? "الفعلي · " + doseText(row.actualMg)
        : "الجرعة غير مؤكدة",
      detail: join(
        "الموصوف " + doseText(row.prescribedMg),
        row.site,
        row.notes,
      ),
      entry: { kind: "حقنة", row } as const,
    })),
  ].sort((a, b) => b.time.localeCompare(a.time));
}
export function daily(entries: import("./data").Extra[]) {
  const today = day();
  const rows = entries.filter((x) => day(x.time) === today);
  let water = 0,
    meals = 0,
    minutes = 0,
    sleepSeconds = 0,
    steps = 0;
  for (const item of rows) {
    const entry = item.entry;
    if (entry?.kind === "الماء") water += entry.row.ml;
    else if (entry?.kind === "وجبة" && entry.row.type !== "مشروب") meals++;
    else if (entry?.kind === "النشاط") {
      minutes += entry.row.minutes;
      steps += entry.row.steps ?? 0;
    } else if (entry?.kind === "النوم")
      sleepSeconds += Math.floor(
        (Date.parse(entry.row.endAt) - Date.parse(entry.row.startAt)) / 1000,
      );
    else if (!entry && item.kind === "الماء") water += parseFloat(item.value);
    else if (!entry && item.kind === "وجبة") meals++;
    else if (!entry && item.kind === "النشاط")
      minutes += parseFloat(item.value);
  }
  return {
    water: Number(water.toFixed(2)),
    meals,
    minutes: Number(minutes.toFixed(2)),
    steps,
    sleep: elapsed(sleepSeconds),
    sleepSeconds,
  };
}
export function weekStart(time: string) {
  const date = new Date(day(time));
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() || 7) + 1);
  return date.toISOString().slice(0, 10);
}
export function compareLabs(rows: Lab[]) {
  const groups = new Map<string, Lab[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.category, row.test, row.unit]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups.values())
    .filter((group) => group.length > 1)
    .map((group) => {
      const [recent, previous] = group.sort(
        (a, b) =>
          b.testDate.localeCompare(a.testDate) ||
          b.createdAt.localeCompare(a.createdAt),
      );
      return { recent: recent!, previous: previous! };
    });
}
