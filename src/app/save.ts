import { LocalRecords, StorageError, type ProfileField } from "../db/database";
import { fields, type Profile } from "../db/models";
import type { FormInfo } from "./forms";
import { day, wall } from "./data";
export const weekdays = [
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
  "الأحد",
];
export async function save(
  info: FormInfo,
  fd: FormData,
  dataProfile?: Profile,
) {
  const db = new LocalRecords();
  const text = (key: string) => String(fd.get(key) ?? "").trim();
  const num = (key: string) => (text(key) ? Number(text(key)) : undefined);
  const instant = (key: string, old?: string) => {
    const date = text("تاريخ " + key),
      time = text("وقت " + key);
    const now = new Date();
    if (
      !old &&
      ["البداية", "النهاية", "التناول"].includes(key) &&
      day(now) === date &&
      wall(now) === time
    )
      return now.toISOString();
    if (old && day(old) === date && wall(old) === time) return old;
    return new Date(date + "T" + time + ":00+03:00").toISOString();
  };
  const r = info.record;
  await db.open();
  try {
    if (info.kind === "الملف") {
      const photo = fd.get("الصورة الشخصية");
      if (photo instanceof File && photo.size > 8000000)
        throw new StorageError("حجم الصورة يتجاوز 8 ميغابايت");
      const height = num("الطول"),
        target = num("الوزن المستهدف");
      const profile = fields.profile.parse({
        name: text("الاسم") || undefined,
        birthDate: text("تاريخ الميلاد") || undefined,
        sex: ({ ذكر: "male", أنثى: "female" } as Record<string, string>)[
          text("الجنس")
        ],
        bloodType:
          text("فصيلة الدم") === "غير معروف"
            ? "unknown"
            : text("فصيلة الدم") || undefined,
        height:
          height === undefined
            ? undefined
            : { value: height, unit: text("وحدة الطول") },
        targetWeight:
          target === undefined
            ? undefined
            : { value: target, unit: text("وحدة الوزن") },
        trackingStart: text("بداية المتابعة") || undefined,
        photo: photo instanceof File && photo.size ? photo : undefined,
      });
      const labels: Record<Exclude<ProfileField, "photo">, string> = {
        name: "الاسم",
        birthDate: "تاريخ الميلاد",
        sex: "الجنس",
        bloodType: "فصيلة الدم",
        height: "الطول",
        targetWeight: "الوزن المستهدف",
        trackingStart: "بداية المتابعة",
      };
      const clear: ProfileField[] = [];
      const previous = dataProfile;
      for (const field of Object.keys(labels) as (keyof typeof labels)[]) {
        if (!fd.has(labels[field])) continue;
        if (previous?.[field] !== undefined && !text(labels[field]))
          clear.push(field);
        else if (
          JSON.stringify(previous?.[field]) === JSON.stringify(profile[field])
        )
          delete profile[field];
      }
      if (fd.has("إزالة الصورة")) clear.push("photo");
      if (!previous && !Object.values(profile).some((x) => x !== undefined))
        throw new StorageError("أدخل حقلًا واحدًا على الأقل");
      await db.atomic(async () => {
        const current = await db.current("profile");
        if (previous && current?.id !== previous.id)
          throw new StorageError("تغيّر الملف الشخصي. أعد فتحه");
        if (current) await db.patchProfile(current.id, profile, clear);
        else await db.create("profile", profile);
      });
    } else if (info.kind === "وجبة") {
      const old = info.entry?.kind === "وجبة" ? info.entry.row : undefined;
      const record = fields.meal_logs.parse({
        name: text("اسم الوجبة"),
        type: text("الوجبة"),
        contents: text("الأطعمة"),
        eatenAt: instant("التسجيل", old?.eatenAt),
        notes: text("ملاحظات") || undefined,
        calories: num("السعرات"),
        proteinG: num("البروتين"),
        carbsG: num("الكربوهيدرات"),
        fatG: num("الدهون"),
      });
      if (old) await db.update("meal_logs", old.id, record);
      else await db.create("meal_logs", record);
    } else if (info.kind === "الماء") {
      const old = info.entry?.kind === "الماء" ? info.entry.row : undefined;
      const record = fields.water_logs.parse({
        ml: num("الكمية"),
        drankAt: instant("التسجيل", old?.drankAt),
      });
      if (old) await db.update("water_logs", old.id, record);
      else await db.create("water_logs", record);
    } else if (info.kind === "النوم") {
      const old = info.entry?.kind === "النوم" ? info.entry.row : undefined;
      const record = fields.sleep_logs.parse({
        startAt: instant("النوم", old?.startAt),
        endAt: instant("الاستيقاظ", old?.endAt),
        notes: text("ملاحظات") || undefined,
      });
      if (old) await db.update("sleep_logs", old.id, record);
      else await db.create("sleep_logs", record);
    } else if (info.kind === "النشاط") {
      const old = info.entry?.kind === "النشاط" ? info.entry.row : undefined;
      const distance = num("المسافة");
      const record = fields.activity_logs.parse({
        type: text("نوع النشاط"),
        minutes: num("المدة"),
        steps: num("الخطوات"),
        distance:
          distance === undefined
            ? undefined
            : { value: distance, unit: text("وحدة المسافة") },
        recordedAt: instant("التسجيل", old?.recordedAt),
        notes: text("ملاحظات") || undefined,
      });
      if (old) await db.update("activity_logs", old.id, record);
      else await db.create("activity_logs", record);
    } else if (info.kind === "التحاليل") {
      const old = info.entry?.kind === "التحاليل" ? info.entry.row : undefined;
      const record = fields.lab_results.parse({
        category: text("الفئة"),
        test: text("اسم التحليل"),
        result: text("النتيجة"),
        unit: text("الوحدة الأصلية"),
        range: text("النطاق المرجعي") || undefined,
        testDate: text("تاريخ التحليل"),
        notes: text("ملاحظات") || undefined,
      });
      if (old) await db.update("lab_results", old.id, record);
      else await db.create("lab_results", record);
    } else if (info.kind === "حقنة") {
      const old = info.entry?.kind === "حقنة" ? info.entry.row : undefined;
      const record = fields.injection_logs.parse({
        injectedAt: instant("التسجيل", old?.injectedAt),
        prescribedMg: num("الجرعة الموصوفة"),
        site: text("موضع الحقن"),
        notes: text("ملاحظات") || undefined,
        ...(fd.has("غير مؤكدة")
          ? { confirmed: false }
          : { confirmed: true, actualMg: num("الجرعة الفعلية المؤكدة") }),
      });
      if (old) await db.update("injection_logs", old.id, record);
      else await db.create("injection_logs", record);
    } else if (info.kind === "الضغط") {
      const record = fields.blood_pressure_records.parse({
        systolic: num("الانقباضي"),
        diastolic: num("الانبساطي"),
        pulse: num("النبض"),
        oxygenPercent: num("الأكسجين"),
        arm: text("الذراع") === "اليمنى" ? "right" : "left",
        pressureUnit: "mmHg",
        measuredAt: instant("التسجيل", r?.measuredAt),
        conditions: text("ظروف القياس") || undefined,
        notes: text("ملاحظات") || undefined,
      });
      if (Date.parse(record.measuredAt) > Date.now())
        throw new StorageError("اختر وقتًا حتى اللحظة الحالية");
      if (r) await db.update("blood_pressure_records", r.id, record);
      else await db.create("blood_pressure_records", record);
    } else if (info.kind === "الوزن") {
      const waist = num("محيط الخصر");
      const record = fields.weight_records.parse({
        weight: num("الوزن"),
        unit: text("وحدة الوزن"),
        measuredAt: instant("التسجيل", r?.measuredAt),
        waist:
          waist === undefined
            ? undefined
            : { value: waist, unit: text("وحدة الطول") },
      });
      if (Date.parse(record.measuredAt) > Date.now())
        throw new StorageError("اختر وقتًا حتى اللحظة الحالية");
      if (r) await db.update("weight_records", r.id, record);
      else await db.create("weight_records", record);
    } else if (info.kind === "الصيام") {
      const startAt = instant("البداية", info.session?.startAt);
      const endAt = fd.has("وقت النهاية")
        ? instant("النهاية", info.session?.endAt)
        : undefined;
      if (
        Date.parse(startAt) > Date.now() ||
        (endAt && Date.parse(endAt) > Date.now())
      )
        throw new StorageError("اختر وقتًا حتى اللحظة الحالية");
      if (endAt && endAt <= startAt)
        throw new StorageError("يجب أن تكون النهاية بعد البداية");
      if (info.session)
        await db.update("fasting_sessions", info.session.id, {
          startAt,
          endAt,
        });
      else await db.create("fasting_sessions", { startAt, endAt });
    } else if (info.kind === "الدواء") {
      const times = Array.from(fd.keys())
        .filter((k) => k.startsWith("موعد"))
        .map(text)
        .sort();
      const schedule =
        text("التكرار") === "يومي"
          ? { frequency: "daily", times }
          : {
              frequency: "weekly",
              times,
              days: fd
                .getAll("اليوم")
                .map((x) => weekdays.indexOf(String(x)) + 1),
            };
      const startsAt = instant("بدء الوصفة");
      const med = fields.medications.parse({
        name: text("اسم الدواء"),
        state: "active",
        prescription: { dosage: text("الجرعة الموصوفة"), schedule },
        startsAt,
      });
      if (info.med)
        await db.changePrescription(info.med.id, med.prescription, startsAt);
      else await db.create("medications", med);
    } else if (info.kind === "تناول" && info.slot) {
      const status = text("حالة الجرعة") === "تم التناول" ? "taken" : "missed";
      const takenAt =
        status === "taken" ? instant("التناول", info.log?.takenAt) : undefined;
      if (takenAt && Date.parse(takenAt) > Date.now())
        throw new StorageError("وقت التناول في المستقبل");
      if (info.log) await db.reviseDose(info.log.id, status, takenAt);
      else await db.logDose({ ...info.slot, status, takenAt });
    } else throw new StorageError("تعذّر تحديد السجل");
  } finally {
    db.close();
  }
}
export async function remove(info: FormInfo, profileId?: string) {
  const db = new LocalRecords();
  await db.open();
  try {
    if (info.entry) {
      const stores = {
        وجبة: "meal_logs",
        الماء: "water_logs",
        النوم: "sleep_logs",
        النشاط: "activity_logs",
        التحاليل: "lab_results",
        حقنة: "injection_logs",
      } as const;
      await db.remove(stores[info.entry.kind], info.entry.row.id);
    } else if (info.record)
      await db.remove(
        "weight" in info.record ? "weight_records" : "blood_pressure_records",
        info.record.id,
      );
    else if (info.session) await db.remove("fasting_sessions", info.session.id);
    else if (info.log) await db.remove("medication_logs", info.log.id);
    else if (info.med) await db.archive(info.med.id);
    else if (info.kind === "الملف" && profileId)
      await db.remove("profile", profileId);
  } finally {
    db.close();
  }
}
export async function backup() {
  const db = new LocalRecords();
  await db.open();
  try {
    const snapshot = await db.snapshot();
    const profiles = [];
    for (const row of snapshot.stores.profile ?? []) {
      if ("photo" in row && row.photo instanceof Blob) {
        const photo = row.photo;
        const bytes = new Uint8Array(await photo.arrayBuffer());
        const parts = [];
        for (let i = 0; i < bytes.length; i += 8192)
          parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
        profiles.push({
          ...row,
          photo: { type: photo.type, base64: btoa(parts.join("")) },
        });
      } else profiles.push(row);
    }
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify({
            ...snapshot,
            stores: { ...snapshot.stores, profile: profiles },
          }),
        ],
        { type: "application/json" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "PulseCore-" + day() + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } finally {
    db.close();
  }
}
