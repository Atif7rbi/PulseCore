import type { Data, Extra } from "./data";
import { day, wall, kilos, number, elapsed, armLabel } from "./time";
import { validWeight } from "../db/models";
import {
  pressureLabel,
  pressureNotes,
  pressureSeries,
  excluded,
} from "./measurements";
import { compareLabs } from "./history";

export const sections = [
  "ضغط الدم",
  "الوزن",
  "الأدوية",
  "الصيام والتغذية",
  "التحاليل",
];
export const types = [
  "التقرير الصحي الشامل",
  ...sections.map((s) => "تقرير " + s),
];
export const periods = [
  "اليوم",
  "آخر 7 أيام",
  "آخر 30 يومًا",
  "فترة مخصصة",
  "جميع السجلات",
];
export const comparisons = [
  "الفترة السابقة",
  "أسبوع بأسبوع",
  "شهر بشهر",
  "فترتان مخصصتان",
];
export type Range = { start: string; end: string };
export type Options = {
  type: string;
  selection: string[];
  range: Range;
  previous?: Range;
  anonymous: boolean;
};
export type Line = { date: string; details: string };
type Metric = { name: string; value: number; unit: string };
type Series = { label: string; values: number[]; labels: string[] };
type Block = {
  title: string;
  rows: Line[];
  metrics: Metric[];
  charts: Series[];
  notes: string[];
};
export type Report = ReturnType<typeof buildReport>;
const shift = (date: string, n: number) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export function periodRange(
  period: string,
  today: string,
  custom: Range,
): Range {
  if (period === periods[3]) return custom;
  if (period === periods[4]) return { start: "", end: today };
  return {
    start: shift(
      today,
      period === periods[1] ? -6 : period === periods[2] ? -29 : 0,
    ),
    end: today,
  };
}
export function compareRanges(
  mode: string,
  today: string,
  range: Range,
  other: Range,
) {
  if (mode === comparisons[3]) return { range, previous: other };
  if (mode === comparisons[2]) {
    const start = today.slice(0, 7) + "-01";
    const end = shift(start, -1);
    return {
      range: { start, end: today },
      previous: { start: end.slice(0, 7) + "-01", end },
    };
  }
  const start = mode === comparisons[1] ? shift(today, -6) : range.start;
  const end = mode === comparisons[1] ? today : range.end;
  if (!start) return { range };
  const length = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
  return {
    range: { start, end },
    previous: { start: shift(start, -length), end: shift(start, -1) },
  };
}
export const rangeTitle = (r: Range) =>
  r.start ? r.start + " – " + r.end : "جميع السجلات حتى " + r.end;
const stamp = (t: string) => (t.length === 10 ? t : day(t) + " " + wall(t));
const mean = (values: number[]) =>
  values.reduce((a, b) => a + b, 0) / values.length;
const join = (...a: (string | undefined)[]) => a.filter(Boolean).join(" · ");
const active = <T extends { deletedAt?: string }>(items: T[]) =>
  items.filter((x) => !x.deletedAt);
const signed = (n: number) => (n > 0 ? "+" : "") + number(n);
function makeBlock(data: Data, title: string, range: Range): Block {
  const rows: Line[] = [],
    metrics: Metric[] = [],
    charts: Series[] = [],
    notes: string[] = [];
  const inRange = (timestamp: string) => {
    const date = timestamp.length === 10 ? timestamp : day(timestamp);
    return date >= range.start && date <= range.end;
  };
  const add = (time: string, details: string) =>
    rows.push({ date: stamp(time), details });
  const metric = (name: string, value: number, unit = "") =>
    metrics.push({ name, value, unit });
  const extra = data.extra.filter(
    (x) => x.entry && !x.entry.row.deletedAt && inRange(x.time),
  );
  const event = (x: Extra) => add(x.time, join(x.title, x.value, x.detail));
  if (title === sections[0]) {
    const bp = active(data.bp)
      .filter((x) => inRange(x.measuredAt))
      .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
    for (const b of bp)
      add(
        b.measuredAt,
        join(
          b.systolic + "/" + b.diastolic + " mmHg",
          pressureLabel(b),
          b.pulse + " bpm",
          armLabel(b.arm),
          b.oxygenPercent === undefined
            ? undefined
            : "SpO₂ " + b.oxygenPercent + "%",
          pressureNotes(b),
          b.conditions,
          b.notes,
        ),
      );
    if (bp.length) {
      const {
        pressures,
        pulses,
        validOxygen,
        pressureNote,
        pulseNote,
        oxygenNote,
      } = pressureSeries(bp);
      for (const note of [pressureNote, pulseNote, oxygenNote])
        if (note) notes.push(note);
      for (const [key, label, unit] of [
        ["systolic", "الانقباضي", "mmHg"],
        ["diastolic", "الانبساطي", "mmHg"],
        ["pulse", "النبض", "bpm"],
        ["oxygenPercent", "الأكسجين", "%"],
      ] as const) {
        const selected =
          key === "pulse"
            ? pulses
            : key === "oxygenPercent"
              ? validOxygen
              : pressures;
        const values = selected.map((b) => b[key]!);
        if (values.length) metric("متوسط " + label, mean(values), unit);
        if (values.length > 1)
          charts.push({
            label: label + " · " + unit,
            values,
            labels: selected.map((b) => stamp(b.measuredAt)),
          });
      }
    }
  } else if (title === sections[1]) {
    const weights = active(data.weights)
      .filter((x) => inRange(x.measuredAt))
      .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
    const h = data.profile?.deletedAt ? undefined : data.profile?.height;
    const height = h ? h.value * (h.unit === "in" ? 0.0254 : 0.01) : undefined;
    const valid = weights.filter(validWeight);
    const values = valid.map(kilos);
    const note = excluded("الوزن", weights.length - valid.length);
    if (note) notes.push(note);
    for (const w of weights)
      add(
        w.measuredAt,
        join(
          w.weight + " " + w.unit,
          w.waist ? "الخصر " + w.waist.value + " " + w.waist.unit : undefined,
          !validWeight(w)
            ? "راجع الإدخال"
            : height
              ? "BMI " + number(kilos(w) / height ** 2)
              : undefined,
        ),
      );
    if (valid.length) {
      metric("متوسط الوزن", mean(values), "kg");
      if (height)
        metric("آخر مؤشر كتلة الجسم", values.at(-1)! / height ** 2, "kg/m²");
      if (valid.length > 1) {
        metric(
          "التغير من أول قياس إلى آخر قياس",
          values.at(-1)! - values[0]!,
          "kg",
        );
        charts.push({
          label: "الوزن · kg",
          values: values.map(number),
          labels: valid.map((w) => stamp(w.measuredAt)),
        });
      }
    }
  } else if (title === sections[2]) {
    const meds = active(data.meds);
    const name = (id: string) => meds.find((m) => m.id === id)?.name ?? "دواء";
    const logs = active(data.logs).filter((x) => inRange(x.scheduledAt));
    for (const l of logs)
      add(
        l.scheduledAt,
        join(
          name(l.medicationId),
          l.dosageSnapshot,
          { taken: "تم التناول", skipped: "تم التخطي", missed: "فاتت الجرعة" }[
            l.status
          ],
          l.takenAt ? "التناول " + stamp(l.takenAt) : undefined,
        ),
      );
    for (const c of active(data.changes).filter((x) => inRange(x.effectiveAt)))
      add(
        c.effectiveAt,
        join(
          name(c.medicationId),
          "تغيير الوصفة",
          c.previous.dosage + " ← " + c.updated.dosage,
          (c.previous.schedule.frequency === "weekly"
            ? "أسبوعي " + c.previous.schedule.days.join("، ") + " · "
            : "يومي · ") +
            c.previous.schedule.times.join("، ") +
            " ← " +
            (c.updated.schedule.frequency === "weekly"
              ? "أسبوعي " + c.updated.schedule.days.join("، ") + " · "
              : "يومي · ") +
            c.updated.schedule.times.join("، "),
        ),
      );
    const injections = extra.filter((x) => x.kind === "حقنة");
    injections.forEach(event);
    if (logs.length) {
      metric("جرعات مسجلة", logs.length);
      metric("تم التناول", logs.filter((x) => x.status === "taken").length);
      metric("فاتت الجرعة", logs.filter((x) => x.status === "missed").length);
    }
    if (injections.length) metric("الحقن", injections.length);
  } else if (title === sections[3]) {
    const fasts = active(data.fasts).filter((f) => inRange(f.startAt));
    const durations = fasts.flatMap((f) =>
      f.endAt ? [(Date.parse(f.endAt) - Date.parse(f.startAt)) / 3600000] : [],
    );
    for (const f of fasts)
      add(
        f.startAt,
        join(
          "بين الوجبات",
          f.endAt
            ? "النهاية " +
                stamp(f.endAt) +
                " · " +
                elapsed(
                  Math.floor(
                    (Date.parse(f.endAt) - Date.parse(f.startAt)) / 1000,
                  ),
                )
            : "جلسة مفتوحة",
        ),
      );
    if (durations.length)
      metric("متوسط الجلسات المكتملة", mean(durations), "ساعة");
    const lifestyle = extra.filter(
      (x) => !["حقنة", "التحاليل"].includes(x.kind),
    );
    lifestyle.forEach(event);
    const water = [],
      sleep = [],
      activity = [],
      meals = [];
    for (const x of lifestyle) {
      const e = x.entry;
      if (e?.kind === "الماء") water.push(e.row.ml);
      if (e?.kind === "النوم")
        sleep.push(
          (Date.parse(e.row.endAt) - Date.parse(e.row.startAt)) / 3600000,
        );
      if (e?.kind === "النشاط") activity.push(e.row.minutes);
      if (e?.kind === "وجبة" && e.row.type !== "مشروب") meals.push(e.row);
    }
    if (water.length)
      metric(
        "إجمالي الماء",
        water.reduce((a, b) => a + b, 0),
        "مل",
      );
    if (sleep.length) metric("متوسط النوم لكل جلسة", mean(sleep), "ساعة");
    if (activity.length)
      metric(
        "إجمالي النشاط",
        activity.reduce((a, b) => a + b, 0),
        "دقيقة",
      );
    if (meals.length) metric("الوجبات", meals.length);
  } else if (title === sections[4]) {
    const labs = extra.flatMap((x) =>
      x.entry?.kind === "التحاليل" ? [x.entry.row] : [],
    );
    for (const l of labs)
      add(
        l.testDate,
        join(
          l.category,
          l.test,
          l.result,
          l.unit,
          l.range ? "المرجع " + l.range : undefined,
          l.notes,
        ),
      );
    for (const { previous, recent } of compareLabs(labs))
      notes.push(
        join(
          recent.test,
          previous.testDate + " " + previous.result,
          recent.testDate + " " + recent.result,
          recent.unit,
        ),
      );
    if (labs.length) metric("التحاليل", labs.length);
  }
  return {
    title,
    metrics,
    rows: rows.sort((a, b) => a.date.localeCompare(b.date)),
    charts,
    notes,
  };
}
export function buildReport(data: Data, options: Options) {
  const { type, selection, range, previous, anonymous } = options;
  const profile = data.profile?.deletedAt ? undefined : data.profile;
  const identity =
    anonymous || !profile ? undefined : join(profile.name, profile.birthDate);
  const blocks = sections
    .filter((s) => selection.includes(s))
    .map((title) => {
      const current = makeBlock(data, title, range);
      const prior = previous ? makeBlock(data, title, previous) : undefined;
      const summary = current.metrics.map((m) => {
        const old = prior?.metrics.find((x) => x.name === m.name);
        return (
          m.name +
          " · " +
          number(m.value) +
          " " +
          m.unit +
          (old
            ? " · السابق " +
              number(old.value) +
              " · الفرق " +
              signed(m.value - old.value) +
              " " +
              m.unit
            : "")
        );
      });
      if (prior)
        for (const m of prior.metrics)
          if (!current.metrics.some((x) => x.name === m.name))
            summary.push(
              m.name +
                " · السابق " +
                number(m.value) +
                " " +
                m.unit +
                " · لا قياسات حالية",
            );
      if (prior && title === sections[4]) {
        const latest = (period: Range) =>
          data.extra
            .flatMap((x) =>
              x.entry?.kind === "التحاليل" &&
              !x.entry.row.deletedAt &&
              x.time >= period.start &&
              x.time <= period.end
                ? [x.entry.row]
                : [],
            )
            .sort(
              (a, b) =>
                b.testDate.localeCompare(a.testDate) ||
                b.createdAt.localeCompare(a.createdAt),
            );
        const earlier = latest(previous!);
        const compared = new Set<string>();
        for (const lab of latest(range)) {
          const key = JSON.stringify([lab.category, lab.test, lab.unit]);
          if (compared.has(key)) continue;
          compared.add(key);
          const match = earlier.find(
            (x) =>
              x.category === lab.category &&
              x.test === lab.test &&
              x.unit === lab.unit,
          );
          if (match)
            summary.push(
              join(
                lab.test,
                match.testDate + " " + match.result,
                lab.testDate + " " + lab.result,
                lab.unit,
              ),
            );
        }
      }
      return { ...current, summary, prior };
    });
  return { type, range, previous, identity, blocks, generatedOn: day() };
}
export const warning =
  "PulseCore أداة تسجيل شخصية. التقارير غير مشفّرة. قد تتضمن الملاحظات والنصوص الحرة معلومات تعريفية. راجعها قبل المشاركة.";
const safe = (text: string) =>
  text.replace(/[\r\n]+/g, " ").replace(/[\\|<>*_`[\]]/g, "\\$&");
export function markdown(report: Report) {
  const lines = [
    "# PulseCore · " + report.type,
    "تاريخ إنشاء التقرير · " + report.generatedOn,
    "فترة التقرير · " + rangeTitle(report.range) + " · توقيت الرياض",
    warning,
  ];
  if (report.identity) lines.push(safe(report.identity));
  if (report.previous)
    lines.push("الفترة السابقة · " + rangeTitle(report.previous));
  for (const b of report.blocks) {
    lines.push("", "## " + b.title, ...b.summary.map((s) => "- " + safe(s)));
    for (const [label, block] of [
      ["الفترة المحددة", b],
      ["المقارنة", b.prior],
    ] as const) {
      if (!block) continue;
      if (report.previous) lines.push("", "### " + label);
      if (!block.rows.length) lines.push("لا توجد سجلات في هذه الفترة");
      else
        lines.push(
          "",
          "| التاريخ | التفاصيل |",
          "| --- | --- |",
          ...block.rows.map(
            (r) =>
              "| " +
              r.date +
              " | " +
              safe(r.details).replace(
                /^(\d+(?:\.\d+)?\/\d+(?:\.\d+)? mmHg)/,
                "\u2066$1\u2069",
              ) +
              " |",
          ),
        );
      lines.push(...block.notes.map((s) => "- " + safe(s)));
    }
  }
  return lines.join("\n") + "\n";
}
