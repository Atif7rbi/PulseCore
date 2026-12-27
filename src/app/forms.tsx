import { useState, type ReactNode } from "react";
import { day, wall, elapsed, type Data } from "./data";
import { Tabs, Toggle } from "./ui";
import type { BloodPressure, Weight } from "../db/models";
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
  record?: BloodPressure | Weight;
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
  const starting = k === "الصيام" && info.details === "بدء جلسة";
  const bp = r && "systolic" in r ? r : undefined,
    w = r && "weight" in r ? r : undefined;
  const [dose, setDose] = useState(info.initial ?? "تم التناول");
  const [freq, setFreq] = useState("يومي"),
    [times, setTimes] = useState(1),
    [unknown, setUnknown] = useState(false),
    [err, error] = useState(""),
    [review, show] = useState<[string, string][]>(),
    [birth, setBirth] = useState(p?.birthDate ?? "");
  const [photo, setPhoto] = useState("");
  const field = (
    label: string,
    type = "text",
    value?: string | number,
    optional = false,
    unit = "",
    max?: number,
  ) => (
    <label>
      {label}
      {unit ? " · " + unit : ""}
      {optional ? " (اختياري)" : ""}
      <input
        name={label}
        type={type}
        dir={type === "text" ? "auto" : "ltr"}
        defaultValue={value}
        required={!optional}
        pattern={type === "text" ? ".*\\S.*" : undefined}
        inputMode={type === "number" ? "decimal" : undefined}
        min={type === "number" ? 0.01 : undefined}
        step={type === "number" ? "any" : undefined}
        max={max}
      />
    </label>
  );
  const num = (
    label: string,
    value?: number,
    unit = "",
    opt = false,
    max?: number,
  ) => field(label, "number", value, opt, unit, max);
  const select = (
    label: string,
    options: string[],
    value?: string,
    optional = false,
  ) => (
    <label>
      {label}
      <select name={label} required={!optional} defaultValue={value ?? ""}>
        <option value="">اختر</option>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
  const when = (label: string, time?: string) => (
    <div className="pair">
      {field("تاريخ " + label, "date", day(time))}
      {field("وقت " + label, "time", wall(time))}
    </div>
  );
  const notes = (
    <label>
      ملاحظات (اختياري)
      <textarea name="ملاحظات" defaultValue={bp?.notes} />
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
        <div className="pair">
          {num("النبض", bp?.pulse, "bpm")}
          {num("الأكسجين", bp?.oxygenPercent, "%", true, 100)}
        </div>
        {select(
          "الذراع",
          ["اليمنى", "اليسرى"],
          bp && (bp.arm === "left" ? "اليسرى" : "اليمنى"),
        )}
        {field("ظروف القياس", "text", bp?.conditions, true)}
      </>
    ),
    الوزن: (
      <>
        <div className="pair">
          {num("الوزن", w?.weight)}
          {select("وحدة الوزن", ["kg", "lb"], w?.unit ?? "kg")}
        </div>
        <div className="pair">
          {num("محيط الخصر", w?.waist?.value, "", true)}
          {select("وحدة الطول", ["cm", "in"], w?.waist?.unit ?? "cm")}
        </div>
      </>
    ),
    وجبة: (
      <>
        {select("الوجبة", ["فطور", "غداء", "عشاء", "وجبة خفيفة"])}
        {field("الأطعمة")}
        {num("السعرات", undefined, "kcal", true)}
      </>
    ),
    الماء: num("الكمية", undefined, "مل"),
    التحاليل: (
      <>
        {select("الفئة", [
          "صورة الدم",
          "السكر",
          "الدهون",
          "الكبد",
          "الكلى",
          "أخرى",
        ])}
        {field("اسم التحليل")}
        <div className="pair">
          {field("النتيجة")}
          {field("الوحدة الأصلية")}
        </div>
        {field("النطاق المرجعي", "text", undefined, true)}
      </>
    ),
    النشاط: (
      <>
        {field("نوع النشاط")}
        {num("المدة", undefined, "دقيقة")}
        {num("الخطوات", undefined, "", true)}
      </>
    ),
    النوم: (
      <>
        {when("النوم", info.initial)}
        {when("الاستيقاظ")}
      </>
    ),
    الصيام: (
      <>
        {when("البداية", info.initial)}
        {!starting && when("النهاية")}
      </>
    ),
    حقنة: (
      <>
        <h3>تيرزيباتيد</h3>
        {num("الجرعة الموصوفة", undefined, "mg")}
        <Toggle
          label="الجرعة الفعلية غير مؤكدة"
          on={unknown}
          set={setUnknown}
        />
        {!unknown && num("الجرعة الفعلية المؤكدة", undefined, "mg")}
        {select("موضع الحقن", ["البطن", "الفخذ", "الذراع", "أخرى"])}
      </>
    ),
    الدواء: (
      <>
        {field("اسم الدواء", "text", info.initial)}
        {field("الجرعة الموصوفة")}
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
                <input type="checkbox" value={x} name="اليوم" />
                {x}
              </label>
            ))}
          </div>
        )}
        {Array.from({ length: times }, (_, i) => (
          <div key={i}>{field("موعد " + (i + 1), "time")}</div>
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
          items={["تم التناول", "فاتت الجرعة"]}
          value={dose}
          set={setDose}
        />
        <input type="hidden" name="حالة الجرعة" value={dose} />
        {dose === "تم التناول" && when("التناول")}
      </>
    ),
    الملف: (
      <>
        <label>
          الصورة الشخصية
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                const reader = new FileReader();
                reader.onload = () => setPhoto(String(reader.result));
                reader.readAsDataURL(f);
              }
            }}
          />
        </label>
        {photo && <img className="avatar" src={photo} alt="معاينة الصورة" />}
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
            ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "unknown"],
            p?.bloodType,
            true,
          )}
        </div>
        {num("الطول", p?.height?.value, p?.height?.unit ?? "cm", true)}
        {num(
          "الوزن المستهدف",
          p?.targetWeight?.value,
          p?.targetWeight?.unit ?? "kg",
          true,
        )}
        {field("بداية المتابعة", "date", p?.trackingStart, true)}
      </>
    ),
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (review) {
          finish();
          return;
        }
        const fd = new FormData(e.currentTarget);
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
        if (!starting && (k === "الصيام" || k === "النوم")) {
          const ms = (x: string) =>
            Date.parse(
              fd.get("تاريخ " + x) + "T" + fd.get("وقت " + x) + "+03:00",
            );
          const diff =
            ms(k === "الصيام" ? "النهاية" : "الاستيقاظ") -
            ms(k === "الصيام" ? "البداية" : "النوم");
          if (diff <= 0) return error("يجب أن تكون النهاية بعد البداية");
          entries.push(["المدة", elapsed(diff / 1000)]);
        }
        if (unknown) entries.push(["الجرعة الفعلية", "غير مؤكدة"]);
        error("");
        show(entries);
        e.currentTarget.closest("dialog")?.scrollTo(0, 0);
      }}
    >
      <p className="notice">معاينة فقط · لن تُحفظ هذه البيانات</p>
      {info.details && <h3>{info.details}</h3>}
      <div hidden={!!review}>
        <div className="stack">
          {sections[k]}
          {!["الملف", "الصيام", "النوم", "تناول"].includes(k) &&
            when(k === "الدواء" ? "بدء الوصفة" : "التسجيل", r?.measuredAt)}
          {!["الملف", "الماء"].includes(k) && notes}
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
      <button className="primary">
        {review ? "إغلاق دون حفظ" : "مراجعة البيانات"}
      </button>
    </form>
  );
}
