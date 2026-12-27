import {
  dateOnly,
  riyadhDate,
  type Medication,
  type MedicationChange,
  type Prescription,
} from "./models";

export function canMarkMissed(scheduledAt: string, now = Date.now()) {
  return Date.parse(scheduledAt) <= now;
}

function effectivePrescription(
  med: Medication,
  changes: MedicationChange[],
  instant: string,
) {
  if (med.startsAt && instant < med.startsAt) return;
  const cutoff = med.archivedAt ?? med.updatedAt;
  if (med.state === "archived" && instant >= cutoff) return;
  return (
    changes.find((c) => c.effectiveAt > instant)?.previous ?? med.prescription
  );
}

function matches(p: Prescription, date: string, time: string) {
  const schedule = p.schedule;
  const weekday = new Date(date).getUTCDay() || 7;
  return (
    schedule.times.includes(time) &&
    (schedule.frequency === "daily" || schedule.days.includes(weekday))
  );
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Riyadh",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});

export function prescriptionAt(
  med: Medication,
  changes: MedicationChange[],
  instant: string,
) {
  const p = effectivePrescription(med, changes, instant);
  if (p && matches(p, riyadhDate(instant), clock.format(new Date(instant))))
    return p;
}

export function occurrencesOn(
  med: Medication,
  changes: MedicationChange[],
  date: string,
) {
  if (!dateOnly.safeParse(date).success) return [];
  const history = changes
    .filter((c) => c.medicationId === med.id)
    .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
  const times = new Set(
    [med.prescription, ...history.map((c) => c.previous)].flatMap(
      (p) => p.schedule.times,
    ),
  );
  return [...times].sort().flatMap((time) => {
    const instant = new Date(date + "T" + time + ":00+03:00").toISOString();
    const p = effectivePrescription(med, history, instant);
    return p && matches(p, date, time)
      ? [{ time, instant, dosage: p.dosage }]
      : [];
  });
}
