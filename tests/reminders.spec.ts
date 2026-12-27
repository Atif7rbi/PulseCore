import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const click = (p: Page, name: string) => button(p, name).click();
const field = (p: Page, name: string) =>
  p.locator('dialog [name="' + name + '"]');
const toggle = (p: Page, name: string) =>
  p.getByRole("switch", { name, exact: true }).click();
const shot = async (p: Page, name: string) => {
  if (!process.env.PC_CAPTURE || test.info().project.name !== "chromium")
    return;
  await p.evaluate(() => document.fonts.ready.then(() => true));
  await p.screenshot({
    path: "review/PC-02C/screenshots/" + name + ".png",
    animations: "disabled",
  });
};
async function open(p: Page) {
  await p.clock.setFixedTime(new Date("2026-04-06T12:00:00Z"));
  await p.goto("/");
  await expect(p.locator(".hero")).toBeVisible();
}
async function save(p: Page) {
  await click(p, "حفظ");
  await expect(p.locator("dialog")).toHaveCount(0);
}
test("independent meal clock and manual session recover offline; hourly cards remain browsable", async ({
  page: p,
  context,
}) => {
  await open(p);
  await click(p, "نمط الحياة");
  await click(p, "بدء جلسة");
  await field(p, "وقت البداية").fill("14:15");
  await save(p);
  await expect(p.locator(".dial")).toHaveText("00:45:00");
  await click(p, "الوجبات");
  await click(p, "تسجيل وجبة");
  await field(p, "اسم الوجبة").fill("وجبة تجريبية");
  await field(p, "الوجبة").selectOption({ label: "غداء" });
  await field(p, "الأطعمة").fill("أرز");
  await field(p, "وقت التسجيل").fill("14:50");
  await save(p);
  await click(p, "الصيام المتقطع");
  await expect(p.locator(".dial")).toHaveText("00:45:00");
  await expect(p.locator(".meal-clock")).toContainText("00:10:00");
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.reload();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.clock.setFixedTime(new Date("2026-04-06T12:20:00Z"));
  await p.reload();
  await click(p, "نمط الحياة");
  await expect(p.locator(".dial")).toHaveText("01:05:00");
  await expect(p.locator(".meal-clock")).toContainText("00:30:00");
  await shot(p, "session");
  await click(p, "تعرّف أكثر");
  await expect(p.locator(".education h2")).toHaveText("تنظيم الجلوكوز");
  await expect(p.locator(".education")).toContainText("لا يحدّد وقت");
  await p.locator(".education summary").click();
  await expect(p.locator(".education a")).toBeVisible();
  await shot(p, "education");
  await p.getByRole("button", { name: /الكيتونات/ }).click();
  await expect(p.locator(".education h2")).toHaveText("الكيتونات");
  await click(p, "عرض تلقائي");
  await expect(p.locator(".education h2")).toHaveText("تنظيم الجلوكوز");
  await p.clock.setFixedTime(new Date("2026-04-06T13:15:00Z"));
  await expect(p.locator(".education h2")).toHaveText("الإنسولين");
  await click(p, "الصيام المتقطع");
  await click(p, "إنهاء الجلسة");
  await save(p);
  await expect(p.locator(".dial")).toHaveText("00:00:00");
  await expect(p.locator(".meal-clock")).toContainText("01:25:00");
  await expect(p.getByText(/النهاية ·/)).toBeVisible();
});
test("configured reminders evaluate on resume, deduplicate and respect dismissal and settings", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الإعدادات");
  await click(p, "إدارة التذكيرات");
  await expect(p.getByText(/لا يُضمن وصولها/)).toBeVisible();
  await toggle(p, "شرب الماء");
  await p.getByLabel("وقت شرب الماء 1").fill("15:01");
  await click(p, "إضافة وقت شرب الماء");
  await p.getByLabel("وقت شرب الماء 2").fill("15:01");
  await click(p, "حفظ التذكيرات");
  await expect(p.getByRole("alert")).toContainText("تكرار");
  await p.getByLabel("وقت شرب الماء 2").fill("15:30");
  await expect(p.getByRole("alert")).toHaveCount(0);
  await toggle(p, "الحقنة الأسبوعية");
  await p.getByLabel("وقت الحقنة").fill("15:30");
  await shot(p, "settings");
  await click(p, "حفظ التذكيرات");
  await expect(p.getByText("إدارة التذكيرات")).toBeVisible();
  await click(p, "رجوع");
  await expect(p.locator(".reminder-banner")).toHaveCount(0);
  await p.clock.setFixedTime(new Date("2026-04-06T12:02:00Z"));
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(p.locator(".reminder-banner")).toContainText("شرب الماء");
  await shot(p, "notification");
  await click(p, "إغلاق التنبيه");
  await p.reload();
  await expect(button(p, "إخفاء تذكير شرب الماء 15:01")).toBeVisible();
  await expect(p.locator(".reminder-banner")).toHaveCount(0);
  await click(p, "إخفاء تذكير شرب الماء 15:01");
  await p.reload();
  await expect(p.locator(".hero")).toBeVisible();
  await expect(button(p, "إخفاء تذكير شرب الماء 15:01")).toHaveCount(0);
  await p.clock.setFixedTime(new Date("2026-04-06T12:30:00Z"));
  await p.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await expect(p.locator(".reminder-banner")).toBeVisible();
  await click(p, "إغلاق التنبيه");
  await expect(button(p, "إخفاء تذكير شرب الماء 15:30")).toBeVisible();
  await expect(
    button(p, "إخفاء تذكير تسجيل الحقنة الأسبوعية 15:30"),
  ).toBeVisible();
  await button(p, "إخفاء تذكير شرب الماء 15:30").scrollIntoViewIfNeeded();
  await shot(p, "dashboard-reminders");
  await click(p, "الإعدادات");
  await click(p, "إدارة التذكيرات");
  await expect(p.getByLabel("وقت شرب الماء 2")).toHaveValue("15:30");
  await toggle(p, "تفعيل التذكيرات");
  await click(p, "حفظ التذكيرات");
  await expect(p.getByText("إدارة التذكيرات")).toBeVisible();
  await click(p, "رجوع");
  await expect(button(p, "إخفاء تذكير شرب الماء 15:30")).toHaveCount(0);
});
test("recorded dose removes the matching notification and leaves the next slot", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الأدوية");
  await click(p, "إضافة دواء");
  await field(p, "اسم الدواء").fill("دواء تجريبي");
  await field(p, "الجرعة الموصوفة").fill("أ");
  await field(p, "وقت بدء الوصفة").fill("08:00");
  await field(p, "موعد 1").fill("09:00");
  await click(p, "+ إضافة موعد");
  await field(p, "موعد 2").fill("14:00");
  await save(p);
  await expect(p.locator(".reminder-banner")).toBeVisible();
  await click(p, "إغلاق التنبيه");
  await button(p, "تم التناول").first().click();
  await save(p);
  await click(p, "الرئيسية");
  await expect(button(p, "إخفاء تذكير دواء تجريبي 09:00")).toHaveCount(0);
  await expect(button(p, "إخفاء تذكير دواء تجريبي 14:00")).toBeVisible();
  await p.reload();
  await expect(button(p, "إخفاء تذكير دواء تجريبي 14:00")).toBeVisible();
  await expect(p.locator(".reminder-banner")).toHaveCount(0);
});
