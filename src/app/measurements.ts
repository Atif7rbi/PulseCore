import {
  validPressure,
  validPulse,
  pressureErrors,
  type BloodPressure,
} from "../db/models";
import { number } from "./time";

export function homePressure({
  systolic,
  diastolic,
}: Pick<BloodPressure, "systolic" | "diastolic">) {
  if (systolic >= 180 || diastolic >= 120) return "مرتفع جدًا";
  if (systolic >= 135 || diastolic >= 85) return "مرتفع";
  if (systolic < 90 || diastolic < 60) return "منخفض";
  return "طبيعي";
}
export function pressureLabel(
  row: Pick<BloodPressure, "systolic" | "diastolic">,
) {
  return validPressure(row) ? homePressure(row) : "راجع الإدخال";
}
export function oxygenLabel(oxygenPercent?: number) {
  if (oxygenPercent === undefined) return;
  if (pressureErrors({ oxygenPercent }).oxygenPercent) return "راجع الإدخال";
  if (oxygenPercent < 95) return "الأكسجين منخفض";
}
export function pressureNotes(row: BloodPressure) {
  const issues = pressureErrors(row);
  return [
    issues.pulse && "النبض · راجع الإدخال",
    issues.oxygenPercent
      ? "الأكسجين · راجع الإدخال"
      : oxygenLabel(row.oxygenPercent),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function pressureSeries(rows: BloodPressure[]) {
  const pressures = rows.filter(validPressure);
  const pulses = rows.filter(validPulse);
  const oxygen = rows.filter((x) => x.oxygenPercent !== undefined);
  const validOxygen = oxygen.filter((x) => !pressureErrors(x).oxygenPercent);
  return {
    pressures,
    pulses,
    oxygen,
    validOxygen,
    pressureNote: excluded("الضغط", rows.length - pressures.length),
    pulseNote: excluded("النبض", rows.length - pulses.length),
    oxygenNote: excluded("الأكسجين", oxygen.length - validOxygen.length),
  };
}
export function excluded(label: string, count: number) {
  return count ? label + " · قيم مستبعدة: " + count : undefined;
}
export function weightProgress(
  start?: number,
  current?: number,
  target?: number,
) {
  const change =
    start !== undefined && current !== undefined ? current - start : undefined;
  const percent =
    change !== undefined && start ? number((change / start) * 100) : undefined;
  const remaining =
    current !== undefined && target !== undefined
      ? number(Math.abs(target - current))
      : undefined;
  let progress: number | undefined;
  if (target !== undefined && start !== undefined && current !== undefined) {
    progress =
      start === target
        ? current === target
          ? 100
          : 0
        : Math.max(
            0,
            Math.min(
              100,
              Math.round(((current - start) / (target - start)) * 100),
            ),
          );
  }
  return { change, percent, remaining, progress };
}
