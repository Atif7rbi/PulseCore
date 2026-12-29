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
test("manual session recovers independently of meals; hourly cards remain browsable", async ({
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
  await expect(p.getByText("آخر وجبة مسجّلة")).toHaveCount(0);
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
  await expect(p.locator(".fasting-context")).toContainText("الإنسولين");
  await p.locator(".fasting-context summary").click();
  await expect(p.locator(".fasting-context")).toContainText(
    "غير مثبت عند البشر",
  );
  await expect(button(p, "إنهاء الصيام")).toBeVisible();
  await p.locator(".fasting-context summary").click();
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
  await click(p, "إنهاء الصيام");
  await save(p);
  await expect(p.locator(".dial")).toHaveText("00:00:00");
  await expect(p.locator(".fasting-context")).toContainText("اقرأ المزيد");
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
  await expect(button(p, "إخفاء تذكير الحقن الأسبوعية 15:30")).toBeVisible();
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
test("weekly reminder opens history and follows injection edits, uncertain records and deletion", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الأدوية");
  await click(p, "الحقن");
  await click(p, "تسجيل حقنة تيرزيباتيد");
  await field(p, "الجرعة الموصوفة").fill("2.5");
  await field(p, "الجرعة الفعلية المؤكدة").fill("2.5");
  await field(p, "موضع الحقن").selectOption({ label: "الذراع" });
  await field(p, "تاريخ التسجيل").fill("2026-04-05");
  await field(p, "وقت التسجيل").fill("23:59");
  await save(p);
  await click(p, "الإعدادات");
  await click(p, "إدارة التذكيرات");
  await toggle(p, "الحقنة الأسبوعية");
  await expect(p.getByText(/آخر حقنة مسجّلة/)).toContainText("2026-04-05");
  await click(p, "حفظ التذكيرات");
  const banner = p.locator(".reminder-banner");
  await expect(banner).toContainText("مراجعة سجل الحقن");
  await expect(banner).toContainText("23:59");
  await banner.getByRole("button").first().click();
  const entry = p.getByRole("button", { name: /تيرزيباتيد.*23:59/ });
  await entry.click();
  await field(p, "تاريخ التسجيل").fill("2026-04-06");
  await field(p, "وقت التسجيل").fill("10:00");
  await save(p);
  await click(p, "الرئيسية");
  const review = p
    .locator("main")
    .getByRole("button", { name: /^مراجعة سجل الحقن/ });
  await expect(review).toHaveCount(0);
  await click(p, "الأدوية");
  await click(p, "الحقن");
  const record = p.getByRole("button", { name: /تيرزيباتيد.*10:00/ });
  await record.click();
  await toggle(p, "الجرعة الفعلية غير مؤكدة");
  await save(p);
  await click(p, "الرئيسية");
  await expect(review).toContainText("2026-04-06");
  await expect(review).toContainText("10:00");
  await review.click();
  await record.click();
  await click(p, "حذف السجل");
  await click(p, "تأكيد حذف السجل");
  await click(p, "الرئيسية");
  await expect(review).toHaveCount(0);
  await expect(button(p, "إخفاء تذكير الحقن الأسبوعية 09:00")).toBeVisible();
});

test("backup reminder survives cancellation, export failure and blocked download, then clears on initiation and reload", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الإعدادات");
  await click(p, "إدارة التذكيرات");
  await toggle(p, "النسخ الاحتياطي");
  await click(p, "حفظ التذكيرات");
  await click(p, "إغلاق التنبيه");
  await click(p, "رجوع");
  const reminder = p
    .locator("main")
    .getByRole("button", { name: /^النسخ الاحتياطي.*09:00/ });
  const started = () =>
    p.evaluate(() => localStorage.getItem("pulse.backup-download-started"));
  await reminder.click();
  await click(p, "إلغاء");
  await expect(reminder).toBeVisible();
  expect(await started()).toBeNull();
  await reminder.click();
  await p.evaluate(() => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (algorithm, data) => {
      const result = await original(algorithm, data);
      document.body.dataset.exporting = "yes";
      await new Promise<void>((resolve) =>
        window.addEventListener("resume-test-export", () => resolve(), {
          once: true,
        }),
      );
      crypto.subtle.digest = original;
      return result;
    };
  });
  await click(p, "تنزيل الملف");
  await expect(p.locator("body")).toHaveAttribute("data-exporting", "yes");
  await click(p, "إغلاق");
  await expect(p.locator("dialog")).toHaveCount(0);
  await p.evaluate(() => window.dispatchEvent(new Event("resume-test-export")));
  await reminder.click();
  expect(await started()).toBeNull();
  await toggle(p, "تشفير النسخة بكلمة مرور");
  await click(p, "تنزيل الملف");
  await expect(p.getByRole("alert")).toContainText("ثمانية");
  expect(await started()).toBeNull();
  await toggle(p, "تشفير النسخة بكلمة مرور");
  await p.evaluate(() => {
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      HTMLAnchorElement.prototype.click = original;
      this.addEventListener("click", (event) => event.preventDefault(), {
        once: true,
      });
      original.call(this);
    };
  });
  await click(p, "تنزيل الملف");
  await expect(p.getByRole("alert")).toContainText("تعذّر بدء التنزيل");
  expect(await started()).toBeNull();
  await click(p, "إلغاء");
  await reminder.click();
  const download = p.waitForEvent("download");
  await click(p, "تنزيل الملف");
  expect((await download).suggestedFilename()).toMatch(
    /PulseCore-2026-04-06.json/,
  );
  await expect(reminder).toHaveCount(0);
  expect(await started()).toBe("2026-04-06T12:00:00.000Z");
  await p.reload();
  await expect(p.getByText("لا توجد تذكيرات مستحقة")).toBeVisible();
  await click(p, "الإعدادات");
  await click(p, "إدارة التذكيرات");
  await expect(p.getByText(/آخر بدء لتنزيل نسخة/)).toContainText("15:00");
});

test("private reminders hide medication names and dosage including accessible labels; full details remain in medications", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الإعدادات");
  await toggle(p, "إخفاء القياسات في الرئيسية");
  await expect(
    p.getByRole("switch", { name: "إخفاء القياسات في الرئيسية" }),
  ).toHaveAttribute("aria-checked", "true");
  await click(p, "الأدوية");
  await click(p, "إضافة دواء");
  await field(p, "اسم الدواء").fill("دواء خاص");
  await field(p, "الجرعة الموصوفة").fill("جرعة خاصة");
  await field(p, "وقت بدء الوصفة").fill("08:00");
  await field(p, "موعد 1").fill("09:00");
  await save(p);
  const banner = p.locator(".reminder-banner");
  await expect(banner).toContainText("موعد دواء");
  await expect(banner).not.toContainText(/دواء خاص|جرعة خاصة/);
  await click(p, "الرئيسية");
  await expect(button(p, "إخفاء تذكير موعد دواء 09:00")).toBeVisible();
  await expect(p.locator("main")).not.toContainText(/دواء خاص|جرعة خاصة/);
  await expect(
    p.getByRole("button", { name: /دواء خاص|جرعة خاصة/ }),
  ).toHaveCount(0);
  await p.reload();
  await expect(button(p, "إخفاء تذكير موعد دواء 09:00")).toBeVisible();
  await p
    .locator("main")
    .getByRole("button", { name: /^موعد دواء.*09:00/ })
    .click();
  await expect(p.locator("main")).toContainText("دواء خاص");
  await expect(p.locator("main")).toContainText("جرعة خاصة");
});
