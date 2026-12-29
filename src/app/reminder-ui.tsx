import { useState, useEffect, useRef } from "react";
import { Bell, X } from "lucide-react";
import { useApp } from "./model";
import { PushSettings, type usePush } from "./push";
import { nextToday, nextFasting } from "./push-schedule";
import { Glyph, Toggle, Row, Empty } from "./ui";
import {
  dailyKinds,
  dueReminders,
  latestInjection,
  type DailyKind,
  type Reminder,
} from "./reminders";
import { reminderRules, type ReminderRules } from "../db/models";
import { day, wall, demo } from "./data";

const weekdays = [
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
  "الأحد",
];
const notice =
  "تظهر التنبيهات داخل التطبيق عند فتحه أو العودة إليه. لا يُضمن وصولها وهو مغلق.";
export function ReminderSettings({
  push,
}: {
  push: ReturnType<typeof usePush>;
}) {
  const { prefs, update, go, data, time, backupStarted } = useApp();
  const latest = latestInjection(data, Date.now());
  const timestamp = (value: string) => day(value) + " · " + time(wall(value));
  const [rules, setRules] = useState(prefs.rules);
  const [error, show] = useState("");
  const [busy, wait] = useState(false);
  function set(next: ReminderRules) {
    show("");
    setRules(next);
  }
  const save = async () => {
    const result = reminderRules.safeParse(rules);
    if (!result.success)
      return show("أدخل وقتًا لكل موعد وتجنّب تكرار الأوقات في التذكير نفسه.");
    wait(true);
    if (await update({ rules: result.data })) go("الإعدادات");
    else show("تعذّر حفظ التذكيرات");
    wait(false);
  };
  const change = (key: DailyKind, values: ReminderRules[DailyKind]) =>
    set({ ...rules, [key]: values });
  return (
    <>
      <PushSettings push={push} />
      <section className="reminder-settings">
        <h3>
          <Glyph icon={Bell} />
          التذكيرات الداخلية
        </h3>
        <small>جميع المواعيد بتوقيت الرياض. {notice}</small>
        <Toggle
          label="تفعيل التذكيرات"
          on={prefs.remind}
          set={(remind) => update({ remind })}
        />
        <label>
          إشعارات الصيام المتقطع
          <select
            value={rules.fasting ?? 0}
            onChange={(e) =>
              set({ ...rules, fasting: Number(e.target.value) as 0 | 2 | 4 })
            }
          >
            <option value="0">إيقاف</option>
            <option value="2">كل ساعتين</option>
            <option value="4">كل أربع ساعات</option>
          </select>
        </label>
        <small>
          يُحسب الموعد التالي من بداية الجلسة النشطة. لا تُرسل إشعارات الفترات
          الماضية.
        </small>
        <Toggle
          label="مواعيد الأدوية"
          on={rules.medication}
          set={(medication) => set({ ...rules, medication })}
        />
        <small>تُستخدم المواعيد اليومية والأسبوعية من الوصفات النشطة.</small>
        <Row
          title="تعديل مواعيد الأدوية"
          action={() => go("الأدوية", "أدويتي")}
        />
      </section>
      <section className="reminder-settings">
        <Toggle
          label="الحقنة الأسبوعية"
          on={rules.injection.enabled}
          set={(enabled) =>
            set({ ...rules, injection: { ...rules.injection, enabled } })
          }
        />
        {latest && !prefs.hide && (
          <small>
            آخر حقنة مسجّلة · <bdi>{timestamp(latest.time)}</bdi>
          </small>
        )}
        {rules.injection.enabled && (
          <div className="pair">
            <label>
              اليوم
              <select
                value={rules.injection.weekday}
                onChange={(e) =>
                  set({
                    ...rules,
                    injection: { ...rules.injection, weekday: +e.target.value },
                  })
                }
              >
                {weekdays.map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              وقت الحقنة
              <input
                type="time"
                dir="ltr"
                value={rules.injection.time}
                onChange={(e) =>
                  set({
                    ...rules,
                    injection: { ...rules.injection, time: e.target.value },
                  })
                }
              />
            </label>
          </div>
        )}
      </section>
      {(Object.keys(dailyKinds) as DailyKind[]).map((key) => {
        const rule = rules[key];
        const title = dailyKinds[key];
        return (
          <section key={key} className="reminder-settings">
            <Toggle
              label={title}
              on={rule.enabled}
              set={(enabled) => change(key, { ...rule, enabled })}
            />
            {key === "backup" && backupStarted && !prefs.hide && (
              <small>
                آخر بدء لتنزيل نسخة · <bdi>{timestamp(backupStarted)}</bdi>
              </small>
            )}
            {rule.enabled && (
              <>
                {rule.times.map((t, i) => (
                  <div className="between" key={i}>
                    <label>
                      وقت {title} {i + 1}
                      <input
                        dir="ltr"
                        type="time"
                        value={t}
                        onChange={(e) =>
                          change(key, {
                            ...rule,
                            times: rule.times.map((v, n) =>
                              n === i ? e.target.value : v,
                            ),
                          })
                        }
                      />
                    </label>
                    {rule.times.length > 1 && (
                      <button
                        className="round"
                        aria-label={"حذف موعد " + title + " " + (i + 1)}
                        onClick={() =>
                          change(key, {
                            ...rule,
                            times: rule.times.filter((_, n) => n !== i),
                          })
                        }
                      >
                        <X />
                      </button>
                    )}
                  </div>
                ))}
                {rule.times.length < 24 && (
                  <button
                    className="link"
                    onClick={() =>
                      change(key, { ...rule, times: [...rule.times, ""] })
                    }
                  >
                    إضافة وقت {title}
                  </button>
                )}
              </>
            )}
          </section>
        );
      })}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={save}>
        حفظ التذكيرات
      </button>
    </>
  );
}
const key = "pulse.reminder-status";
function readStatus(today: string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      value?.date === today &&
      Array.isArray(value.seen) &&
      Array.isArray(value.hidden)
    )
      return value as { date: string; seen: string[]; hidden: string[] };
  } catch {
    /* Storage is optional for notification deduplication. */
  }
  return { date: today, seen: [] as string[], hidden: [] as string[] };
}
export function useReminders() {
  const { data, prefs, state, go, edit, open, time, sheet, backupStarted } =
    useApp();
  const [now, setNow] = useState(Date.now);
  const today = day(new Date(now));
  const [hidden, hide] = useState(() => readStatus(today).hidden);
  const [toast, setToast] = useState<string[]>([]);
  const last = useRef<ReturnType<typeof readStatus> | null>(null);
  if (!last.current) last.current = readStatus(today);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      tick();
      timer = setTimeout(schedule, 60000 - (Date.now() % 60000));
    }
    function sync(event: StorageEvent) {
      if (event.key !== key || demo) return;
      last.current = readStatus(day());
      hide(last.current.hidden);
    }
    schedule();
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", schedule);
    window.addEventListener("pageshow", schedule);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", schedule);
      window.removeEventListener("pageshow", schedule);
    };
  }, []);
  useEffect(() => {
    setNow(Date.now());
  }, [backupStarted, prefs.rules, data]);
  const start = data.fasts.find((x) => !x.endAt && !x.deletedAt)?.startAt;
  const [fast, setFast] = useState<ReturnType<typeof nextFasting>>();
  useEffect(() => {
    setFast(
      prefs.remind
        ? nextFasting(data, prefs.rules.fasting, Date.now())
        : undefined,
    );
  }, [start, prefs.remind, prefs.rules.fasting]);
  const upcoming =
    !demo && prefs.remind && state === "التخزين المحلي جاهز"
      ? nextToday(data, prefs.rules, now, backupStarted)
      : undefined;
  const due =
    !demo && prefs.remind && state === "التخزين المحلي جاهز"
      ? dueReminders(data, prefs.rules, now, backupStarted)
      : [];
  if (
    fast &&
    fast.at <= now &&
    day(new Date(fast.at)) === today &&
    start &&
    prefs.remind &&
    prefs.rules.fasting === fast.every &&
    Date.parse(start) + fast.hours! * 3600000 === fast.at
  ) {
    due.push({
      kind: "fasting",
      key: "fasting:" + fast.at,
      title: "الصيام المتقطع",
      time: wall(new Date(fast.at)),
    });
  }
  const list = due
    .filter((x) => !hidden.includes(x.key))
    .map((item) =>
      prefs.hide
        ? {
            ...item,
            title: item.kind === "medication" ? "موعد دواء" : item.title,
            latestInjection: undefined,
          }
        : item,
    );
  const detail = (item: Reminder) => (
    <>
      {time(item.time)}
      {item.latestInjection && (
        <>
          <br />
          آخر حقنة مسجّلة ·{" "}
          <bdi>
            {day(item.latestInjection)} · {time(wall(item.latestInjection))}
          </bdi>
        </>
      )}
    </>
  );
  const signature = list.map((x) => x.key).join("|");
  useEffect(() => {
    if (sheet || document.visibilityState !== "visible" || demo) return;
    if (last.current!.date !== today) {
      last.current = readStatus(today);
      hide(last.current.hidden);
    }
    const unseen = list.filter(
      (x) =>
        !last.current!.seen.includes(x.key) &&
        !last.current!.hidden.includes(x.key),
    );
    if (!unseen.length) return;
    last.current!.seen.push(...unseen.map((x) => x.key));
    try {
      localStorage.setItem(key, JSON.stringify(last.current));
    } catch {
      /* Keep the current session working. */
    }
    setToast(unseen.map((x) => x.key));
  }, [signature, today, sheet]);
  const active = list.filter((x) => toast.includes(x.key));
  useEffect(() => {
    if (!toast.length) return;
    const timer = setTimeout(() => setToast([]), 8500);
    return () => clearTimeout(timer);
  }, [toast]);
  function dismiss(item: Reminder) {
    last.current!.hidden.push(item.key);
    hide([...last.current!.hidden]);
    try {
      localStorage.setItem(key, JSON.stringify(last.current));
    } catch {
      /* In-memory dismissal still applies. */
    }
  }
  function action(item: Reminder) {
    setToast([]);
    if (item.kind === "fasting") go("نمط الحياة", "الصيام المتقطع");
    else if (item.kind === "medication") go("الأدوية");
    else if (item.kind === "injection") go("الأدوية", "الحقن");
    else if (item.kind === "backup") open("نسخة احتياطية");
    else
      edit(
        {
          pressure: "الضغط",
          weight: "الوزن",
          water: "الماء",
        }[item.kind],
      );
  }
  const banner =
    active.length && !sheet ? (
      <aside className="reminder-banner" aria-live="polite">
        <button onClick={() => action(active[0]!)}>
          <Bell size={19} />
          <span>
            {active[0]!.title} · {detail(active[0]!)}
            {active.length > 1 ? " · +" + (active.length - 1) : ""}
          </span>
        </button>
        <button
          className="round"
          aria-label="إغلاق التنبيه"
          onClick={() => setToast([])}
        >
          <X size={17} />
        </button>
      </aside>
    ) : null;
  const dashboard = (
    <section>
      <div className="between">
        <h3>
          <Glyph icon={Bell} tone="orange" />
          التذكيرات
        </h3>
        <button className="link" onClick={() => go("إدارة التذكيرات")}>
          إدارة
        </button>
      </div>
      {demo ? (
        data.extra
          .filter((x) => x.kind === "تذكير")
          .map((x) => <Row key={x.title} title={x.title} end={x.value} />)
      ) : (
        <>
          {upcoming && (
            <small className="notice">
              موعد قادم اليوم ·{" "}
              {upcoming.kind === "injection"
                ? "الحقنة الأسبوعية"
                : upcoming.kind === "medication"
                  ? "موعد الدواء"
                  : upcoming.title}{" "}
              · <bdi>{time(upcoming.time)}</bdi>
            </small>
          )}
          {!list.length && !upcoming && <Empty>لا توجد تذكيرات مستحقة</Empty>}
          {list.length > 0 && <small>مستحق الآن</small>}
          {list.map((item) => (
            <div className="between" key={item.key}>
              <Row
                title={item.title}
                info={detail(item)}
                action={() => action(item)}
              />
              <button
                className="round"
                aria-label={"إخفاء تذكير " + item.title + " " + item.time}
                onClick={() => dismiss(item)}
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </>
      )}
    </section>
  );
  return { banner, dashboard };
}
