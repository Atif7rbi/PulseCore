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
const periods = [
  [0, 6, "قد يتراجع الإنسولين تدريجيًا مع انتهاء امتصاص الوجبة."],
  [4, 12, "قد يساهم الكبد في توفير الجلوكوز من مخزونه."],
  [8, 24, "قد يزداد استخدام الأحماض الدهنية كمصدر للطاقة."],
  [12, 36, "قد يتزايد إنتاج الكيتونات في الكبد."],
] as const;
export function fastingContext(hours: number) {
  const relevant = periods.filter(([from, to]) => hours >= from && hours < to);
  return relevant.length
    ? relevant.map(([, , text]) => text).join(" ")
    : "قد تتغيّر مصادر الطاقة بمرور الوقت، ويختلف ذلك بين الأشخاص.";
}
