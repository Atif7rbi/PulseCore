import { type Entry } from "./history";
import {
  mealTypes,
  labCategories,
  injectionSites,
  pressureErrors,
  pressureLimits,
  weightError,
} from "../db/models";
import { useState, useEffect, type ReactNode } from "react";
import { day, wall, elapsed, kilos, type Data } from "./data";
import { Tabs, Toggle } from "./ui";
import { demo } from "./data";
import { useApp } from "./model";
import { save, remove, weekdays } from "./save";
import { canMarkMissed } from "../db/occurrences";
import { StorageError } from "../db/database";
import { oxygenLabel, pressureLabel } from "./measurements";
import type {
  BloodPressure,
  Weight,
  Medication,
  MedicationLog,
  FastingSession,
} from "../db/models";
const pressureFields = {
  الانقباضي: "systolic",
  الانبساطي: "diastolic",
  النبض: "pulse",
  الأكسجين: "oxygenPercent",
} as const;
export const actions = [
  "الضغط",
  "الوزن",
  "الدواء",
  "وجبة",
  "الماء",
  "التحاليل",
];
export type FormInfo = {
  kind: string;
  entry?: Entry;
  session?: FastingSession;
  med?: Medication;
  slot?: { medicationId: string; scheduledAt: string };
  log?: MedicationLog;
  record?: BloodPressure | Weight;
  compareWith?: BloodPressure;
  details?: string;
  initial?: string;
};
export function Form({
  info,
  data,
  finish,
}: {
  info: FormInfo;
  data: Data;
  finish: () => void;
}) {
  const { kind: k, record: r } = info;
  const p = data.profile;
  const { refresh, prefs, update, go, base, convert } = useApp();
  const [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false);
  const preview = demo;
  const entry = info.entry;
  const meal = entry?.kind === "وجبة" ? entry.row : undefined;
  const water = entry?.kind === "الماء" ? entry.row : undefined;
  const sleep = entry?.kind === "النوم" ? entry.row : undefined;
  const activity = entry?.kind === "النشاط" ? entry.row : undefined;
  const lab = entry?.kind === "التحاليل" ? entry.row : undefined;
  const injection = entry?.kind === "حقنة" ? entry.row : undefined;
  const recordedAt =
    meal?.eatenAt ??
    water?.drankAt ??
    activity?.recordedAt ??
    injection?.injectedAt;
  const schedule = info.med?.prescription.schedule;
  const deleting = info.med ? "أرشفة الدواء" : "حذف السجل";
  const canRemove = !!(
    r ||
    entry ||
    info.log ||
    info.session ||
    info.med ||
    (k === "الملف" && p)
  );
  async function commit(fd: FormData) {
    if (busy) return;
    setBusy(true);
    try {
      if (confirm) await remove(info, p?.id);
      else await save(info, fd, p);
      if (k === "الملف" && !prefs.started) await update({ started: true });
      await refresh();
      if (info.med && confirm) go("الأدوية", "الأرشيف");
      else finish();
    } catch (e) {
      const message = e instanceof StorageError ? e.message : "";
      error(
        message.includes("Duplicate")
          ? "هذا الموعد مسجّل أو توجد جلسة نشطة"
          : message.includes("chronological") ||
              message.includes("before prescription")
            ? "راجع تاريخ سريان الوصفة"
            : message && /^[؀-ۿ]/.test(message)
              ? message
              : "تعذّر الحفظ. تحقّق من القيم والمساحة المتاحة.",
      );
      setBusy(false);
    }
  }
  const bp = r && "systolic" in r ? r : undefined,
    w = r && "weight" in r ? r : undefined;
  const savedArm =
    bp?.arm === "left" ? "اليسرى" : bp?.arm === "right" ? "اليمنى" : "";
  const fixedArm = info.compareWith
    ? info.compareWith.arm === "left"
      ? "اليمنى"
      : "اليسرى"
    : bp?.comparisonId
      ? savedArm
      : undefined;
  const [arm, setArm] = useState(fixedArm ?? savedArm);
  const suggestion =
    !bp && k === "الضغط"
      ? data.bp
          .filter((row) => row.arm)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.arm
      : undefined;
  const [reading, setReading] = useState({
    systolic: bp?.systolic ?? NaN,
    diastolic: bp?.diastolic ?? NaN,
    oxygenPercent: bp?.oxygenPercent,
  });
  const [issues, setIssues] = useState<ReturnType<typeof pressureErrors>>({});
  const [now, setNow] = useState(Date.now);
  const canMiss = !info.slot || canMarkMissed(info.slot.scheduledAt, now);
  useEffect(() => {
    if (!info.slot || canMiss) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [info.slot, canMiss]);
  const [dose, setDose] = useState(
    canMiss ? (info.initial ?? "تم التناول") : "تم التناول",
  );
  const [freq, setFreq] = useState(
      schedule?.frequency === "weekly" ? "أسبوعي" : "يومي",
    ),
    [times, setTimes] = useState(schedule?.times.length ?? 1),
    [unknown, setUnknown] = useState(injection?.confirmed === false),
    [err, error] = useState(""),
    [review, show] = useState<[string, string][]>(),
    [birth, setBirth] = useState(p?.birthDate ?? "");
  const [unitless, setUnitless] = useState(!!lab && !lab.unit);
  const [beverage, setBeverage] = useState(meal?.type === "مشروب");
  const [photo, setPhoto] = useState("");
  const [clearPhoto, setClearPhoto] = useState(false);
  const field = (
    label: string,
    type = "text",
    value?: string | number,
    optional = false,
    unit = "",
    max?: number,
  ) => {
    const key = pressureFields[label as keyof typeof pressureFields];
    const issue =
      key &&
      (issues[key] ??
        (key === "oxygenPercent"
          ? pressureErrors(reading).oxygenPercent
          : undefined));
    return (
      <label>
        {label}
        {unit ? " · " + unit : ""}
        {optional ? " (اختياري)" : ""}
        <input
          name={label}
          list={label === "اسم التحليل" ? "lab-options" : undefined}
          readOnly={label === "اسم الدواء" && !!info.med}
          type={type}
          dir={type === "text" ? "auto" : "ltr"}
          defaultValue={value}
          required={!optional}
          aria-invalid={issue ? true : undefined}
          aria-describedby={issue ? "error-" + key : undefined}
          onInput={(e) => {
            e.currentTarget.setCustomValidity("");
            if (key && key !== "pulse") {
              const value = e.currentTarget.valueAsNumber;
              setReading((prev) => ({
                ...prev,
                [key]:
                  Number.isNaN(value) && key === "oxygenPercent"
                    ? undefined
                    : value,
              }));
            }
            if (key)
              setIssues((prev) => ({
                ...prev,
                [key]: undefined,
                systolic: key === "pulse" ? prev.systolic : undefined,
              }));
          }}
          pattern={type === "text" ? ".*\\S.*" : undefined}
          inputMode={
            type === "number"
              ? ["الانقباضي", "الانبساطي", "النبض"].includes(label)
                ? "numeric"
                : "decimal"
              : undefined
          }
          min={
            key
              ? pressureLimits[key][0]
              : type === "number"
                ? [
                    "السعرات",
                    "البروتين",
                    "الكربوهيدرات",
                    "الدهون",
                    "الخطوات",
                  ].includes(label)
                  ? 0
                  : 0.01
                : undefined
          }
          step={
            type === "number" ? (label === "الخطوات" ? 1 : "any") : undefined
          }
          max={key ? pressureLimits[key][1] : max}
        />
        {issue && (
          <small id={"error-" + key} className="field-error" role="alert">
            {issue}
          </small>
        )}
      </label>
    );
  };
  const num = (
    label: string,
    value?: number,
    unit = "",
    opt = false,
    max?: number,
  ) => field(label, "number", value, opt, unit, max);
  const select = (
    label: string,
    options: readonly string[],
    value?: string,
    optional = false,
  ) => (
    <label>
      {label}
      <select name={label} required={!optional} defaultValue={value ?? ""}>
        <option value="">اختر</option>
        {options.map((x) => (
          <option key={x} value={x}>
            {(
              {
                kg: "كيلوغرام",
                lb: "رطل",
                cm: "سم",
                in: "بوصة",
                km: "كيلومتر",
                mi: "ميل",
              } as Record<string, string>
            )[x] ?? x}
          </option>
        ))}
      </select>
    </label>
  );
  const when = (label: string, time?: string) => (
    <div className="date-time">
      {field("تاريخ " + label, "date", day(time))}
      {field("وقت " + label, "time", wall(time))}
    </div>
  );
  const notes = (
    <label>
      ملاحظات (اختياري)
      <textarea
        name="ملاحظات"
        defaultValue={
          bp?.notes ??
          meal?.notes ??
          sleep?.notes ??
          activity?.notes ??
          lab?.notes ??
          injection?.notes
        }
      />
    </label>
  );
  const age = birth
    ? +day().slice(0, 4) -
      Number(birth.slice(0, 4)) -
      Number(day().slice(5) < birth.slice(5))
    : undefined;
  const sections: Record<string, ReactNode> = {
    الضغط: (
      <>
        <div className="pair">
          {num("الانقباضي", bp?.systolic, "mmHg")}
          {num("الانبساطي", bp?.diastolic, "mmHg")}
        </div>
        {pressureLabel(reading) === "مرتفع جدًا" && (
          <p role="alert" className="measurement-alert">
            مرتفع جدًا · تحقّق من القراءة. إذا صاحبها ألم في الصدر أو ضيق تنفّس،
            اطلب الطوارئ فورًا.
          </p>
        )}
        <div className="pair">
          {num("النبض", bp?.pulse, "bpm")}
          {num("الأكسجين", bp?.oxygenPercent, "%", true)}
        </div>
        {oxygenLabel(reading.oxygenPercent) === "الأكسجين منخفض" && (
          <p role="alert" className="measurement-alert">
            الأكسجين منخفض · تحقّق من القراءة. إذا كنت تعاني صعوبة في التنفّس،
            اطلب الطوارئ فورًا.
          </p>
        )}
        {info.compareWith && (
          <small>
            مقارنة مع {info.compareWith.arm === "right" ? "اليمنى" : "اليسرى"} ·{" "}
            <bdi dir="ltr">
              {info.compareWith.systolic}/{info.compareWith.diastolic}
            </bdi>
          </small>
        )}
        <label>
          {fixedArm ? "ذراع المقارنة" : "الذراع (اختياري)"}
          <select
            name="الذراع"
            disabled={!!fixedArm}
            value={arm}
            onChange={(e) => setArm(e.target.value)}
          >
            <option value="">الذراع غير محددة</option>
            <option value="اليمنى">اليمنى</option>
            <option value="اليسرى">اليسرى</option>
          </select>
        </label>

        {suggestion && !arm && (
          <button
            type="button"
            className="soft"
            onClick={() => setArm(suggestion === "left" ? "اليسرى" : "اليمنى")}
          >
            استخدام آخر ذراع · {suggestion === "left" ? "اليسرى" : "اليمنى"}
          </button>
        )}
      </>
    ),
    الوزن: (
      <>
        <div className="pair">
          {num("الوزن", w?.weight)}
          {select("وحدة الوزن", ["kg", "lb"], w?.unit ?? prefs.unit)}
        </div>
        <div className="pair">
          {num("محيط الخصر", w?.waist?.value, "", true)}
          {select("وحدة الطول", ["cm", "in"], w?.waist?.unit ?? prefs.length)}
        </div>
      </>
    ),
    وجبة: (
      <>
        <Toggle label="مشروب غير الماء" on={beverage} set={setBeverage} />
        {field(beverage ? "اسم المشروب" : "اسم الوجبة", "text", meal?.name)}
        {beverage ? (
          <input type="hidden" name="الوجبة" value="مشروب" />
        ) : (
          select(
            "الوجبة",
            mealTypes.filter((x) => x !== "مشروب"),
            meal?.type,
          )
        )}
        {field(beverage ? "المكونات" : "الأطعمة", "text", meal?.contents)}
        <details
          open={
            !!meal &&
            [meal.calories, meal.proteinG, meal.carbsG, meal.fatG].some(
              (v) => v !== undefined,
            )
          }
        >
          <summary>القيم الغذائية (اختياري)</summary>
          <div className="pair">
            {num("السعرات", meal?.calories, "kcal", true)}
            {num("البروتين", meal?.proteinG, "غ", true)}
            {num("الكربوهيدرات", meal?.carbsG, "غ", true)}
            {num("الدهون", meal?.fatG, "غ", true)}
          </div>
        </details>
      </>
    ),
    الماء: (
      <>
        {num("الكمية", water?.ml, "مل")}
        <div className="choices">
          {[150, 250, 500].map((ml) => (
            <button
              key={ml}
              type="button"
              onClick={(e) => {
                const input =
                  e.currentTarget.form?.elements.namedItem("الكمية");
                if (input instanceof HTMLInputElement) {
                  input.value = String(ml);
                  input.setCustomValidity("");
                }
              }}
            >
              {ml} مل
            </button>
          ))}
        </div>
      </>
    ),
    التحاليل: (
      <>
        {select("الفئة", labCategories, lab?.category)}
        {field("اسم التحليل", "text", lab?.test)}
        <datalist id="lab-options">
          {[
            "الكوليسترول الكلي",
            "LDL",
            "HDL",
            "الدهون الثلاثية",
            "الجلوكوز",
            "HbA1c",
            "الهيموغلوبين",
            "كريات الدم البيضاء",
            "كريات الدم الحمراء",
            "الصفائح",
            "الكرياتينين",
            "اليوريا",
            "eGFR",
            "ALT",
            "AST",
            "البيليروبين",
            "TSH",
            "FT4",
            "FT3",
          ].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <div className="pair">
          {field("النتيجة", "text", lab?.result)}
          {!unitless && field("الوحدة الأصلية", "text", lab?.unit)}
        </div>
        <Toggle label="نتيجة بلا وحدة" on={unitless} set={setUnitless} />
        {field("النطاق المرجعي", "text", lab?.range, true)}
        {field("تاريخ التحليل", "date", lab?.testDate ?? day())}
      </>
    ),
    النشاط: (
      <>
        {field("نوع النشاط", "text", activity?.type)}
        {num("المدة", activity?.minutes, "دقيقة")}
        {num("الخطوات", activity?.steps, "", true)}
        <div className="pair">
          {num("المسافة", activity?.distance?.value, "", true)}
          {select(
            "وحدة المسافة",
            ["km", "mi"],
            activity?.distance?.unit ?? "km",
          )}
        </div>
      </>
    ),
    النوم: (
      <>
        {when("النوم", sleep?.startAt)}
        {when("الاستيقاظ", sleep?.endAt)}
      </>
    ),
    الصيام: (
      <>
        {when("البداية", info.session?.startAt)}
        {(info.details === "إنهاء الصيام" || info.session?.endAt) &&
          when("النهاية", info.session?.endAt)}
      </>
    ),
    حقنة: (
      <>
        <h3>تيرزيباتيد · مونجارو</h3>
        {num("الجرعة الموصوفة", injection?.prescribedMg, "mg")}
        <Toggle
          label="الجرعة الفعلية غير مؤكدة"
          on={unknown}
          set={setUnknown}
        />
        {unknown && <input type="hidden" name="غير مؤكدة" value="1" />}
        {!unknown &&
          num(
            "الجرعة الفعلية المؤكدة",
            injection?.confirmed ? injection.actualMg : undefined,
            "mg",
          )}
        {select("موضع الحقن", injectionSites, injection?.site)}
      </>
    ),
    الدواء: (
      <>
        {field("اسم الدواء", "text", info.initial)}
        {field("الجرعة الموصوفة", "text", info.med?.prescription.dosage)}
        <Tabs items={["يومي", "أسبوعي"]} value={freq} set={setFreq} />
        <input type="hidden" name="التكرار" value={freq} />
        {freq === "أسبوعي" && (
          <div className="choices">
            {[
              "الاثنين",
              "الثلاثاء",
              "الأربعاء",
              "الخميس",
              "الجمعة",
              "السبت",
              "الأحد",
            ].map((x) => (
              <label key={x}>
                <input
                  type="checkbox"
                  value={x}
                  name="اليوم"
                  defaultChecked={
                    schedule?.frequency === "weekly" &&
                    schedule.days.includes(weekdays.indexOf(x) + 1)
                  }
                />
                {x}
              </label>
            ))}
          </div>
        )}
        {Array.from({ length: times }, (_, i) => (
          <div key={i}>
            {field("موعد " + (i + 1), "time", schedule?.times[i])}
          </div>
        ))}
        <div className="between">
          <button type="button" onClick={() => setTimes(times + 1)}>
            + إضافة موعد
          </button>
          {times > 1 && (
            <button type="button" onClick={() => setTimes(times - 1)}>
              حذف الأخير
            </button>
          )}
        </div>
      </>
    ),
    تناول: (
      <>
        <Tabs
          disabledItem={canMiss ? undefined : "فاتت الجرعة"}
          items={["تم التناول", "فاتت الجرعة"]}
          value={dose}
          set={setDose}
        />
        {!canMiss && <small>يمكن تسجيل الجرعة فائتة بعد حلول موعدها.</small>}
        <input type="hidden" name="حالة الجرعة" value={dose} />
        {dose === "تم التناول" && when("التناول", info.log?.takenAt)}
      </>
    ),
    الملف: (
      <>
        <label>
          الصورة الشخصية
          <input
            type="file"
            disabled={clearPhoto}
            name="الصورة الشخصية"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              setPhoto("");
              if (f) {
                const reader = new FileReader();
                reader.onload = () => setPhoto(String(reader.result));
                reader.readAsDataURL(f);
              }
            }}
          />
        </label>
        {p?.photo && (
          <Toggle
            label="إزالة الصورة الشخصية"
            on={clearPhoto}
            set={setClearPhoto}
          />
        )}
        {clearPhoto && <input type="hidden" name="إزالة الصورة" value="1" />}
        {photo && !clearPhoto && (
          <img className="avatar" src={photo} alt="معاينة الصورة" />
        )}
        {p && (
          <small>
            لمسح حقل محفوظ، أفرغه ثم اضغط حفظ. تبقى الحقول الأخرى محفوظة.
          </small>
        )}
        {field("الاسم", "text", p?.name, true)}
        <label>
          تاريخ الميلاد
          <input
            type="date"
            name="تاريخ الميلاد"
            max={day()}
            value={birth}
            onChange={(e) => setBirth(e.target.value)}
          />
        </label>
        {age !== undefined && age >= 0 && (
          <small>العمر المحسوب · {age} سنة</small>
        )}
        <div className="pair">
          {select(
            "الجنس",
            ["ذكر", "أنثى"],
            p?.sex ? (p.sex === "male" ? "ذكر" : "أنثى") : undefined,
            true,
          )}
          {select(
            "فصيلة الدم",
            ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "غير معروف"],
            p?.bloodType === "unknown" ? "غير معروف" : p?.bloodType,
            true,
          )}
        </div>
        <div className="pair">
          {num("الطول", p?.height?.value, "", true)}
          {select("وحدة الطول", ["cm", "in"], p?.height?.unit ?? prefs.length)}
        </div>
        <div className="pair">
          {data.weights.length ? (
            <label>
              وزن البداية
              <input
                name="وزن البداية"
                dir="ltr"
                readOnly
                disabled
                value={base ? convert(kilos(base)) + " " + prefs.unit : "—"}
              />
            </label>
          ) : (
            num("وزن البداية", undefined, "", true)
          )}
          {num("الوزن المستهدف", p?.targetWeight?.value, "", true)}
        </div>
        <div className="pair">
          {select(
            "وحدة الوزن",
            ["kg", "lb"],
            p?.targetWeight?.unit ?? prefs.unit,
          )}
          {field("بداية المتابعة", "date", p?.trackingStart, true)}
        </div>
      </>
    ),
  };
  return (
    <form
      onInvalid={(event) => {
        const input = event.target as HTMLInputElement;
        const key = pressureFields[input.name as keyof typeof pressureFields];
        if (key) {
          event.preventDefault();
          const message = pressureErrors({ [key]: input.valueAsNumber })[key];
          setIssues((prev) => ({
            ...prev,
            [key]: message ?? "تحقق من القيمة",
          }));
          return;
        }
        const message = input.validity.valueMissing
          ? "أكمل الحقول المطلوبة"
          : input.validity.rangeOverflow
            ? "القيمة تتجاوز الحد المسموح"
            : "تحقّق من صيغة القيمة والحدود المسموحة";
        if (input instanceof HTMLInputElement) input.setCustomValidity(message);
        error(message);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm) {
          void commit(new FormData(e.currentTarget));
          return;
        }
        if (review) {
          finish();
          return;
        }
        const fd = new FormData(e.currentTarget);
        if (fixedArm) fd.set("الذراع", fixedArm);
        if (k === "الوزن" || k === "الملف") {
          for (const name of ["الوزن", "وزن البداية", "الوزن المستهدف"]) {
            if (!fd.get(name)) continue;
            if (
              name === "الوزن المستهدف" &&
              p?.targetWeight?.value === Number(fd.get(name)) &&
              p.targetWeight.unit === fd.get("وحدة الوزن")
            )
              continue;
            const message = weightError(
              Number(fd.get(name)),
              String(fd.get("وحدة الوزن")),
            );
            if (message) {
              (
                e.currentTarget.elements.namedItem(name) as HTMLInputElement
              ).focus();
              return error(message);
            }
          }
        }
        if (k === "الضغط") {
          const issues = pressureErrors({
            systolic: Number(fd.get("الانقباضي")),
            diastolic: Number(fd.get("الانبساطي")),
            pulse: Number(fd.get("النبض")),
            oxygenPercent: fd.get("الأكسجين")
              ? Number(fd.get("الأكسجين"))
              : undefined,
          });
          setIssues(issues);
          if (Object.keys(issues).length) {
            const first = Object.entries(pressureFields).find(
              ([, key]) => issues[key],
            );
            if (first)
              (
                e.currentTarget.elements.namedItem(first[0]) as HTMLInputElement
              ).focus();
            return;
          }
        }
        const entries = Array.from(fd.entries())
          .map(([a, b]): [string, string] => [a, String(b).trim()])
          .filter(([, v]) => v);
        if (freq === "أسبوعي" && !fd.has("اليوم"))
          return error("اختر يومًا واحدًا على الأقل");
        const slots = entries
          .filter(([a]) => a.startsWith("موعد"))
          .map(([, v]) => v);
        if (new Set(slots).size !== slots.length)
          return error("المواعيد متكررة");
        if (fd.has("وقت النهاية") || k === "النوم") {
          const ms = (x: string) =>
            Date.parse(
              fd.get("تاريخ " + x) + "T" + fd.get("وقت " + x) + "+03:00",
            );
          const diff =
            ms(k === "الصيام" ? "النهاية" : "الاستيقاظ") -
            ms(k === "الصيام" ? "البداية" : "النوم");
          if (diff <= 0 && (k === "النوم" || preview || diff < 0))
            return error("يجب أن تكون النهاية بعد البداية");
          entries.push(["المدة", elapsed(diff / 1000)]);
        }
        if (
          k === "تناول" &&
          dose === "فاتت الجرعة" &&
          info.slot &&
          !canMarkMissed(info.slot.scheduledAt)
        )
          return error("لم يحن موعد الجرعة بعد");
        if (unknown) entries.push(["الجرعة الفعلية", "غير مؤكدة"]);
        error("");
        if (
          !preview &&
          k === "التحاليل" &&
          String(fd.get("تاريخ التحليل")) > day()
        )
          return error("اختر تاريخًا حتى اليوم");
        if (
          !preview &&
          ["وجبة", "الماء", "النشاط", "حقنة", "النوم"].includes(k)
        ) {
          const label = k === "النوم" ? "الاستيقاظ" : "التسجيل";
          if (
            Date.parse(
              fd.get("تاريخ " + label) +
                "T" +
                fd.get("وقت " + label) +
                "+03:00",
            ) > Date.now()
          )
            return error("اختر وقتًا حتى اللحظة الحالية");
        }
        if (!preview) {
          void commit(fd);
          return;
        }
        show(entries);
        e.currentTarget.closest("dialog")?.scrollTo(0, 0);
      }}
    >
      {preview && <p className="notice">معاينة فقط · لن تُحفظ هذه البيانات</p>}
      {confirm && (
        <p className="notice">
          {info.med
            ? "ستُوقف المواعيد المقبلة مع الاحتفاظ بسجل الجرعات."
            : "سيُستبعد هذا السجل من العرض والحسابات."}
        </p>
      )}
      {info.details && <h3>{info.details}</h3>}
      <div hidden={!!review || confirm}>
        <div className="stack">
          {sections[k]}
          {!["الملف", "الصيام", "النوم", "تناول", "التحاليل"].includes(k) &&
            when(
              k === "الدواء" ? "بدء الوصفة" : "التسجيل",
              r?.measuredAt ?? recordedAt,
            )}
          {k === "الضغط" && (
            <details
              className="measurement-details"
              open={!!(bp?.conditions || bp?.notes)}
            >
              <summary>تفاصيل اختيارية</summary>
              {field("ظروف القياس", "text", bp?.conditions, true)}
              {notes}
            </details>
          )}
          {["وجبة", "التحاليل", "حقنة", "النشاط", "النوم"].includes(k) && notes}
        </div>
      </div>
      {err && <p role="alert">{err}</p>}
      {review && (
        <>
          <p className="notice" aria-live="polite">
            القيم المدخلة للمراجعة فقط
          </p>
          {review.map(([a, v], i) => (
            <div className="row" key={i}>
              {a}
              <bdi>{v}</bdi>
            </div>
          ))}
          <button type="button" onClick={() => show(undefined)}>
            تعديل القيم
          </button>
        </>
      )}
      {confirm && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setConfirm(false);
            error("");
          }}
        >
          إلغاء
        </button>
      )}
      {info.details === "تعديل البداية" && !confirm && !review && (
        <button type="button" disabled={busy} onClick={finish}>
          إلغاء
        </button>
      )}
      {!preview &&
        canRemove &&
        !confirm &&
        info.details !== "تعديل البداية" && (
          <button
            type="button"
            className="danger"
            onClick={() => {
              setConfirm(true);
              error("");
            }}
          >
            {" "}
            {deleting}
          </button>
        )}
      <button className="primary save" disabled={busy} formNoValidate={confirm}>
        {busy
          ? "جارٍ الحفظ…"
          : confirm
            ? "تأكيد " + deleting
            : review
              ? "إغلاق دون حفظ"
              : preview
                ? "مراجعة البيانات"
                : "حفظ"}
      </button>
    </form>
  );
}
