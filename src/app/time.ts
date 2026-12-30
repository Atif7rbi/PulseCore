import { toKg, type Weight } from "../db/models";
export const armLabel = (arm?: "left" | "right") =>
  arm === "left"
    ? "الذراع اليسرى"
    : arm === "right"
      ? "الذراع اليمنى"
      : "الذراع غير محددة";
export const zone = "Asia/Riyadh";
export const day = (v: Date | string = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(new Date(v));
export const wall = (v: Date | string = new Date()) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(v));
export const date = (v: string) =>
  new Date(v).toLocaleDateString("ar-EG-u-nu-latn", {
    timeZone: zone,
    month: "short",
    day: "numeric",
  });
export const kg = (w: { value: number; unit: string }) => toKg(w.value, w.unit);
export const kilos = (w: Pick<Weight, "weight" | "unit">) =>
  kg({ value: w.weight, unit: w.unit });
export const number = (n: number) => Number(n.toFixed(1));
export const clock = (t: string, h12: boolean) =>
  h12
    ? (Number(t.slice(0, 2)) % 12 || 12) +
      t.slice(2) +
      (Number(t.slice(0, 2)) >= 12 ? " م" : " ص")
    : t;
export function elapsed(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
