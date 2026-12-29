import { useState, useEffect } from "react";
import { version } from "../../package.json";
import {
  ArrowUp,
  ArrowDown,
  UserRound,
  SlidersHorizontal,
  Palette,
  ShieldCheck,
} from "lucide-react";
import { Row, Tabs, Toggle, Glyph } from "./ui";
import { Backup } from "./backup";
import { demo } from "./data";
import { useApp, defaults, resetLocalData } from "./model";
import { Goals } from "./health";
import { day, number } from "./data";
export function Avatar() {
  const { p } = useApp();
  const [src, set] = useState("");
  useEffect(() => {
    if (!p?.photo) {
      set("");
      return;
    }
    const url = URL.createObjectURL(p.photo);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [p]);
  return src && p?.photo ? (
    <img className="avatar" src={src} alt="" />
  ) : (
    <span className="avatar">{p?.name?.[0] ?? <UserRound />}</span>
  );
}
export function Profile() {
  const { p, edit, prefs, open } = useApp();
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
      {!demo && (
        <button
          className="danger"
          onClick={() => open("حذف الملف الشخصي وجميع البيانات المحلية")}
        >
          حذف الملف الشخصي وجميع البيانات المحلية
        </button>
      )}
    </>
  );
}
export function ResetProfile() {
  const { open } = useApp();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <p className="notice">
        سيُحذف الملف الشخصي والصورة وجميع السجلات والأدوية والجلسات والتذكيرات
        والإعدادات من هذا الجهاز. ستُلغى إشعارات الجهاز. إذا تعذّر الاتصال، يبقى
        طلب الإلغاء بانتظار المزامنة. سيعود التطبيق إلى الإعداد الأولي في جميع
        النوافذ المفتوحة. لا يمكن التراجع عن الحذف.
      </p>
      <button
        className="soft"
        disabled={busy}
        onClick={() => open("نسخة احتياطية")}
      >
        تصدير نسخة JSON قبل الحذف
      </button>
      {failed && <p role="alert">تعذّر حذف البيانات. حاول مرة أخرى.</p>}
      <button
        className="danger"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await resetLocalData();
          } catch {
            setFailed(true);
            setBusy(false);
          }
        }}
      >
        تأكيد حذف جميع البيانات
      </button>
      <button disabled={busy} onClick={() => open("")}>
        إلغاء
      </button>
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
        <Row title="إدارة التذكيرات" action={() => go("إدارة التذكيرات")} />
        <Toggle
          label="تفضيل نسخة احتياطية مشفّرة"
          on={p.backup}
          set={(backup) => update({ backup })}
        />
        <small>يمكنك حماية النسخة بكلمة مرور. التقارير الصحية غير مشفّرة.</small>
        {!demo && (
          <p className="notice">
            مسح بيانات الموقع في Safari قد يحذف سجلاتك وإعداداتك من هذا الجهاز.
            احفظ نسخة احتياطية في الملفات قبل المسح.
          </p>
        )}
        {!demo && (
          <button className="soft" onClick={() => open("نسخة احتياطية")}>
            تصدير نسخة JSON
          </button>
        )}
        {!demo && (
          <button className="soft" onClick={() => open("استعادة نسخة")}>
            استعادة نسخة
          </button>
        )}
      </section>
      <small>PulseCore · V{version}</small>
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
              label={x === "بين الوجبات" ? "الصيام المتقطع" : x}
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
  if (sheet === "نسخة احتياطية" || sheet === "استعادة نسخة") return <Backup />;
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
