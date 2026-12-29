import type { ReminderRules } from "../db/models";
import type { Data } from "./data";
import {
  dailyKinds,
  doseSlots,
  todayReminders,
  type Reminder,
} from "./reminders";
import { day, wall } from "./time";

export type PushKind = Reminder["kind"];
export type Job = {
  kind: PushKind;
  at: number;
  every: 2 | 4 | 24 | 168;
  hours?: number;
  until?: number;
};
const hour = 3600000;
export function nextFasting(
  data: Data,
  interval: ReminderRules["fasting"],
  now: number,
): Job | undefined {
  const session = data.fasts.find((x) => !x.endAt && !x.deletedAt);
  if (!session || !interval) return;
  const start = Date.parse(session.startAt);
  const hours =
    (Math.max(0, Math.floor((now - start) / (hour * interval))) + 1) * interval;
  return { kind: "fasting", at: start + hours * hour, every: interval, hours };
}
export function pushSchedule(data: Data, rules: ReminderRules, now: number) {
  const jobs = new Map<string, Job>();
  const add = (job: Job) => {
    const key = job.kind + ":" + job.at;
    const previous = jobs.get(key);
    if (!previous || (previous.until ?? Infinity) < (job.until ?? Infinity))
      jobs.set(key, job);
  };
  const today = day(new Date(now));
  const at = (time: string) => Date.parse(today + "T" + time + ":00+03:00");
  for (const kind of Object.keys(dailyKinds) as (keyof typeof dailyKinds)[]) {
    if (!rules[kind].enabled) continue;
    for (const time of rules[kind].times) {
      const start = at(time);
      add({ kind, at: start > now ? start : start + 24 * hour, every: 24 });
    }
  }
  if (rules.injection.enabled) {
    const { weekday, time } = rules.injection;
    const offset = (weekday - (new Date(today).getUTCDay() || 7) + 7) % 7;
    const start = at(time) + offset * 24 * hour;
    add({
      kind: "injection",
      at: start > now ? start : start + 168 * hour,
      every: 168,
    });
  }
  if (rules.medication) {
    // Compile one week per effective prescription locally, including future changes.
    // No prescription, medication name or record ID leaves the device.
    for (const med of data.meds) {
      if (med.deletedAt || med.state !== "active") continue;
      const start = Math.max(now, Date.parse(med.startsAt ?? "") || now);
      const changes = data.changes
        .filter(
          (c) =>
            !c.deletedAt &&
            c.medicationId === med.id &&
            Date.parse(c.effectiveAt) > start,
        )
        .map((c) => Date.parse(c.effectiveAt))
        .sort((a, b) => a - b);
      const boundaries = [start, ...changes];
      for (const [index, from] of boundaries.entries()) {
        const until = boundaries[index + 1];
        const firstDay = Date.parse(day(new Date(from)));
        const seen = new Set<string>();
        for (let i = 0; i <= 7; i++) {
          const date = new Date(firstDay + i * 24 * hour)
            .toISOString()
            .slice(0, 10);
          for (const slot of doseSlots({ ...data, meds: [med] }, date)) {
            const instant = Date.parse(slot.iso);
            if (
              instant < from ||
              instant <= now ||
              (until && instant >= until) ||
              slot.log
            )
              continue;
            const key = new Date(date).getUTCDay() + ":" + slot.t;
            if (seen.has(key)) continue;
            seen.add(key);
            add({ kind: "medication", at: instant, every: 168, until });
          }
        }
      }
    }
  }
  const fast = nextFasting(data, rules.fasting, now);
  if (fast) add(fast);
  return [...jobs.values()].sort((a, b) => a.at - b.at);
}
export function nextToday(
  data: Data,
  rules: ReminderRules,
  now: number,
  backupStarted?: string,
) {
  const today = day(new Date(now));
  const fast = nextFasting(data, rules.fasting, now);
  const future = todayReminders(data, rules, now, backupStarted).filter(
    (x) => x.time > wall(new Date(now)),
  );
  const next = future[0];
  if (
    fast &&
    day(new Date(fast.at)) === today &&
    (!next || wall(new Date(fast.at)) < next.time)
  )
    return {
      kind: "fasting" as const,
      title: "الصيام المتقطع",
      time: wall(new Date(fast.at)),
    };
  return next;
}
