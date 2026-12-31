import { z } from "zod";
import { weightError } from "../db/models";

export const weightShortcut =
  "shortcuts://run-shortcut?name=" + encodeURIComponent("وزن نبض");

const timestamp = z.iso.datetime({ offset: true });
const dateFormat =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/;

export function parseWeight(text: string, now = Date.now()) {
  const lines = text.trim().split(/\r?\n/);
  const [header, value, time] = lines;
  if (lines.length !== 3 || header !== "PULSE_WEIGHT_V1" || !value || !time)
    throw new Error("انسخ الأسطر الثلاثة من اختصار «وزن نبض» ثم حاول مجددًا.");
  if (!/^\d+(?:\.\d+)?$/.test(value))
    throw new Error("تحقق من رقم الوزن بالكيلوجرام في السطر الثاني.");
  const raw = Number(value);
  const error = weightError(raw, "kg");
  if (error) throw new Error(error);
  const at = Date.parse(time);
  if (
    !dateFormat.test(time) ||
    !timestamp.safeParse(time).success ||
    !Number.isFinite(at)
  )
    throw new Error(
      "تحقق من تاريخ القياس ووقته والمنطقة الزمنية في السطر الثالث.",
    );
  if (at > now) throw new Error("وقت القياس في المستقبل. تحقق من وقت القياس.");
  return {
    weight: Math.round(raw * 10) / 10,
    unit: "kg" as const,
    measuredAt: new Date(at).toISOString(),
  };
}
