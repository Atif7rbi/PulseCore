import { useState, useEffect, createContext, useContext } from "react";
import {
  load,
  empty,
  demo,
  day,
  clock,
  wall,
  date,
  kilos,
  kg,
  number,
  type Data,
} from "./data";
import { LocalRecords } from "../db/database";
import { validWeight, weightError } from "../db/models";
import { weightProgress } from "./measurements";
import { cancelPush } from "./push";
import { defaultRules } from "./reminders";
import type { Settings, ReminderRules } from "../db/models";
import type { FormInfo } from "./forms";
import {
  House,
  HeartPulse,
  Leaf,
  Pill,
  Files,
  Scale,
  Utensils,
  GlassWater,
  FlaskConical,
  Timer,
  Moon,
  Footprints,
  Syringe,
  Bell,
  Activity,
} from "lucide-react";
import type { Icon } from "./ui";
export const nav = ["الرئيسية", "الصحة", "نمط الحياة", "الأدوية", "التقارير"];
export const icons = [House, HeartPulse, Leaf, Pill, Files];
export const signs: Record<string, Icon> = {
  الضغط: HeartPulse,
  الوزن: Scale,
  الدواء: Pill,
  وجبة: Utensils,
  الماء: GlassWater,
  التحاليل: FlaskConical,
  الصيام: Timer,
  النوم: Moon,
  النشاط: Footprints,
  حقنة: Syringe,
  تذكير: Bell,
  النبض: Activity,
};
export const tones: Record<string, string> = {
  النبض: "rose",
  الوزن: "purple",
  الدواء: "blue",
  وجبة: "orange",
  الماء: "cyan",
  التحاليل: "rose",
};
export const defaults = [
  "ضغط الدم",
  "النبض والوزن",
  "تسجيل سريع",
  "أدوية اليوم",
  "بين الوجبات",
  "تقدّم الوزن",
  "شرب الماء",
  "السجل الصحي",
  "التذكيرات",
  "ملخص نمط الحياة",
];
const initial = {
  theme: "تلقائي",
  hour: "24 ساعة",
  unit: "kg",
  length: "cm",
  order: defaults,
  hidden: [] as string[],
  hide: false,
  remind: true,
  rules: defaultRules as ReminderRules,
  backup: false,
  started: false,
};
const key = demo ? "pulse.preview" : "pulse.preferences";
function fromSettings(s: Settings) {
  const order = s.cards.map((c) => c.key).filter((x) => defaults.includes(x));
  return {
    theme: { dark: "ليلي", light: "نهاري", system: "تلقائي" }[s.appearance],
    hour: s.timeFormat === "12h" ? "12 ساعة" : "24 ساعة",
    unit: s.weightUnit,
    length: s.lengthUnit,
    order: [...new Set([...order, ...defaults])],
    hidden: s.cards.filter((c) => !c.visible).map((c) => c.key),
    hide: s.privacy.hideValues,
    remind: s.reminders.enabled,
    rules: s.reminders.rules ?? defaultRules,
    backup: s.backup.encrypted,
    started: s.onboardingComplete,
  };
}
async function writeSettings(p: typeof initial) {
  const db = new LocalRecords();
  await db.open();
  try {
    await db.atomic(async () => {
      const old = await db.current("settings");
      const values: Omit<Settings, "id" | "createdAt" | "updatedAt"> = {
        appearance:
          p.theme === "ليلي"
            ? "dark"
            : p.theme === "نهاري"
              ? "light"
              : "system",
        timeFormat: p.hour === "12 ساعة" ? "12h" : "24h",
        weightUnit: p.unit === "lb" ? "lb" : "kg",
        lengthUnit: p.length === "in" ? "in" : "cm",
        cards: [
          ...p.order.map((key) => ({ key, visible: !p.hidden.includes(key) })),
          ...(old?.cards.filter((c) => !defaults.includes(c.key)) ?? []),
        ],
        reminders: {
          enabled: p.remind,
          times: old?.reminders.times ?? [],
          rules: p.rules,
        },
        privacy: { hideValues: p.hide },
        backup: { encrypted: p.backup },
        onboardingComplete: p.started,
      };
      if (old) await db.update("settings", old.id, values);
      else await db.create("settings", values);
    });
  } finally {
    db.close();
  }
}
function read() {
  try {
    const prefs = {
      ...initial,
      ...JSON.parse(localStorage.getItem(key) ?? "{}"),
    } as typeof initial;
    return {
      ...prefs,
      order: [
        ...new Set([
          ...prefs.order.filter((key) => defaults.includes(key)),
          ...defaults,
        ]),
      ],
    };
  } catch {
    return initial;
  }
}
const backupKey = "pulse.backup-download-started";
const resetChannel = "pulse.reset";
export async function resetLocalData() {
  await cancelPush().catch(() => {
    /* Retry a pending revocation on the next launch. */
  });
  const db = new LocalRecords();
  await db.open();
  try {
    await db.clearAll();
  } finally {
    db.close();
  }
  try {
    for (const item of [
      key,
      backupKey,
      "pulse.preview",
      "pulse.reminder-status",
      "pulse.push-private",
      "pulse.push-revoked",
    ])
      localStorage.removeItem(item);
    localStorage.setItem(resetChannel, crypto.randomUUID());
    localStorage.removeItem(resetChannel);
  } catch {
    // The database is already empty. Notify other windows independently.
  }
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(resetChannel);
    channel.postMessage("reset");
    channel.close();
  }
  location.reload();
}
function readBackupStarted() {
  try {
    const value = localStorage.getItem(backupKey);
    if (value && Number.isFinite(Date.parse(value))) return value;
  } catch {
    // Browser storage can be unavailable.
  }
  return undefined;
}
export function useModel() {
  const [prefs, setPrefs] = useState(read),
    [data, setData] = useState<Data>(empty),
    [state, status] = useState("جارٍ فتح التخزين المحلي…"),
    [page, setPage] = useState(nav[0]!),
    [tab, setTab] = useState(""),
    [sheet, open] = useState(""),
    [form, setForm] = useState<FormInfo>(),
    [failed, fail] = useState(false),
    [saved, notify] = useState(0);
  const [backupStarted, setBackupStarted] = useState(readBackupStarted);
  function markBackupStarted() {
    if (demo) return;
    const timestamp = new Date().toISOString();
    setBackupStarted(timestamp);
    try {
      localStorage.setItem(backupKey, timestamp);
    } catch {
      // Retain the timestamp in memory for this session.
    }
  }
  useEffect(() => {
    if (demo) return;
    const channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel(resetChannel)
        : undefined;
    const reload = () => location.reload();
    channel?.addEventListener("message", reload);
    const sync = (event: StorageEvent) => {
      if (event.key === resetChannel && event.newValue && !channel) reload();
      if (event.key === backupKey) setBackupStarted(readBackupStarted());
    };
    window.addEventListener("storage", sync);
    return () => {
      channel?.close();
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => notify(0), 1500);
    return () => clearTimeout(t);
  }, [saved]);
  async function refresh() {
    const d = await load();
    setData(d);
    if (d.settings) setPrefs(fromSettings(d.settings));
    else if (!demo) setPrefs(initial);
    status(demo ? "بيانات تجريبية" : "التخزين المحلي جاهز");
  }
  async function update(change: Partial<typeof initial>) {
    const next = { ...prefs, ...change };
    setPrefs(next);
    try {
      if (demo) localStorage.setItem(key, JSON.stringify(next));
      else await writeSettings(next);
      fail(false);
      notify(Date.now());
      return true;
    } catch {
      fail(true);
      if (!demo) await refresh().catch(() => {});
      return false;
    }
  }
  function go(p: string, t = "") {
    setPage(p);
    setTab(t);
    open("");
    window.scrollTo(0, 0);
  }
  function edit(kind: string, other?: Omit<FormInfo, "kind">) {
    setForm({ kind, ...other });
    open(
      kind === "الملف"
        ? "تعديل الملف الشخصي"
        : kind === "تناول"
          ? "تسجيل الجرعة"
          : (other?.record || other?.entry ? "تعديل " : "تسجيل ") + kind,
    );
  }
  useEffect(() => {
    load()
      .then(async (d) => {
        if (!demo && !d.settings && localStorage.getItem(key)) {
          await writeSettings(read());
          await refresh();
          return;
        }
        setData(d);
        if (d.settings) setPrefs(fromSettings(d.settings));
        else if (!demo) setPrefs(initial);
        status(demo ? "بيانات تجريبية" : "التخزين المحلي جاهز");
      })
      .catch(() =>
        status("تعذّر فتح السجلات المحلية. راجع التخزين أو تعارض السجلات."),
      );
  }, []);
  useEffect(() => {
    if (demo || state !== "التخزين المحلي جاهز") return;
    const reload = (event: Event) => {
      if (event instanceof PageTransitionEvent && !event.persisted) return;
      if (document.visibilityState === "visible") {
        status("تحديث السجلات المحلية…");
        void refresh().catch(() => status("تعذّر تحديث السجلات المحلية"));
      }
    };
    document.addEventListener("visibilitychange", reload);
    window.addEventListener("pageshow", reload);
    return () => {
      document.removeEventListener("visibilitychange", reload);
      window.removeEventListener("pageshow", reload);
    };
  }, [state]);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      const dark =
        prefs.theme === "ليلي" || (prefs.theme === "تلقائي" && mq.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document
        .querySelector("meta[name=theme-color]")
        ?.setAttribute("content", dark ? "#0D1B2A" : "#F2F7F7");
    }
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [prefs.theme]);
  const bp = [...data.bp].sort(
      (a, b) =>
        b.measuredAt.localeCompare(a.measuredAt) ||
        b.createdAt.localeCompare(a.createdAt),
    ),
    weights = [...data.weights].sort(
      (a, b) =>
        b.measuredAt.localeCompare(a.measuredAt) ||
        b.createdAt.localeCompare(a.createdAt),
    );
  const p = data.profile,
    b = bp[0],
    validWeights = weights.filter(validWeight),
    // Keep the timeline chronological, but show the last saved weight as current.
    savedWeights = [...validWeights].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    ),
    w = savedWeights[0],
    previousWeight = savedWeights[1],
    unit = prefs.unit,
    convert = (v: number) => number(v * (unit === "lb" ? 1 / 0.45359237 : 1));
  const current = w ? kilos(w) : undefined,
    base = validWeights
      .filter((x) => !p?.trackingStart || day(x.measuredAt) >= p.trackingStart)
      .at(-1),
    target =
      p?.targetWeight && !weightError(p.targetWeight.value, p.targetWeight.unit)
        ? kg(p.targetWeight)
        : undefined;
  const { progress, change, percent, remaining } = weightProgress(
    base && kilos(base),
    current,
    target,
  );
  const bmi =
    p?.height && current
      ? number(
          current /
            (p.height.value * (p.height.unit === "cm" ? 0.01 : 0.0254)) ** 2,
        )
      : undefined;
  const time = (t: string) => clock(t, prefs.hour === "12 ساعة");
  const stamp = (t: string) =>
    (day(t) === day() ? "اليوم" : date(t)) + " · " + time(wall(t));
  return {
    prefs,
    backupStarted,
    markBackupStarted,
    refresh,
    update,
    data,
    state,
    page,
    tab,
    go,
    open,
    sheet,
    form,
    edit,
    failed,
    saved,
    p,
    b,
    w,
    previousWeight,
    bp,
    weights,
    validWeights,
    current,
    base,
    target,
    progress,
    change,
    percent,
    remaining,
    unit,
    convert,
    bmi,
    time,
    stamp,
  };
}
export const Context = createContext<ReturnType<typeof useModel> | null>(null);
export const useApp = () => useContext(Context)!;
