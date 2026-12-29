import type { BloodPressure } from "../db/models";
import { number } from "./time";

export function homePressure({
  systolic,
  diastolic,
}: Pick<BloodPressure, "systolic" | "diastolic">) {
  if (systolic >= 135 || diastolic >= 85) return "مرتفع";
  if (systolic < 90 || diastolic < 60) return "منخفض";
  return "طبيعي";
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
