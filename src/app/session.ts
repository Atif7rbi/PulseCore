import type { Extra } from "./data";
import { elapsed } from "./time";
export function since(start: string, now: number) {
  return elapsed(Math.max(0, Math.floor((now - Date.parse(start)) / 1000)));
}
export function lastMeal(entries: Extra[], now: number) {
  return entries
    .filter(
      (x) =>
        x.kind === "وجبة" &&
        Date.parse(x.time) <= now &&
        (!x.entry ||
          (x.entry.kind === "وجبة" &&
            !x.entry.row.deletedAt &&
            x.entry.row.type !== "مشروب")),
    )
    .sort((a, b) => b.time.localeCompare(a.time))[0];
}
