import type { Data } from "./data";
import { day, wall } from "./data";
export function sample(): Data {
  const ago = (minutes: number) =>
    new Date(Date.now() - minutes * 60000).toISOString();
  const meta = (id: string) => ({
    id: "PC_DEMO_ONLY_" + id,
    createdAt: ago(50000),
    updatedAt: ago(10),
  });
  const med = meta("med");
  const doseDay = wall(new Date()) < "08:07" ? day(ago(1440)) : day();
  const schedule = { frequency: "daily" as const, times: ["08:00", "20:00"] };
  return {
    profile: {
      ...meta("profile"),
      name: "سامي",
      height: { unit: "cm", value: 178 },
      birthDate: "1991-04-16",
      sex: "male",
      bloodType: "O+",
      trackingStart: day(ago(45000)),
      targetWeight: { value: 75, unit: "kg" },
    },
    bp: [
      118, 116, 121, 119, 114, 120, 123, 117, 115, 121, 118, 124, 122, 119, 126,
      121, 124, 127, 122, 125, 124, 127, 128, 123, 124, 126, 128, 125, 130, 127,
    ].map((s, i) => ({
      ...meta("b" + i),
      systolic: s,
      diastolic: 76 + [0, 2, 4, -2, 1][i % 5]!,
      pressureUnit: "mmHg",
      pulse: 72 + [0, 3, 1, -4, 2, 4, -2][i % 7]!,
      arm: i % 2 ? "right" : "left",
      measuredAt: ago(24 + i * 1440),
    })),
    weights: [
      78.4, 78.7, 78.6, 79, 79.3, 79.1, 79.6, 80, 80.2, 80, 80.6, 80.8, 81.1,
      81, 81.4, 82,
    ].map((weight, i) => ({
      ...meta("w" + i),
      weight,
      unit: "kg",
      measuredAt: ago(65 + i * 2880),
    })),
    meds: [
      {
        ...med,
        name: "فيتامين د",
        state: "active",
        prescription: { dosage: "كبسولة واحدة", schedule },
      },
      {
        ...meta("other"),
        name: "مكمّل الحديد",
        state: "archived",
        prescription: {
          dosage: "قرص واحد",
          schedule: { frequency: "weekly", times: ["09:00"], days: [1, 3] },
        },
      },
    ],
    logs: [
      {
        ...meta("log"),
        medicationId: med.id,
        scheduledAt: new Date(doseDay + "T08:00:00+03:00").toISOString(),
        status: "taken",
        dosageSnapshot: "كبسولة واحدة",
        takenAt: new Date(doseDay + "T08:07:00+03:00").toISOString(),
      },
    ],
    changes: [
      {
        ...meta("change"),
        medicationId: med.id,
        effectiveAt: ago(10000),
        previous: {
          dosage: "كبسولة واحدة",
          schedule: { frequency: "daily", times: ["08:00"] },
        },
        updated: { dosage: "كبسولة واحدة", schedule },
      },
    ],
    fasts: [
      { ...meta("f"), startAt: ago(462) },
      { ...meta("f2"), startAt: ago(1900), endAt: ago(1310) },
    ],
    extra: [
      ["الماء", "كوب ماء", "250 مل", 18],
      ["الماء", "ماء", "750 مل", 180],
      ["وجبة", "الفطور", "شوفان وفواكه", 465],
      [
        "التحاليل",
        "الهيموغلوبين",
        "14.2 g/dL",
        2880,
        "صورة الدم · 13 – 17 g/dL",
      ],
      [
        "التحاليل",
        "الهيموغلوبين",
        "14.0 g/dL",
        43200,
        "صورة الدم · 13 – 17 g/dL",
      ],
      ["النوم", "النوم الليلي", "7 س 20 د", 500],
      ["النشاط", "المشي", "32 دقيقة", 85],
      ["حقنة", "تيرزيباتيد", "الجرعة غير مؤكدة", 3600],
      ["تذكير", "تسجيل قياس المساء", "20:30", 0],
    ].map(([kind, title, value, min, detail]) => ({
      kind: String(kind),
      title: String(title),
      value: String(value),
      time: ago(Number(min)),
      detail: detail ? String(detail) : undefined,
    })),
  };
}
