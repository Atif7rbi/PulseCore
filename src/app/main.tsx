import { createRoot } from "react-dom/client";
import {
  Settings2,
  Settings as Cog,
  ArrowRight,
  GlassWater,
  SlidersHorizontal,
  Plus,
} from "lucide-react";
import { Fragment, useEffect } from "react";
import {
  useApp,
  useModel,
  Context,
  defaults,
  icons,
  nav,
  signs,
  tones,
} from "./model";
import { daily } from "./history";
import { demo, zone } from "./data";
import { Health, Pressure, Pair, Goals } from "./health";
import { TimerCard, Lifestyle, Medications, Today, Timeline } from "./life";
import {
  Theme,
  Avatar,
  Profile,
  ResetProfile,
  Settings,
  Customize,
  Welcome,
} from "./preferences";
import { usePush } from "./push";
import { ReminderSettings, useReminders } from "./reminder-ui";
import { Reports } from "./reports";
import { UpdateNotice } from "./update-notice";
import { Form, actions } from "./forms";
import { Sheet, Glyph, Row } from "./ui";
import "../styles/main.css";
function Dashboard({ reminders }: { reminders: React.ReactNode }) {
  const { prefs, update, go, edit, data, open } = useApp();
  const totals = daily(data.extra);

  const cards = [
    <Pressure />,
    <Pair />,
    <div className="quick">
      <div className="between">
        <h3>تسجيل سريع</h3>
        <button
          className="round"
          aria-label="تخصيص البطاقات"
          onClick={() => go("تخصيص البطاقات")}
        >
          <SlidersHorizontal size={19} />
        </button>
      </div>
      <div className="actions">
        {actions.map((k) => (
          <button
            key={k}
            onClick={() =>
              k === "الدواء" &&
              !demo &&
              data.meds.some((m) => m.state === "active")
                ? go("الأدوية")
                : edit(k)
            }
          >
            <Glyph icon={signs[k]!} tone={tones[k]} />
            تسجيل {k}
          </button>
        ))}
      </div>
    </div>,
    <Today />,
    <TimerCard />,
    <Goals />,
    <section>
      <Row
        icon={GlassWater}
        tone="cyan"
        title="شرب الماء"
        info={
          totals.water
            ? totals.water + " مل اليوم"
            : "لا توجد كميات مسجلة اليوم"
        }
        end={
          <button
            aria-label="إضافة ماء"
            className="round"
            onClick={() => edit("الماء")}
          >
            <Plus />
          </button>
        }
      />
      <button className="link" onClick={() => go("نمط الحياة", "شرب الماء")}>
        سجل الماء
      </button>
    </section>,
    <Timeline />,
    prefs.remind && reminders,
    <section>
      <h3>ملخص نمط الحياة</h3>
      <Row
        title="الوجبات"
        icon={signs.وجبة}
        tone="orange"
        end={totals.meals}
        action={() => go("نمط الحياة", "الوجبات")}
      />
      <Row
        title="النشاط والمشي"
        icon={signs.النشاط}
        end={
          <bdi className="localized">
            {totals.minutes} دقيقة
            {totals.steps ? " · " + totals.steps + " خطوة" : ""}
          </bdi>
        }
        action={() => go("نمط الحياة", "النشاط والمشي")}
      />
      <Row
        title="النوم"
        icon={signs.النوم}
        end={<bdi>{totals.sleepSeconds ? totals.sleep : "—"}</bdi>}
        action={() => go("نمط الحياة", "النوم")}
      />
      <Row
        title="الحقن"
        icon={signs.حقنة}
        action={() => go("الأدوية", "الحقن")}
      />
    </section>,
  ];
  return (
    <>
      {!prefs.started && !demo && (
        <div className="intro">
          <button onClick={() => open("مرحبًا بك")}>إعداد PulseCore</button>
          <button onClick={() => update({ started: true })}>تخطي الآن</button>
        </div>
      )}
      {prefs.hide ? (
        <>
          <button className="soft" onClick={() => update({ hide: false })}>
            إظهار القياسات
          </button>
          {prefs.remind && !prefs.hidden.includes("التذكيرات") && reminders}
        </>
      ) : (
        <div className="dashboard">
          {prefs.order
            .filter((x) => !prefs.hidden.includes(x))
            .map((x) => (
              <Fragment key={x}>{cards[defaults.indexOf(x)]}</Fragment>
            ))}
        </div>
      )}
      <button className="link" onClick={() => go("تخصيص البطاقات")}>
        <Settings2 />
        تخصيص الصفحة الرئيسية
      </button>
    </>
  );
}
function Shell() {
  const { go, page, state, open, sheet, p, form, data, failed } = useApp();
  const { saved } = useApp();
  const reminders = useReminders();
  const push = usePush();
  const home = page === nav[0];
  const date = new Date().toLocaleDateString("ar-EG-u-nu-latn", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: zone,
  });
  const content: Record<string, React.ReactNode> = {
    الرئيسية: <Dashboard reminders={reminders.dashboard} />,
    "إدارة التذكيرات": <ReminderSettings push={push} />,
    الصحة: <Health />,
    "نمط الحياة": <Lifestyle />,
    الأدوية: <Medications />,
    التقارير: <Reports />,
    الإعدادات: <Settings />,
    "الملف الشخصي": <Profile />,
    "تخصيص البطاقات": <Customize />,
    "السجل الصحي": <Timeline full />,
  };
  return (
    <>
      <main>
        <header className="top">
          <h1 aria-label="PulseCore" dir="ltr">
            <img src="/icons/mark.svg" width="34" alt="" />
            Pulse<span>Core</span>
          </h1>
          <div className="tools">
            <button
              className="round"
              aria-label="الإعدادات"
              onClick={() => go("الإعدادات")}
            >
              <Cog />
            </button>
            <button
              className="round"
              aria-label="الملف الشخصي"
              onClick={() => go("الملف الشخصي")}
            >
              <Avatar />
            </button>
          </div>
        </header>
        <UpdateNotice />
        <div className="between pageTitle">
          {home ? (
            <div>
              <h2>{p?.name ? "أهلًا، " + p.name : "ملخص اليوم"}</h2>
              <small>{date}</small>
            </div>
          ) : (
            <h2>
              {!nav.includes(page) && (
                <button
                  className="round"
                  aria-label="رجوع"
                  onClick={() =>
                    go(
                      ["تخصيص البطاقات", "إدارة التذكيرات"].includes(page)
                        ? "الإعدادات"
                        : "الرئيسية",
                    )
                  }
                >
                  <ArrowRight />
                </button>
              )}
              {page}
            </h2>
          )}
          {demo && (
            <button className="badge" onClick={() => open("المظهر")}>
              بيانات تجريبية
            </button>
          )}
        </div>
        <p
          role="status"
          data-persistence-supported={
            typeof navigator.storage?.persist === "function"
          }
          className={state.includes("جاهز") || demo ? "sr-only" : "notice"}
        >
          {state}
        </p>
        {saved > 0 && !failed && !sheet && (
          <span aria-live="polite" className="sr-only">
            تم حفظ التفضيلات على هذا الجهاز
          </span>
        )}
        {failed && <p role="alert">تعذّر حفظ التفضيلات</p>}
        {(push.pending || (push.key && push.sync === "failed")) && (
          <button className="notice" onClick={() => go("إدارة التذكيرات")}>
            {push.pending
              ? "إلغاء إشعارات الآيفون بانتظار المزامنة"
              : "تعذّر تحديث إشعارات الآيفون · راجع التذكيرات"}
          </button>
        )}
        {!state.startsWith("جار") && (
          <div className={home ? "stack" : "stack narrow"} key={page}>
            {content[page]}
          </div>
        )}
      </main>
      {reminders.banner}
      <nav aria-label="التنقل الرئيسي">
        {nav.map((x, i) => {
          const I = icons[i]!;
          return (
            <button
              key={x}
              aria-current={page === x ? "page" : undefined}
              onClick={() => go(x)}
            >
              <I />
              {x}
            </button>
          );
        })}
      </nav>
      {sheet && (
        <Sheet key={sheet} title={sheet} close={() => open("")}>
          {sheet === "حذف الملف الشخصي وجميع البيانات المحلية" ? (
            <ResetProfile />
          ) : sheet === "المظهر" ? (
            <Theme />
          ) : [
              "مرحبًا بك",
              "استعادة الترتيب",
              "نسخة احتياطية",
              "استعادة نسخة",
            ].includes(sheet) ? (
            <Welcome />
          ) : (
            form && <Form info={form} data={data} finish={() => open("")} />
          )}
        </Sheet>
      )}
    </>
  );
}
function App() {
  useEffect(() => {
    if (demo) return;
    async function requestPersistence() {
      try {
        const storage = navigator.storage;
        if (storage?.persist && !(await storage.persisted?.()))
          await storage.persist();
      } catch {
        // A denied or unavailable request must not prevent local use.
      }
    }
    void requestPersistence();
  }, []);
  return (
    <Context.Provider value={useModel()}>
      <Shell />
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
