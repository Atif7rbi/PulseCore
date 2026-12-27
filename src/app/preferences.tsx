import { useState, useEffect } from "react";
import {
  ArrowUp,
  ArrowDown,
  UserRound,
  SlidersHorizontal,
  Palette,
  ShieldCheck,
  FileText,
  Copy,
  Share2,
  FileDown,
  Check,
} from "lucide-react";
import { Row, Tabs, Toggle, Glyph } from "./ui";
import { backup } from "./save";
import { demo } from "./data";
import { useApp, defaults } from "./model";
import { Goals } from "./health";
import { day, number } from "./data";
export function Avatar() {
  const { p } = useApp();
  const [src, set] = useState("");
  useEffect(() => {
    if (p?.photo) {
      const url = URL.createObjectURL(p.photo);
      set(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [p]);
  return src ? (
    <img className="avatar" src={src} alt="" />
  ) : (
    <span className="avatar">{p?.name?.[0] ?? <UserRound />}</span>
  );
}
export function Profile() {
  const { p, edit, prefs } = useApp();
  const birth = p?.birthDate;
  const age = birth
    ? +day().slice(0, 4) -
      Number(birth.slice(0, 4)) -
      Number(day().slice(5) < birth.slice(5))
    : undefined;
  return (
    <>
      <section>
        <div className="between">
          <h3>
            <Avatar />
            {p?.name ?? "البيانات الشخصية"}
          </h3>
          <button className="link" onClick={() => edit("الملف")}>
            تعديل الملف
          </button>
        </div>
        <Row title="تاريخ الميلاد" end={birth ?? "—"} />
        <Row title="العمر" end={age !== undefined ? age + " سنة" : "—"} />
        <Row
          title="الجنس"
          end={p?.sex ? (p.sex === "male" ? "ذكر" : "أنثى") : "—"}
        />
        <Row
          title="الطول"
          end={
            <bdi>
              {p?.height
                ? number(
                    p.height.value *
                      (p.height.unit === prefs.length
                        ? 1
                        : prefs.length === "cm"
                          ? 2.54
                          : 1 / 2.54),
                  ) +
                  " " +
                  prefs.length
                : "—"}
            </bdi>
          }
        />
        <Row title="فصيلة الدم" end={<bdi>{p?.bloodType ?? "—"}</bdi>} />
      </section>
      <Goals full />
    </>
  );
}
export function Theme() {
  const { prefs, update } = useApp();
  return (
    <>
      <h3>
        <Glyph icon={Palette} />
        المظهر
      </h3>
      <Tabs
        items={["نهاري", "ليلي", "تلقائي"]}
        value={prefs.theme}
        set={(theme) => update({ theme })}
      />
    </>
  );
}
export function Settings() {
  const { prefs: p, update, go, open } = useApp();
  return (
    <>
      <section>
        <Theme />
        <Row
          title="تخصيص الصفحة الرئيسية"
          icon={SlidersHorizontal}
          action={() => go("تخصيص البطاقات")}
        />
        <Row
          title="الإعداد الأولي"
          icon={UserRound}
          action={() => open("مرحبًا بك")}
        />
      </section>
      <section>
        <h3>الوقت والوحدات</h3>
        <small>توقيت الرياض</small>
        <Tabs
          items={["12 ساعة", "24 ساعة"]}
          value={p.hour}
          set={(hour) => update({ hour })}
        />
        <div className="pair">
          <label>
            الوزن
            <Tabs
              items={["kg", "lb"]}
              value={p.unit}
              set={(unit) => update({ unit })}
            />
          </label>
          <label>
            الطول
            <Tabs
              items={["cm", "in"]}
              value={p.length}
              set={(length) => update({ length })}
            />
          </label>
        </div>
      </section>
      <section>
        <h3>
          <Glyph icon={ShieldCheck} />
          الخصوصية والتذكيرات
        </h3>
        <Toggle
          label="إخفاء القياسات في الرئيسية"
          on={p.hide}
          set={(hide) => update({ hide })}
        />
        <Toggle
          label="عرض التذكيرات الداخلية"
          on={p.remind}
          set={(remind) => update({ remind })}
        />
        <Toggle
          label="تفضيل نسخة احتياطية مشفّرة"
          on={p.backup}
          set={(backup) => update({ backup })}
        />
        <small>التشفير مؤجل. النسخة الأساسية بصيغة JSON غير مشفّرة.</small>
        {!demo && (
          <button className="soft" onClick={() => open("نسخة احتياطية")}>
            تصدير نسخة JSON
          </button>
        )}
      </section>
      <small>PulseCore · V1.0</small>
    </>
  );
}
export function Customize() {
  const {
    prefs: { order, hidden },
    update,
    open,
  } = useApp();
  function move(i: number, step: number) {
    const next = [...order];
    next.splice(i + step, 0, ...next.splice(i, 1));
    update({ order: next });
  }
  return (
    <>
      <section>
        {order.map((x, i) => (
          <div key={x} className="sort">
            <Toggle
              label={x}
              on={!hidden.includes(x)}
              set={(v) =>
                update({
                  hidden: v ? hidden.filter((a) => a !== x) : [...hidden, x],
                })
              }
            />
            <button
              aria-label={"رفع " + x}
              disabled={!i}
              onClick={() => move(i, -1)}
            >
              <ArrowUp />
            </button>
            <button
              aria-label={"خفض " + x}
              disabled={i === order.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown />
            </button>
          </div>
        ))}
      </section>
      <button className="soft" onClick={() => open("استعادة الترتيب")}>
        استعادة الترتيب الافتراضي
      </button>
    </>
  );
}
export function Welcome() {
  const { open, update, edit, sheet } = useApp();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  if (sheet === "نسخة احتياطية")
    return (
      <>
        <p>
          يشمل الملف البيانات الشخصية والصور والسجلات المحذوفة والإعدادات. احفظه
          في مكان آمن على جهازك.
        </p>
        <p className="notice">ملف JSON غير مشفّر</p>
        {error && <p role="alert">تعذّر تجهيز النسخة</p>}
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await backup();
              open("");
            } catch {
              setError(true);
              setBusy(false);
            }
          }}
        >
          تنزيل الملف
        </button>
        <button onClick={() => open("")}>إلغاء</button>
      </>
    );
  if (sheet === "استعادة الترتيب")
    return (
      <>
        <p>إظهار كل البطاقات بترتيبها الأصلي؟</p>
        <button
          className="primary"
          onClick={() => {
            update({ order: defaults, hidden: [] });
            open("");
          }}
        >
          تأكيد الاستعادة
        </button>
        <button onClick={() => open("")}>إلغاء</button>
      </>
    );
  return (
    <>
      <img
        className="welcome"
        width="74"
        src="/icons/pulse-192.png"
        alt="PulseCore"
      />
      <h2>صحتك في مكان واحد</h2>
      <p>
        تبقى بياناتك على هذا الجهاز. اختر مظهر التطبيق الآن، ويمكنك إكمال ملفك
        لاحقًا.
      </p>
      <Theme />
      <button
        className="primary"
        onClick={() => {
          edit("الملف");
        }}
      >
        إعداد الملف الشخصي
      </button>
      <button
        onClick={async () => {
          await update({ started: true });
          open("");
        }}
      >
        تخطي الآن
      </button>
    </>
  );
}
const types = [
  "التقرير الصحي الشامل",
  "تقرير ضغط الدم",
  "تقرير الوزن",
  "تقرير الأدوية",
  "تقرير الصيام والتغذية",
  "تقرير التحاليل",
];
const sections = [
  "ضغط الدم",
  "الوزن",
  "الأدوية",
  "الصيام والتغذية",
  "التحاليل",
];
export function Reports() {
  const { p } = useApp();
  const [type, set] = useState(types[0]!),
    [period, filter] = useState("آخر 7 أيام"),
    [show, preview] = useState(false),
    [anon, hide] = useState(true),
    [compare, toggle] = useState(false),
    [list, select] = useState(sections),
    [start, from] = useState(day()),
    [end, to] = useState(day());
  const custom = period === "فترة مخصصة";
  return (
    <>
      <section>
        <h3>
          <Glyph icon={FileText} />
          نوع التقرير
        </h3>
        <select
          aria-label="نوع التقرير"
          value={type}
          onChange={(e) => {
            set(e.target.value);
            const i = types.indexOf(e.target.value);
            select(i ? [sections[i - 1]!] : sections);
            preview(false);
          }}
        >
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <h3>الفترة</h3>
        <Tabs
          items={[
            "اليوم",
            "آخر 7 أيام",
            "آخر 30 يومًا",
            "فترة مخصصة",
            "جميع السجلات",
          ]}
          value={period}
          set={filter}
        />
        {custom && (
          <>
            <div className="pair">
              <label>
                من
                <input
                  type="date"
                  value={start}
                  onChange={(e) => from(e.target.value)}
                />
              </label>
              <label>
                إلى
                <input
                  type="date"
                  value={end}
                  onChange={(e) => to(e.target.value)}
                />
              </label>
            </div>
            {start > end && <p role="alert">تحقق من ترتيب التاريخين</p>}
          </>
        )}
      </section>
      <section>
        <h3>الأقسام</h3>
        <div className="choices">
          {sections.map((x) => (
            <button
              key={x}
              aria-pressed={list.includes(x)}
              onClick={() =>
                select(
                  list.includes(x) ? list.filter((a) => a !== x) : [...list, x],
                )
              }
            >
              {list.includes(x) && <Check size={16} />}
              {x}
            </button>
          ))}
        </div>
        <Toggle label="مقارنة بالفترة السابقة" on={compare} set={toggle} />
        <Toggle label="إزالة بيانات الهوية" on={anon} set={hide} />
      </section>
      <button
        className="primary"
        disabled={!list.length || (custom && (!start || !end || start > end))}
        onClick={() => preview(!show)}
      >
        {show ? "إخفاء المعاينة" : "معاينة التقرير"}
      </button>
      {show && (
        <section>
          <small>معاينة الهيكل</small>
          <h3>{type}</h3>
          {!anon && p?.name}
          <p>
            {custom ? start + " – " + end : period}
            {compare ? " · مع المقارنة" : ""}
          </p>
          {list.map((t) => (
            <Row key={t} title={t} end="—" />
          ))}
        </section>
      )}
      <section>
        <h3>التصدير والمشاركة</h3>
        <small>غير متاحين في نسخة المعاينة</small>
        <div className="pair">
          <button disabled>
            <FileDown />
            PDF
          </button>
          <button disabled>
            <FileText />
            Markdown
          </button>
          <button disabled>
            <Copy />
            نسخ الملخص
          </button>
          <button disabled>
            <Share2 />
            مشاركة
          </button>
        </div>
      </section>
    </>
  );
}
