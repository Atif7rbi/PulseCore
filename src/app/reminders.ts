import { occurrencesOn } from "../db/occurrences";
import type { ReminderRules } from "../db/models";
import type { Data } from "./data";
import { day, wall } from "./time";

const daily = () => ({ enabled: false, times: ["09:00"] });
export const defaultRules: ReminderRules = {
  medication: true,
  injection: { enabled: false, weekday: 1, time: "09:00" },
  pressure: daily(),
  weight: daily(),
  water: daily(),
  backup: daily(),
};
export const dailyKinds = {
  pressure: "قياس الضغط",
  weight: "قياس الوزن",
  water: "شرب الماء",
  backup: "النسخ الاحتياطي",
} as const;
export type DailyKind = keyof typeof dailyKinds;
export type Reminder = {
  key: string;
  kind: DailyKind | "medication" | "injection" | "fasting";
  title: string;
  time: string;
  latestInjection?: string;
};

export function doseSlots(data: Data, date: string, historical = false) {
  return data.meds
    .filter((m) => !m.deletedAt && (historical || m.state === "active"))
    .flatMap((m) =>
      occurrencesOn(m, data.changes, date).map(
        ({ time: t, instant: iso, dosage }) => {
          const log = data.logs.find(
            (x) =>
              !x.deletedAt &&
              x.medicationId === m.id &&
              x.scheduledAt.slice(0, 16) === iso.slice(0, 16),
          );
          return { m, t, iso, log, dose: log?.dosageSnapshot ?? dosage };
        },
      ),
    )
    .sort((a, b) => a.t.localeCompare(b.t));
}
export function latestInjection(data: Data, now: number) {
  return data.extra.reduce<Data["extra"][number] | undefined>(
    (latest, item) => {
      if (
        item.kind !== "حقنة" ||
        item.entry?.row.deletedAt ||
        Date.parse(item.time) > now
      )
        return latest;
      return !latest || item.time > latest.time ? item : latest;
    },
    undefined,
  );
}
export function todayReminders(
  data: Data,
  rules: ReminderRules,
  now: number,
  backupStarted?: string,
) {
  const today = day(new Date(now));
  const result = new Map<string, Reminder>();
  const add = (
    kind: Reminder["kind"],
    title: string,
    t: string,
    id: string = kind,
    latestInjection?: string,
  ) => {
    const key = today + ":" + id + ":" + t;
    result.set(key, { key, kind, title, time: t, latestInjection });
  };
  if (rules.medication)
    for (const { m, t, log } of doseSlots(data, today)) {
      if (!log) add("medication", m.name, t, m.id);
    }
  const injection = rules.injection;
  if (
    injection.enabled &&
    (new Date(today).getUTCDay() || 7) === injection.weekday
  ) {
    const latest = latestInjection(data, now);
    const uncertain =
      latest?.entry?.kind === "حقنة" && !latest.entry.row.confirmed;
    // Earlier records cannot be assigned to this reminder with certainty.
    if (
      !latest ||
      uncertain ||
      day(latest.time) !== today ||
      wall(latest.time) < injection.time
    ) {
      add(
        "injection",
        latest && injection.time <= wall(new Date(now))
          ? "مراجعة سجل الحقن"
          : "الحقن الأسبوعية",
        injection.time,
        "injection",
        latest?.time,
      );
    }
  }
  const events = {
    pressure: data.bp.filter((x) => !x.deletedAt).map((x) => x.measuredAt),
    weight: data.weights.filter((x) => !x.deletedAt).map((x) => x.measuredAt),
    water: data.extra
      .filter((x) => x.kind === "الماء" && !x.entry?.row.deletedAt)
      .map((x) => x.time),
    backup: backupStarted ? [backupStarted] : [],
  };
  for (const kind of Object.keys(dailyKinds) as DailyKind[]) {
    const rule = rules[kind];
    if (!rule.enabled) continue;
    for (const t of rule.times) {
      const recorded = events[kind].some(
        (x) => day(x) === today && wall(x) >= t && Date.parse(x) <= now,
      );
      if (!recorded) add(kind, dailyKinds[kind], t);
    }
  }
  return [...result.values()].sort((a, b) => a.time.localeCompare(b.time));
}

export function dueReminders(
  data: Data,
  rules: ReminderRules,
  now: number,
  backupStarted?: string,
) {
  const time = wall(new Date(now));
  return todayReminders(data, rules, now, backupStarted).filter(
    (item) => item.time <= time,
  );
}
