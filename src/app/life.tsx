import { useState, useEffect } from "react";
import { BookOpen, Timer, Pill, Clock3, CheckCircle2 } from "lucide-react";
import { useApp, signs, tones } from "./model";
import { day, elapsed, wall } from "./data";
import { Row, Add, Empty, Tabs, Glyph } from "./ui";
import { Extra } from "./health";
import type { Medication, Prescription } from "../db/models";
export function TimerCard({ full = false }: { full?: boolean }) {
  const { data, stamp, go, edit } = useApp();
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const active = data.fasts.find((x) => !x.endAt);
  return (
    <section className="center">
      <h3>
        <Glyph icon={Timer} />
        بين الوجبات
      </h3>
      <div className={full ? "dial" : "value"} dir="ltr">
        {active
          ? elapsed(
              Math.max(
                0,
                Math.floor((now - Date.parse(active.startAt)) / 1000),
              ),
            )
          : "00:00:00"}
      </div>
      <small>
        {active ? "البداية · " + stamp(active.startAt) : "لا توجد جلسة نشطة"}
      </small>
      <div className="pair">
        <button
          className="primary"
          onClick={() =>
            edit("الصيام", {
              session: active,
              initial: active?.startAt,
              details: active ? "إنهاء الجلسة" : "بدء جلسة",
            })
          }
        >
          {active ? "إنهاء الجلسة" : "بدء جلسة"}
        </button>
        <button className="soft" onClick={() => go("نمط الحياة", "تثقيف")}>
          <BookOpen />
          تعرّف أكثر
        </button>
      </div>
      {full && active && (
        <button
          className="link"
          onClick={() =>
            edit("الصيام", { session: active, initial: active?.startAt })
          }
        >
          تعديل أوقات الجلسة
        </button>
      )}
    </section>
  );
}
const topics = [
  "الهضم",
  "تنظيم الجلوكوز",
  "الإنسولين",
  "وظائف الكبد",
  "الجليكوجين",
  "مصادر الطاقة",
  "الأحماض الدهنية",
  "الكيتونات",
  "الترطيب والتغذية",
];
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
  const [topic, set] = useState(0);
  return (
    <>
      <Tabs items={items} value={view} set={(v) => go("نمط الحياة", v)} />
      {view === "تثقيف" ? (
        <>
          <section>
            <small>دليل بين الوجبات · {topic + 1} / 9</small>
            <h2>{topics[topic]}</h2>
            <p>
              مساحة لشرح هذا الموضوع بعد المراجعة الطبية. يمكنك استكشاف جميع
              المواضيع في أي وقت.
            </p>
            <div className="between">
              <button disabled={!topic} onClick={() => set(topic - 1)}>
                السابق
              </button>
              <button disabled={topic === 8} onClick={() => set(topic + 1)}>
                التالي
              </button>
            </div>
          </section>
          <section>
            {topics.map((x, i) => (
              <Row
                key={x}
                icon={BookOpen}
                title={x}
                end={i === topic ? "●" : ""}
                action={() => {
                  set(i);
                  window.scrollTo(0, 0);
                }}
              />
            ))}
          </section>
        </>
      ) : view === items[0] ? (
        <>
          <TimerCard full />
          <section>
            <h3>سجل الجلسات</h3>
            {!data.fasts.length && <Empty>لم تبدأ أي جلسة بعد</Empty>}
            {data.fasts.map((f) => (
              <Row
                key={f.id}
                action={() =>
                  edit("الصيام", { session: f, initial: f.startAt })
                }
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
  const { data, edit, go, time } = useApp();
  const week = new Date(day()).getUTCDay() || 7;
  const slots = data.meds
    .filter((m) => m.state === "active")
    .flatMap((m) => {
      const changes = data.changes
        .filter((c) => c.medicationId === m.id)
        .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt));
      const times = new Set(
        [m.prescription, ...changes.map((c) => c.previous)].flatMap(
          (p) => p.schedule.times,
        ),
      );
      return Array.from(times).flatMap((t) => {
        const iso = new Date(day() + "T" + t + ":00+03:00").toISOString();
        if (m.startsAt && iso < m.startsAt) return [];
        const p =
          changes.find((c) => c.effectiveAt > iso)?.previous ?? m.prescription;
        const s = p.schedule;
        if (
          !s.times.includes(t) ||
          (s.frequency === "weekly" && !s.days.includes(week))
        )
          return [];
        const log = data.logs.find(
          (x) =>
            x.medicationId === m.id &&
            day(x.scheduledAt) === day() &&
            wall(x.scheduledAt) === t,
        );
        return [{ m, t, iso, log, dose: log?.dosageSnapshot ?? p.dosage }];
      });
    })
    .sort((a, b) => a.t.localeCompare(b.t));
  return (
    <section>
      <div className="between">
        <h3>أدوية اليوم</h3>
        {!full && (
          <button className="link" onClick={() => go("الأدوية")}>
            الجدول
          </button>
        )}
      </div>
      {!slots.length && <Empty>لا توجد جرعات مجدولة اليوم</Empty>}
      {slots.map(({ m, t, iso, log, dose }) => (
        <div key={m.id + t}>
          <Row
            icon={log?.status === "taken" ? CheckCircle2 : Pill}
            tone={log ? "mint" : "blue"}
            title={m.name}
            info={dose + " · " + time(t)}
            end={<small>{log ? status[log.status] : "لم تُسجّل بعد"}</small>}
          />
          {!log && (
            <div className="pair">
              {["تم التناول", "فاتت الجرعة"].map((x) => (
                <button
                  className="soft"
                  key={x}
                  onClick={() =>
                    edit("تناول", {
                      slot: { medicationId: m.id, scheduledAt: iso },
                      initial: x,
                      details: m.name + " · " + time(t) + " · " + dose,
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
  const { data, stamp, go } = useApp();
  const events = [
    ...data.extra.filter((x) => x.kind !== "تذكير"),
    ...data.bp.map((x) => ({
      time: x.measuredAt,
      kind: "الضغط",
      title: "ضغط الدم",
      value: x.systolic + "/" + x.diastolic + " mmHg",
    })),
    ...data.weights.map((x) => ({
      time: x.measuredAt,
      kind: "الوزن",
      title: "الوزن",
      value: x.weight + " " + x.unit,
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
      title: "بين الوجبات",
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
          info={stamp(e.time)}
          end={<bdi>{e.value}</bdi>}
        />
      ))}
    </section>
  );
}
