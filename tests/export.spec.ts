import { test, expect, type Page } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const click = (p: Page, name: string) => button(p, name).click();
const input = (p: Page, name: string) =>
  p.locator('dialog [name="' + name + '"]');
const save = async (p: Page) => {
  await click(p, "حفظ");
  await expect(p.locator("dialog")).toHaveCount(0);
};
async function open(p: Page) {
  await p.clock.setFixedTime(new Date("2026-04-06T12:00:00Z"));
  await p.goto("/");
  await expect(p.locator(".hero")).toBeVisible();
}
async function file(p: Page, name: string) {
  const download = p.waitForEvent("download");
  await click(p, name);
  const result = await download;
  return readFile(await result.path());
}
test("offline Arabic PDF and Markdown from actual synthetic records", async ({
  page: p,
  context,
}) => {
  await open(p);
  await click(p, "الملف الشخصي");
  await click(p, "تعديل الملف");
  await input(p, "الاسم").fill("هوية اختبار");
  await input(p, "الطول").fill("175");
  await save(p);
  await click(p, "الرئيسية");
  for (const [date, weight] of [
    ["2026-04-04", "80"],
    ["2026-04-06", "79"],
  ] as const) {
    await click(p, "تسجيل الوزن");
    await input(p, "الوزن").fill(weight);
    await input(p, "تاريخ التسجيل").fill(date);
    await save(p);
  }
  await click(p, "تسجيل الضغط");
  await input(p, "الانقباضي").fill("118");
  await input(p, "الانبساطي").fill("76");
  await input(p, "النبض").fill("72");
  await input(p, "الذراع").selectOption({ label: "اليسرى" });
  await save(p);
  await click(p, "تسجيل وجبة");
  await p.getByRole("switch", { name: "مشروب غير الماء" }).click();
  await input(p, "اسم المشروب").fill("شاي");
  await input(p, "المكونات").fill("نعناع");
  await save(p);
  await click(p, "تسجيل التحاليل");
  await input(p, "الفئة").selectOption({ label: "أخرى" });
  await input(p, "اسم التحليل").fill("فحص تجريبي");
  await input(p, "النتيجة").fill("سلبي");
  await p.getByRole("switch", { name: "نتيجة بلا وحدة" }).click();
  await save(p);
  await click(p, "تسجيل الماء");
  await click(p, "250 مل");
  await save(p);
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.reload();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.reload();
  await click(p, "التقارير");
  await click(p, "معاينة التقرير");
  await expect(p.locator(".report")).toContainText("118/76 mmHg");
  await expect(p.locator(".report")).toContainText("شاي");
  await expect(p.locator(".report")).not.toContainText("هوية اختبار");
  await expect(p.locator(".report .chart")).toHaveCount(1);
  await p.clock.setFixedTime(new Date("2026-04-09T12:00:00Z"));
  const md = await file(p, "Markdown");
  expect(md.toString()).toContain("تاريخ إنشاء التقرير · 2026-04-09");
  expect(md.toString()).toContain("فترة التقرير · 2026-03-31 – 2026-04-06");
  expect(md.toString()).toContain("2026-04-06 | أخرى · فحص تجريبي · سلبي");
  expect(md.toString()).not.toMatch(/هوية اختبار|undefined/);
  await p.evaluate(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const draw = proto.fillText;
    const labels: string[] = [];
    document.body.dataset.labels = "[]";
    proto.fillText = function (value, x, y, maxWidth) {
      labels.push(value);
      document.body.dataset.labels = JSON.stringify(labels);
      draw.call(this, value, x, y, maxWidth);
    };
  });
  const pdf = await file(p, "PDF");
  const labels = JSON.parse(
    (await p.locator("body").getAttribute("data-labels"))!,
  );
  expect(labels).toContain("2026-04-04");
  expect(labels).toContain("2026-04-06");
  expect(labels.join("").replace(/[\u2066\u2069]/g, "")).toContain(
    "تاريخ إنشاء التقرير · 2026-04-09",
  );
  expect(pdf.subarray(0, 8).toString()).toEqual("%PDF-1.4");
  expect(pdf.length).toBeGreaterThan(10000);
  if (process.env.PC_SAMPLES && test.info().project.name === "chromium") {
    await writeFile("review/PC-02B/final/sample.pdf", pdf);
    await writeFile("review/PC-02B/final/sample.md", md);
  }
  await p.getByRole("switch", { name: "إزالة بيانات الهوية" }).click();
  await expect(p.locator(".report")).toContainText("هوية اختبار");
  await p.getByLabel("نوع التقرير").selectOption({ label: "تقرير الوزن" });
  await click(p, "معاينة التقرير");
  await expect(p.locator(".report")).not.toContainText("118/76");
  await p.getByRole("switch", { name: "مقارنة بالفترة السابقة" }).click();
  await p.getByLabel("نوع المقارنة").selectOption({ label: "شهر بشهر" });
  await expect(p.locator(".report")).toContainText("2026-03-01");
});
test("encrypted download, wrong password, preview cancellation and confirmed restore", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "تسجيل الماء");
  await click(p, "250 مل");
  await save(p);
  await click(p, "الإعدادات");
  await click(p, "تصدير نسخة JSON");
  await p.getByRole("switch", { name: "تشفير النسخة بكلمة مرور" }).click();
  const password = "synthetic-password";
  for (const field of await p.locator('dialog input[type="password"]').all())
    await field.fill(password);
  const content = await file(p, "تنزيل الملف");
  expect(JSON.parse(content.toString()).format).toBe("PulseCore-encrypted");
  await click(p, "الرئيسية");
  await click(p, "تسجيل الماء");
  await click(p, "500 مل");
  await save(p);
  await click(p, "الإعدادات");
  const restore = async () => {
    await click(p, "استعادة نسخة");
    await p.locator('dialog input[type="file"]').setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: content,
    });
  };
  await restore();
  await p.locator('dialog input[type="password"]').fill("wrong");
  await click(p, "فحص النسخة");
  await expect(p.getByRole("alert")).toContainText("كلمة المرور غير صحيحة");
  await p.locator('dialog input[type="password"]').fill(password);
  await click(p, "فحص النسخة");
  await expect(p.locator("dialog")).toContainText("الماء · 1");
  await click(p, "إلغاء");
  await click(p, "الرئيسية");
  await expect(p.getByText("750 مل اليوم")).toBeVisible();
  await click(p, "الإعدادات");
  await restore();
  await p.locator('dialog input[type="password"]').fill(password);
  await click(p, "فحص النسخة");
  await click(p, "تأكيد استبدال البيانات");
  await expect(p.getByText("250 مل اليوم")).toBeVisible();
  await p.reload();
  await expect(p.getByText("250 مل اليوم")).toBeVisible();
});
test("download fallback and copy use the same report", async ({ page: p }) => {
  await p.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    });
  });
  await open(p);
  await click(p, "التقارير");
  await click(p, "نسخ الملخص");
  await expect(p.getByText("نُسخ الملخص إلى الحافظة")).toBeVisible();
  const md = await file(p, "مشاركة");
  expect(md.toString()).toEqual(
    await p.locator("body").getAttribute("data-copied"),
  );
  expect(md.toString()).toContain("لا توجد سجلات");
});

test("multi-page PDF, custom comparisons and share API payload", async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => {
        document.body.dataset.shared = data.text;
      },
    });
  });
  await open(p);
  await p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("PulseCoreDB");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("water_logs", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore("water_logs");
      for (let i = 0; i < 58; i++) {
        const timestamp = new Date(
          Date.parse("2026-04-06T08:00:00Z") - i * 3600000,
        ).toISOString();
        store.add({
          id: crypto.randomUUID(),
          createdAt: timestamp,
          updatedAt: timestamp,
          drankAt: timestamp,
          ml: 100,
        });
      }
    });
    db.close();
  });
  await p.reload();
  await expect(p.locator(".hero")).toBeVisible();
  await click(p, "التقارير");
  await p
    .getByLabel("نوع التقرير")
    .selectOption({ label: "تقرير الصيام والتغذية" });
  await p.getByRole("switch", { name: "مقارنة بالفترة السابقة" }).click();
  await p.getByLabel("نوع المقارنة").selectOption({ label: "فترتان مخصصتان" });
  const dates = p.locator('main input[type="date"]');
  await dates.nth(0).fill("2026-04-05");
  await dates.nth(2).fill("2026-04-03");
  await dates.nth(3).fill("2026-04-04");
  await click(p, "معاينة التقرير");
  await expect(p.locator(".report")).toContainText("الفرق");
  await click(p, "مشاركة");
  await expect(p.locator("body")).toHaveAttribute(
    "data-shared",
    /إجمالي الماء/,
  );
  const pdf = await file(p, "PDF");
  expect(pdf.toString("latin1")).toMatch(/\/Count [2-9]/);
  if (process.env.PC_SAMPLES && test.info().project.name === "chromium")
    await writeFile("review/PC-02B/final/multipage.pdf", pdf);
});

test("plain backup restores an actual local photo and settings after replacement", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الملف الشخصي");
  await click(p, "تعديل الملف");
  await input(p, "الاسم").fill("ملف تجريبي");
  await input(p, "الصورة الشخصية").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2UAAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await save(p);
  await click(p, "الإعدادات");
  await click(p, "ليلي");
  await expect(p.getByText("تم حفظ التفضيلات على هذا الجهاز")).toBeAttached();
  await click(p, "تصدير نسخة JSON");
  const plain = await file(p, "تنزيل الملف");
  await click(p, "نهاري");
  await click(p, "الملف الشخصي");
  await click(p, "تعديل الملف");
  await p.getByRole("switch", { name: "إزالة الصورة الشخصية" }).click();
  await save(p);
  await expect(p.locator("img.avatar")).toHaveCount(0);
  await click(p, "الإعدادات");
  await click(p, "استعادة نسخة");
  await p.locator('dialog input[type="file"]').setInputFiles({
    name: "copy.json",
    mimeType: "application/json",
    buffer: plain,
  });
  await click(p, "فحص النسخة");
  await expect(p.locator("dialog")).toContainText("الملف الشخصي · 1");
  await click(p, "تأكيد استبدال البيانات");
  await expect(p.locator("dialog")).toHaveCount(0);
  await p.reload();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(p.locator("img.avatar").first()).toBeVisible();
  await expect(p.locator("h2")).toContainText("ملف تجريبي");
});

test("V1 preview warns before replacing the six newer stores and cancel preserves current data", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "تسجيل الماء");
  await click(p, "250 مل");
  await save(p);
  await click(p, "الإعدادات");
  await click(p, "استعادة نسخة");
  const stores = Object.fromEntries(
    [
      "profile",
      "settings",
      "blood_pressure_records",
      "weight_records",
      "medications",
      "medication_logs",
      "medication_changes",
      "fasting_sessions",
    ].map((name) => [name, []]),
  );
  const file = JSON.stringify({
    database: "PulseCoreDB",
    version: 1,
    exportedAt: "2026-04-02T12:00:00.000Z",
    stores,
  });
  await p
    .locator('dialog input[type="file"]')
    .setInputFiles({
      name: "legacy.json",
      mimeType: "application/json",
      buffer: Buffer.from(file),
    });
  await click(p, "فحص النسخة");
  await expect(p.locator("dialog")).toContainText("تُفرّغ المتاجر الستة الأحدث");
  await expect(button(p, "تأكيد استبدال البيانات")).toBeVisible();
  await click(p, "إلغاء");
  await click(p, "الرئيسية");
  await expect(p.getByText("250 مل اليوم")).toBeVisible();
});
