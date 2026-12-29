import { useState, useEffect, useId } from "react";
import {
  BookOpen,
  Timer,
  Pill,
  Clock3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { topics, rotatingTopic } from "./education";
import { since, fastingContext } from "./session";
import { useApp, signs, tones } from "./model";
import { canMarkMissed } from "../db/occurrences";
import { doseSlots } from "./reminders";
import { day, elapsed, type Extra as EventRow } from "./data";
import { Row, Add, Empty, Tabs, Glyph } from "./ui";
import { Extra } from "./health";
import { validWeight } from "../db/models";
import { pressureLabel, pressureNotes } from "./measurements";
import type { Medication, Prescription } from "../db/models";
function ActiveTimer({ start, full }: { start: string; full: boolean }) {
  const { stamp } = useApp();
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const context = fastingContext((now - Date.parse(start)) / 3600000);
  return (
    <>
      <small>مدة الجلسة اليدوية</small>
      <div className={full ? "dial" : "value"} dir="ltr">
        {since(start, now)}
      </div>
      <small>البداية · {stamp(start)}</small>
      <div className="fasting-context">
        <strong>ما الذي قد يحدث الآن؟</strong>
        <small>{context}</small>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "إخفاء التفاصيل" : "اقرأ المزيد"}
          {expanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
        </button>
        <div id={detailsId} hidden={!expanded}>
          <p>
            هذه فترات تقريبية متداخلة لشرح عمليات عامة. تختلف الاستجابة بحسب
            الوجبة والنشاط والفرد، ولا يقيس العداد مستويات الهرمونات أو
            الكيتونات.
          </p>
          <p>
            خلال 0–6 ساعات قد يستمر الامتصاص ثم يتراجع الإنسولين تدريجيًا. خلال
            4–12 ساعة قد يساهم الكبد في توفير الجلوكوز من الجليكوجين.
          </p>
          <p>
            خلال 8–24 ساعة قد يزداد استخدام الأحماض الدهنية، وخلال 12–36 ساعة قد
            يرتفع إنتاج الكيتونات بدرجات متفاوتة.
          </p>
          <p>
            توقيت الالتهام الذاتي غير مثبت عند البشر. يمكنك إنهاء الصيام في أي
            وقت.
          </p>
          <a
            href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9423781/"
            target="_blank"
            rel="noreferrer"
          >
            مرجع التغيّرات الأيضية
          </a>
          <a
            href="https://pubmed.ncbi.nlm.nih.gov/35142356/"
            target="_blank"
            rel="noreferrer"
          >
            مراجعة الصيام والالتهام الذاتي
          </a>
        </div>
      </div>
    </>
  );
}
export function TimerCard({ full = false }: { full?: boolean }) {
  const { data, go, edit } = useApp();
  const active = data.fasts.find((x) => !x.endAt);
  return (
    <section className="center">
      <h3>
        <Glyph icon={Timer} />
        الصيام المتقطع
      </h3>
      {active ? (
        <ActiveTimer key={active.startAt} start={active.startAt} full={full} />
      ) : (
        <small>لا توجد جلسة نشطة</small>
      )}
      {full && <small>تسجيل وجبة لا يبدأ الجلسة اليدوية ولا ينهيها.</small>}
      <div className={active ? "pair" : "stack"}>
        <button
          className="primary"
          onClick={() =>
            edit("الصيام", {
              session: active,
              details: active ? "إنهاء الصيام" : "بدء الصيام",
            })
          }
        >
          {active ? "إنهاء الصيام" : "بدء الصيام"}
        </button>
        {active && (
          <button
            className="soft"
            onClick={() =>
              edit("الصيام", { session: active, details: "تعديل البداية" })
            }
          >
            تعديل البداية
          </button>
        )}
      </div>
      <button className="link" onClick={() => go("نمط الحياة", "تثقيف")}>
        <BookOpen />
        تعرّف أكثر
      </button>
    </section>
  );
}
function Education() {
  const { data } = useApp();
  const start = data.fasts.find((x) => !x.endAt)?.startAt;
  const [now, tick] = useState(Date.now);
  const [selected, select] = useState<number>();
  useEffect(() => {
    if (!start) return;
    const id = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [start]);
  const index = selected ?? rotatingTopic(start, now);
  const card = topics[index]!;
  return (
    <>
      <section className="education">
        <small>
          دليل بين الوجبات · {index + 1} / {topics.length}
        </small>
        <h2>{card.title}</h2>
        <p>{card.body}</p>
        <small>
          يتغيّر موضوع القراءة كل ساعة أثناء الجلسة. توقيت البطاقة لا يحدّد وقت
          حدوث أي عملية في الجسم.
        </small>
        <details>
          <summary>المصدر · {card.source}</summary>
          <a
            href={card.url}
            rel="noreferrer noopener"
            target="_blank"
            dir="ltr"
          >
            {card.url}
          </a>
          {card.safety && (
            <a href={card.safety} target="_blank" rel="noreferrer noopener">
              NHS · الجفاف وطلب المساعدة
            </a>
          )}
        </details>
        <div className="between">
          <button disabled={!index} onClick={() => select(index - 1)}>
            السابق
          </button>
          {start && selected !== undefined && (
            <button className="link" onClick={() => select(undefined)}>
              عرض تلقائي
            </button>
          )}
          <button
            disabled={index === topics.length - 1}
            onClick={() => select(index + 1)}
          >
            التالي
          </button>
        </div>
      </section>
      <section>
        {topics.map((topic, i) => (
          <Row
            key={topic.title}
            icon={BookOpen}
            title={topic.title}
            end={i === index ? "●" : ""}
            action={() => {
              select(i);
              window.scrollTo(0, 0);
            }}
          />
        ))}
      </section>
    </>
  );
}
export function Lifestyle() {
  const { go, tab, data, stamp, edit } = useApp();
  const items = [
    "الصيام المتقطع",
    "الوجبات",
    "شرب الماء",
    "النشاط والمشي",
    "النوم",
    "تثقيف",
  ];
  const view = tab || items[0]!;

  return (
    <>
      <Tabs items={items} value={view} set={(v) => go("نمط الحياة", v)} />
      {view === "تثقيف" ? (
        <Education />
      ) : view === items[0] ? (
        <>
          <TimerCard full />
          <section>
            <h3>سجل الجلسات</h3>
            {!data.fasts.length && <Empty>لم تبدأ أي جلسة بعد</Empty>}
            {data.fasts.map((f) => (
              <Row
                key={f.id}
                action={() => edit("الصيام", { session: f })}
                end={
                  f.endAt ? (
                    <bdi>
                      {elapsed(
                        Math.floor(
                          (Date.parse(f.endAt) - Date.parse(f.startAt)) / 1000,
                        ),
                      )}
                    </bdi>
                  ) : undefined
                }
                icon={Timer}
                title={stamp(f.startAt)}
                info={f.endAt ? "النهاية · " + stamp(f.endAt) : "مستمرة"}
              />
            ))}
          </section>
        </>
      ) : (
        <Extra
          key={view}
          kind={
            ["الصيام", "وجبة", "الماء", "النشاط", "النوم"][items.indexOf(view)]!
          }
        />
      )}
    </>
  );
}
const weekdays = [
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
  "الأحد",
];
const status = {
  taken: "تم التناول",
  missed: "فاتت الجرعة",
  skipped: "تم التخطي",
};
function schedule(p: Prescription) {
  return (
    p.dosage +
    " · " +
    (p.schedule.frequency === "daily"
      ? "يوميًا"
      : p.schedule.days.map((d) => weekdays[d - 1]).join("، ")) +
    " · " +
    p.schedule.times.join("، ")
  );
}
export function Today({ full = false }: { full?: boolean }) {
  const { data, edit, go, time, stamp } = useApp();
  const [selectedDate, selectDate] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const today = day(new Date(now));
  const date = selectedDate && selectedDate < today ? selectedDate : today;
  const historical = date < today;
  const slots = doseSlots(data, date, historical);
  return (
    <section>
      <div className="between">
        <h3>{historical ? "جرعات سابقة" : "أدوية اليوم"}</h3>
        {!full && (
          <button className="link" onClick={() => go("الأدوية")}>
            الجدول
          </button>
        )}
      </div>
      {full && (
        <div className="between">
          <label>
            تاريخ الجرعات
            <input
              type="date"
              dir="ltr"
              value={date}
              max={today}
              onChange={(e) =>
                selectDate(e.target.value < today ? e.target.value : "")
              }
            />
          </label>
          {historical && (
            <button className="link" onClick={() => selectDate("")}>
              العودة لليوم
            </button>
          )}
        </div>
      )}
      {!slots.length && (
        <Empty>
          لا توجد جرعات مجدولة {historical ? "في هذا التاريخ" : "اليوم"}
        </Empty>
      )}
      {slots.map(({ m, t, iso, log, dose }) => (
        <div key={m.id + t}>
          <Row
            icon={log?.status === "taken" ? CheckCircle2 : Pill}
            tone={log ? "mint" : "blue"}
            title={m.name}
            info={
              dose +
              " · " +
              time(t) +
              (m.state === "archived" ? " · مؤرشف" : "")
            }
            end={<small>{log ? status[log.status] : "لم تُسجّل بعد"}</small>}
          />
          {!log && (
            <div className="pair">
              {["تم التناول", "فاتت الجرعة"].map((x) => (
                <button
                  className="soft"
                  key={x}
                  disabled={x === "فاتت الجرعة" && !canMarkMissed(iso, now)}
                  onClick={() =>
                    edit("تناول", {
                      slot: { medicationId: m.id, scheduledAt: iso },
                      initial: x,
                      details: m.name + " · " + stamp(iso) + " · " + dose,
                    })
                  }
                >
                  {x}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
export function Medications() {
  const { data, go, tab, edit, stamp } = useApp();
  const [chosen, pick] = useState<Medication>();
  const selected = data.meds.find(
    (m) =>
      m.id === chosen?.id && (m.state === "archived") === (tab === "الأرشيف"),
  );
  const view = tab || "اليوم";
  const logs = data.logs.filter(
    (x) => !selected || x.medicationId === selected.id,
  );
  const changes = data.changes.filter(
    (x) => !selected || x.medicationId === selected.id,
  );
  return (
    <>
      <Tabs
        items={["اليوم", "أدويتي", "السجل", "الأرشيف", "الحقن"]}
        value={view}
        set={(v) => {
          pick(undefined);
          go("الأدوية", v);
        }}
      />
      {view === "الحقن" ? (
        <Extra kind="حقنة" />
      ) : (
        <>
          {view === "اليوم" && <Today full />}
          {["اليوم", "أدويتي"].includes(view) && (
            <Add title="إضافة دواء" go={() => edit("الدواء")} />
          )}
          {["أدويتي", "الأرشيف"].includes(view) && (
            <section>
              <h3>{view}</h3>
              {!data.meds.some(
                (m) => (m.state === "archived") === (view === "الأرشيف"),
              ) && <Empty>لا توجد أدوية هنا</Empty>}
              {data.meds
                .filter(
                  (m) => (m.state === "archived") === (view === "الأرشيف"),
                )
                .map((m) => (
                  <Row
                    key={m.id}
                    icon={Pill}
                    title={m.name}
                    info={schedule(m.prescription)}
                    action={() => {
                      pick(m);
                      requestAnimationFrame(() =>
                        document
                          .getElementById("med-details")
                          ?.scrollIntoView({ block: "start" }),
                      );
                    }}
                  />
                ))}
            </section>
          )}
          {selected && (
            <section id="med-details">
              <h3>{selected.name}</h3>
              <p>{schedule(selected.prescription)}</p>
              {selected.state === "active" && (
                <button
                  className="link"
                  onClick={() =>
                    edit("الدواء", {
                      med: selected,
                      initial: selected.name,
                      details: "تعديل الوصفة",
                    })
                  }
                >
                  تغيير الوصفة
                </button>
              )}
            </section>
          )}
          {(selected || view === "السجل") && (
            <>
              <section>
                <h3>سجل الجرعات</h3>
                {!logs.length && <Empty>لا توجد جرعات مسجلة</Empty>}
                {logs.map((x) => (
                  <Row
                    icon={Clock3}
                    key={x.id}
                    title={
                      data.meds.find((m) => m.id === x.medicationId)?.name ??
                      "دواء"
                    }
                    info={
                      x.dosageSnapshot +
                      " · " +
                      stamp(x.scheduledAt) +
                      (x.takenAt ? " · التناول " + stamp(x.takenAt) : "")
                    }
                    end={status[x.status]}
                    action={() =>
                      edit("تناول", {
                        log: x,
                        slot: {
                          medicationId: x.medicationId,
                          scheduledAt: x.scheduledAt,
                        },
                        details:
                          x.dosageSnapshot + " · " + stamp(x.scheduledAt),
                        initial:
                          x.status === "taken" ? "تم التناول" : "فاتت الجرعة",
                      })
                    }
                  />
                ))}
              </section>
              <section>
                <h3>تغييرات الوصفة</h3>
                {!changes.length && <Empty>لا توجد تغييرات</Empty>}
                {changes.map((c) => (
                  <Row
                    key={c.id}
                    title={stamp(c.effectiveAt)}
                    info={
                      <>
                        {schedule(c.previous)}
                        <br />← {schedule(c.updated)}
                      </>
                    }
                  />
                ))}
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}
export function Timeline({ full = false }: { full?: boolean }) {
  const { data, stamp, go, edit } = useApp();
  const events: EventRow[] = [
    ...data.extra.filter((x) => x.kind !== "تذكير"),
    ...data.bp.map((x) => ({
      time: x.measuredAt,
      kind: "الضغط",
      title: "ضغط الدم",
      value: x.systolic + "/" + x.diastolic + " mmHg · " + pressureLabel(x),
      detail: pressureNotes(x),
    })),
    ...data.weights.map((x) => ({
      time: x.measuredAt,
      kind: "الوزن",
      title: "الوزن",
      value:
        x.weight + " " + x.unit + (validWeight(x) ? "" : " · راجع الإدخال"),
    })),
    ...data.logs.map((x) => ({
      time: x.takenAt ?? x.scheduledAt,
      kind: "الدواء",
      title: status[x.status],
      value: x.dosageSnapshot,
    })),
    ...data.fasts.map((x) => ({
      time: x.endAt ?? x.startAt,
      kind: "الصيام",
      title: "الصيام المتقطع",
      value: x.endAt ? "انتهت" : "بدأت",
    })),
  ].sort((a, b) => b.time.localeCompare(a.time));
  return (
    <section>
      {!full && (
        <div className="between">
          <h3>السجل الصحي</h3>
          <button className="link" onClick={() => go("السجل الصحي")}>
            عرض الكل
          </button>
        </div>
      )}
      {!events.length && <Empty>ستظهر أحداثك الصحية هنا</Empty>}
      {events.slice(0, full ? events.length : 3).map((e, i) => (
        <Row
          icon={signs[e.kind]}
          tone={tones[e.kind]}
          key={i}
          title={e.title}
          info={e.time.length === 10 ? <bdi>{e.time}</bdi> : stamp(e.time)}
          action={e.entry ? () => edit(e.kind, { entry: e.entry }) : undefined}
          end={
            <bdi
              dir={e.kind === "الضغط" ? "ltr" : undefined}
              className={
                e.entry && e.kind !== "التحاليل" && e.kind !== "النوم"
                  ? "localized"
                  : ""
              }
            >
              {e.value}
            </bdi>
          }
        />
      ))}
    </section>
  );
}
