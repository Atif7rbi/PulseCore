import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const click = (p: Page, name: string) => button(p, name).click();
const field = (p: Page, name: string) =>
  p.locator('dialog [name="' + name + '"]');
const fill = (p: Page, name: string, value: string) =>
  field(p, name).fill(value);
const select = (p: Page, name: string, label: string) =>
  field(p, name).selectOption({ label });
async function save(p: Page) {
  await click(p, "حفظ");
  await expect(p.getByRole("dialog")).toHaveCount(0);
}
async function shot(p: Page, name: string) {
  if (process.env.PC_SHOTS && test.info().project.name === "chromium") {
    await p.evaluate(() => document.fonts.ready.then(() => true));
    await p.screenshot({
      path: "review/PC-02A/screenshots/" + name + ".png",
      animations: "disabled",
    });
  }
}
async function open(p: Page) {
  await p.clock.setFixedTime(new Date("2026-04-06T12:00:00Z"));
  await p.goto("/");
  await expect(p.locator(".hero")).toBeVisible();
}
test("six modules, daily totals, offline reopening, timeline and complete JSON", async ({
  page: p,
  context,
}) => {
  await open(p);
  await click(p, "تسجيل وجبة");
  await fill(p, "اسم الوجبة", "وجبة اختبار");
  await select(p, "الوجبة", "فطور");
  await fill(p, "الأطعمة", "خبز وفاكهة");
  await p.locator("dialog summary").click();
  await fill(p, "البروتين", "6.5");
  await fill(p, "السعرات", "200");
  await fill(p, "ملاحظات", "ملاحظة تجريبية");
  await shot(p, "meal-form");
  await save(p);
  await click(p, "تسجيل الماء");
  await click(p, "250 مل");
  await save(p);
  await click(p, "إضافة ماء");
  await fill(p, "الكمية", "300");
  await save(p);
  await expect(p.getByText("550 مل اليوم")).toBeVisible();
  await click(p, "سجل الماء");
  await expect(p.getByText("550 مل", { exact: true })).toBeVisible();
  await shot(p, "water");
  await click(p, "النوم");
  await click(p, "تسجيل النوم");
  await fill(p, "تاريخ النوم", "2026-04-05");
  await fill(p, "وقت النوم", "23:30");
  await fill(p, "وقت الاستيقاظ", "07:15");
  await fill(p, "ملاحظات", "تجربة");
  await save(p);
  await expect(p.getByText("07:45:00", { exact: true })).toHaveCount(2);
  await shot(p, "sleep");
  await click(p, "النشاط والمشي");
  await click(p, "تسجيل النشاط");
  await fill(p, "نوع النشاط", "مشي تجريبي");
  await fill(p, "المدة", "35");
  await fill(p, "الخطوات", "3000");
  await fill(p, "المسافة", "1.5");
  await select(p, "وحدة المسافة", "ميل");
  await save(p);
  await shot(p, "activity");
  await click(p, "الرئيسية");
  await click(p, "تسجيل التحاليل");
  await select(p, "الفئة", "الدهون");
  await fill(p, "اسم التحليل", "LDL");
  await fill(p, "النتيجة", "<5");
  await fill(p, "الوحدة الأصلية", "mg/dL");
  await fill(p, "النطاق المرجعي", "1–9");
  await save(p);
  await click(p, "الأدوية");
  await click(p, "الحقن");
  await click(p, "تسجيل حقنة تيرزيباتيد");
  await fill(p, "الجرعة الموصوفة", "2.5");
  await fill(p, "الجرعة الفعلية المؤكدة", "1.25");
  await select(p, "موضع الحقن", "البطن");
  await fill(p, "ملاحظات", "تجربة");
  await save(p);
  await click(p, "تسجيل حقنة تيرزيباتيد");
  await fill(p, "الجرعة الموصوفة", "2.5");
  await p.getByRole("switch").click();
  await select(p, "موضع الحقن", "الفخذ");
  await fill(p, "تاريخ التسجيل", "2026-03-30");
  await save(p);
  await expect(p.getByText(/أسبوع 2026/)).toHaveCount(2);
  await shot(p, "injections-weekly");
  await click(p, "الإعدادات");
  await click(p, "ليلي");
  await click(p, "الأدوية");
  await click(p, "الحقن");
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await shot(p, "injections-dark");
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.reload();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.reload();
  await expect(p.getByText("550 مل اليوم")).toBeVisible();
  await expect(p.getByText(/3000 خطوة/)).toBeVisible();
  await expect(p.getByText("07:45:00", { exact: true })).toBeVisible();
  await p.getByText("ملخص نمط الحياة").scrollIntoViewIfNeeded();
  await shot(p, "daily-summary");
  await click(p, "عرض الكل");
  for (const value of [
    "وجبة اختبار",
    "شرب الماء",
    "النوم",
    "مشي تجريبي",
    "LDL",
    "تيرزيباتيد",
  ])
    await expect(
      p.getByRole("button", { name: new RegExp(value) }).first(),
    ).toBeVisible();
  await shot(p, "timeline");
  await click(p, "الإعدادات");
  await click(p, "تصدير نسخة JSON");
  const downloading = p.waitForEvent("download");
  await click(p, "تنزيل الملف");
  const file = await downloading;
  const json = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(json.version).toBe(2);
  expect(Object.keys(json.stores)).toHaveLength(14);
  const stores = json.stores;
  expect(stores.meal_logs[0]).toMatchObject({
    name: "وجبة اختبار",
    proteinG: 6.5,
    calories: 200,
    eatenAt: "2026-04-06T12:00:00.000Z",
  });
  expect(stores.water_logs.map((x: { ml: number }) => x.ml).sort()).toEqual([
    250, 300,
  ]);
  expect(stores.sleep_logs[0]).toMatchObject({
    startAt: "2026-04-05T20:30:00.000Z",
    endAt: "2026-04-06T04:15:00.000Z",
  });
  expect(stores.activity_logs[0]).toMatchObject({
    steps: 3000,
    distance: { value: 1.5, unit: "mi" },
  });
  expect(stores.lab_results[0]).toMatchObject({
    result: "<5",
    unit: "mg/dL",
    range: "1–9",
    testDate: "2026-04-06",
  });
  expect(
    stores.injection_logs.find((x: { confirmed: boolean }) => x.confirmed),
  ).toMatchObject({ actualMg: 1.25, prescribedMg: 2.5 });
  expect(
    stores.injection_logs.find((x: { confirmed: boolean }) => !x.confirmed),
  ).not.toHaveProperty("actualMg");
});
test("lab comparison, edit and confirmed removal in a narrow viewport", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 590 });
  await open(p);
  await click(p, "الصحة");
  await click(p, "التحاليل");
  for (const [date, result] of [
    ["2026-03-30", "<5"],
    ["2026-04-05", "4.00"],
  ] as const) {
    await click(p, "تسجيل التحاليل");
    await select(p, "الفئة", "أخرى");
    await fill(p, "اسم التحليل", "فحص تجريبي");
    await fill(p, "النتيجة", result);
    await fill(p, "الوحدة الأصلية", "U/L");
    await fill(p, "تاريخ التحليل", date);
    await save(p);
  }
  await expect(p.getByText("مقارنة · فحص تجريبي")).toBeVisible();
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot(p, "lab-comparison");
  await p.getByRole("button", { name: /فحص تجريبي.*4.00/ }).click();
  await expect(field(p, "النتيجة")).toHaveValue("4.00");
  await fill(p, "النتيجة", "3.50");
  await save(p);
  await p.getByRole("button", { name: /فحص تجريبي.*3.50/ }).click();
  await click(p, "حذف السجل");
  await click(p, "تأكيد حذف السجل");
  await expect(p.getByText("مقارنة · فحص تجريبي")).toHaveCount(0);
  await expect(p.getByText("<5 U/L")).toBeVisible();
});
test("quick water update and deletion refresh daily total; invalid sleep is blocked", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "إضافة ماء");
  await click(p, "150 مل");
  await save(p);
  await click(p, "سجل الماء");
  await p.getByRole("button", { name: /شرب الماء.*150/ }).click();
  await click(p, "500 مل");
  await save(p);
  await expect(p.getByText("500 مل", { exact: true })).toHaveCount(2);
  await p.getByRole("button", { name: /شرب الماء.*500/ }).click();
  await click(p, "حذف السجل");
  await click(p, "تأكيد حذف السجل");
  await expect(p.getByText("0 مل", { exact: true })).toBeVisible();
  await click(p, "النوم");
  await click(p, "تسجيل النوم");
  await click(p, "حفظ");
  await expect(p.getByRole("alert")).toContainText("النهاية بعد البداية");
});

test("injection edit clears the former actual dose, preserves timestamp and supports removal", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الأدوية");
  await click(p, "الحقن");
  await click(p, "تسجيل حقنة تيرزيباتيد");
  await fill(p, "الجرعة الموصوفة", "2.5");
  await fill(p, "الجرعة الفعلية المؤكدة", "2.5");
  await select(p, "موضع الحقن", "الذراع");
  await fill(p, "وقت التسجيل", "09:30");
  await save(p);
  await p.getByRole("button", { name: /تيرزيباتيد.*09:30/ }).click();
  await p.getByRole("switch").click();
  await save(p);
  await p.reload();
  await click(p, "الأدوية");
  await click(p, "الحقن");
  await p.getByRole("button", { name: /تيرزيباتيد.*09:30.*غير مؤكدة/ }).click();
  await expect(p.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await expect(field(p, "الجرعة الفعلية المؤكدة")).toHaveCount(0);
  await click(p, "حذف السجل");
  await click(p, "تأكيد حذف السجل");
  await expect(p.getByText("لم تُسجّل أي بيانات لهذه الفترة")).toBeVisible();
});

test("the latest measurement is shown once and editing an older entry keeps both records", async ({
  page: p,
}) => {
  await open(p);
  for (const [weight, time] of [
    ["90", "10:30"],
    ["93", "08:30"],
  ] as const) {
    await click(p, "تسجيل الوزن");
    await fill(p, "الوزن", weight);
    await fill(p, "وقت التسجيل", time);
    await save(p);
  }
  const latest = p.locator(".timeline > .row").filter({ hasText: "الوزن" });
  await expect(latest).toHaveCount(1);
  await expect(latest).toContainText("90 kg");
  await latest.click();
  const records = p.locator("dialog .row");
  await expect(records).toHaveCount(2);
  await expect(records.last()).toContainText("93 kg");
  await records.last().click();
  await expect(field(p, "الوزن")).toHaveValue("93");
  await fill(p, "الوزن", "92");
  await save(p);
  await p.reload();
  await expect(latest).toContainText("90 kg");
  await latest.click();
  await expect(records).toHaveCount(2);
  await expect(records.last()).toContainText("92 kg");
});
