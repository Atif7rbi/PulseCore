import { useState, useRef, useLayoutEffect } from "react";
import { LocalRecords } from "../db/database";
import { exportBackup, inspectBackup } from "../db/backup";
import { day } from "./data";
import { useApp } from "./model";
import { Toggle } from "./ui";
import { download } from "./download";

const names: Record<string, string> = {
  profile: "الملف الشخصي",
  settings: "الإعدادات",
  blood_pressure_records: "الضغط والنبض",
  weight_records: "الوزن",
  medications: "الأدوية",
  medication_logs: "الجرعات",
  medication_changes: "تغييرات الوصفات",
  fasting_sessions: "الصيام",
  meal_logs: "الوجبات والمشروبات",
  water_logs: "الماء",
  sleep_logs: "النوم",
  activity_logs: "النشاط",
  lab_results: "التحاليل",
  injection_logs: "الحقن",
};
export function Backup() {
  const { sheet, open, prefs, refresh, go, markBackupStarted } = useApp();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const restore = sheet === "استعادة نسخة";
  const [encrypt, setEncrypt] = useState(prefs.backup);
  const [file, setFile] = useState<File>();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [preview, setPreview] =
    useState<Awaited<ReturnType<typeof inspectBackup>>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (restore && !preview) {
        if (!file || file.size > 64 * 1024 * 1024)
          throw new Error("اختر ملفًا لا يتجاوز 64 ميغابايت");
        const result = await inspectBackup(await file.text(), password);
        setPreview(result);
        setPassword("");
        return;
      }
      const db = new LocalRecords();
      await db.open();
      try {
        if (preview) {
          await preview.restore(db);
          try {
            localStorage.removeItem("pulse.preferences");
          } catch {
            /* Browser storage may be disabled. */
          }
          await refresh();
          go("الرئيسية");
        } else {
          if (encrypt && password !== repeat)
            throw new Error("كلمتا المرور غير متطابقتين");
          const json = await exportBackup(db, encrypt ? password : undefined);
          if (!mounted.current) return;
          download(
            new Blob([json], { type: "application/json" }),
            "PulseCore-" + day() + (encrypt ? "-encrypted" : "") + ".json",
          );
          markBackupStarted();
          open("");
        }
      } finally {
        db.close();
      }
    } catch (e) {
      setError(
        e instanceof Error && /^[؀-ۿ]/.test(e.message)
          ? e.message
          : "تعذّر إكمال العملية. تحقق من الملف ومساحة التخزين.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {preview ? (
        <>
          <p className="notice">
            سيُستبدل كل ما على هذا الجهاز بمحتويات النسخة، بما فيها الإعدادات
            والصور. احفظ نسخة حالية قبل المتابعة.
          </p>
          <strong>
            PulseCore · {preview.encrypted ? "مشفّرة" : "غير مشفّرة"}
          </strong>
          <small>
            إصدار المخطط {preview.version} ·{" "}
            {preview.appVersion
              ? "التطبيق " + preview.appVersion
              : "نسخة قديمة"}{" "}
            · {day(preview.exportedAt)}
          </small>
          {!preview.appVersion && (
            <small>نسخة قديمة بلا بصمة تحقق. راجع الأعداد قبل الاستبدال.</small>
          )}
          {preview.version === 1 && (
            <p>تُستعاد المتاجر الثمانية القديمة وتُفرّغ المتاجر الستة الأحدث.</p>
          )}
          <div className="pair">
            {preview.counts.map((c) => (
              <small key={c.name}>
                {names[c.name]} · {c.count}
              </small>
            ))}
          </div>
        </>
      ) : restore ? (
        <>
          <label className="backup-picker soft">
            اختيار ملف النسخة
            <input
              className="sr-only"
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(e) => {
                setFile(e.target.files?.[0]);
                setError("");
              }}
            />
          </label>
          <small aria-live="polite">
            {file ? <bdi>{file.name}</bdi> : "لم يُختر ملف بعد"}
          </small>
          <label>
            كلمة المرور للنسخ المشفّرة
            <input
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <p>سيُفحص الملف أولًا وتُعرض محتوياته قبل تأكيد الاستبدال.</p>
        </>
      ) : (
        <>
          <p>تشمل النسخة جميع السجلات والصور والإعدادات والسجلات المحذوفة.</p>
          <small>
            يُسجّل وقت بدء التنزيل. إذا ظهرت معاينة على iPhone، اختر «مشاركة ← حفظ
            في الملفات» وتحقّق من حفظ النسخة.
          </small>
          <Toggle
            label="تشفير النسخة بكلمة مرور"
            on={encrypt}
            set={(value) => {
              setEncrypt(value);
              setPassword("");
              setRepeat("");
            }}
          />
          {encrypt ? (
            <>
              <p>احتفظ بكلمة المرور. يلزم إدخالها لاستعادة الملف.</p>
              <label>
                كلمة المرور
                <input
                  type="password"
                  autoComplete="off"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label>
                تأكيد كلمة المرور
                <input
                  type="password"
                  autoComplete="off"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                />
              </label>
            </>
          ) : (
            <p className="notice">ملف JSON غير مشفّر. احفظه في مكان آمن.</p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="primary"
        disabled={busy || (restore && !file)}
        onClick={submit}
      >
        {busy
          ? "جارٍ التحقق…"
          : preview
            ? "تأكيد استبدال البيانات"
            : restore
              ? "فحص النسخة"
              : "تنزيل الملف"}
      </button>
      <button disabled={busy} onClick={() => open("")}>
        إلغاء
      </button>
    </>
  );
}
