import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const click = (p: Page, name: string) => button(p, name).click();
const input = (p: Page, name: string) =>
  p.locator('dialog [name="' + name + '"]');
async function open(p: Page) {
  await p.clock.setFixedTime(new Date("2026-04-06T12:00:00Z"));
  await p.goto("/");
  await expect(p.locator(".hero")).toBeVisible();
}
async function shot(p: Page, name: string) {
  if (process.env.PC_MAINT_SHOTS && test.info().project.name === "chromium") {
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({
      path: "review/1.0.1/screenshots/" + name + ".png",
      animations: "disabled",
    });
  }
}
async function save(p: Page) {
  await click(p, "حفظ");
  await expect(p.locator("dialog")).toHaveCount(0);
}
test("pressure direction, deliberate arm choice and general versus arm averages", async ({
  page: p,
}) => {
  await open(p);
  const field = (name: string) => input(p, name);
  const fill = async (sys: string, dia: string, time: string) => {
    await field("الانقباضي").fill(sys);
    await field("الانبساطي").fill(dia);
    await field("النبض").fill("72");
    await field("وقت التسجيل").fill(time);
  };
  await click(p, "تسجيل الضغط");
  await fill("120", "80", "10:00");
  await field("الذراع").selectOption({ label: "اليمنى" });
  await save(p);
  await click(p, "تسجيل الضغط");
  await fill("80", "80", "11:00");
  await click(p, "حفظ");
  await expect(field("الانقباضي")).toHaveAttribute("aria-invalid", "true");
  await expect(p.locator("#error-systolic")).toContainText("أعلى");
  await shot(p, "pressure-error");
  await field("الانقباضي").fill("140");
  await field("النبض").fill("0");
  await click(p, "حفظ");
  await expect(p.locator("#error-pulse")).toContainText("أكبر من صفر");
  await field("النبض").fill("5000");
  await click(p, "حفظ");
  await expect(p.locator("#error-pulse")).toContainText("300");
  await expect(field("النبض")).toHaveAttribute("aria-invalid", "true");
  await field("النبض").fill("72");
  await expect(field("الذراع")).toHaveValue("");
  await shot(p, "arm-option");
  await click(p, "استخدام آخر ذراع · اليمنى");
  await expect(field("الذراع")).toHaveValue("اليمنى");
  await field("الذراع").selectOption("");
  await save(p);
  await expect(p.locator(".reading")).toHaveText("140/80");
  await expect(p.locator(".reading")).toHaveCSS("direction", "ltr");
  await expect(p.locator(".hero")).toContainText("الذراع غير محددة");
  await shot(p, "dashboard");
  await click(p, "الصحة");
  const row = (text: string) => p.locator(".row").filter({ hasText: text });
  await expect(row("متوسط الضغط")).toContainText("130 / 80 mmHg");
  await expect(
    row("الذراع اليمنى").filter({ hasText: "120 / 80 mmHg" }).first(),
  ).toBeVisible();
  await expect(row("الذراع اليسرى")).toContainText("—");
  await expect(row("متوسط الضغط").locator("bdi")).toHaveCSS("direction", "ltr");
  const record = p.getByRole("button", { name: /140 \/ 80/ });
  await expect(record.locator("bdi")).toHaveCSS("direction", "ltr");
  await record.scrollIntoViewIfNeeded();
  await shot(p, "averages-history");
  await record.click();
  await expect(field("الذراع")).toHaveValue("");
  await field("النبض").fill("5000");
  await click(p, "حفظ");
  await expect(p.locator("#error-pulse")).toContainText("300");
  await field("النبض").fill("72");
  await field("الانبساطي").fill("145");
  await click(p, "حفظ");
  await expect(p.locator("#error-systolic")).toBeVisible();
  await click(p, "إغلاق");
  await click(p, "التقارير");
  await expect(
    p.getByRole("switch", { name: "إخفاء الاسم وتاريخ الميلاد" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(p.getByText(/PulseCore أداة تسجيل شخصية/)).toContainText(
    "غير مشفّرة",
  );
  await click(p, "معاينة التقرير");
  const reading = p
    .locator(".report-row bdi")
    .filter({ hasText: "140/80 mmHg" });
  await expect(reading).toHaveCSS("direction", "ltr");
  await expect(p.locator(".report")).toContainText("الذراع غير محددة");
  await reading.scrollIntoViewIfNeeded();
  await shot(p, "report");
  const download = p.waitForEvent("download");
  await click(p, "Markdown");
  const md = await (await download).path();
  expect(await readFile(md, "utf8")).toContain("140/80 mmHg");
});
for (const outcome of ["denied", "error"]) {
  test(
    "storage persistence " + outcome + " permits local writes and reopening",
    async ({ page: p }) => {
      await p.addInitScript((result) => {
        Object.defineProperty(navigator.storage, "persisted", {
          value: async () => false,
        });
        Object.defineProperty(navigator.storage, "persist", {
          value: async () => {
            document.documentElement.dataset.requested = "yes";
            if (result === "error") throw new Error("synthetic error");
            return false;
          },
        });
      }, outcome);
      await open(p);
      await expect(p.locator("html")).toHaveAttribute("data-requested", "yes");
      await click(p, "تسجيل الماء");
      await click(p, "250 مل");
      await save(p);
      await p.reload();
      await expect(p.getByText("250 مل اليوم")).toBeVisible();
    },
  );
}
test("Arabic backup guidance, local file name and restoration of unspecified arm", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "تسجيل الضغط");
  for (const [key, value] of [
    ["الانقباضي", "118"],
    ["الانبساطي", "76"],
    ["النبض", "73"],
  ] as const)
    await input(p, key).fill(value);
  await save(p);
  await click(p, "الإعدادات");
  const alert = p.getByText(/مسح بيانات الموقع/);
  await expect(alert).toBeVisible();
  await alert.scrollIntoViewIfNeeded();
  await shot(p, "storage");
  await click(p, "تصدير نسخة JSON");
  await expect(p.getByText(/مشاركة ← حفظ في الملفات/)).toBeVisible();
  await shot(p, "backup");
  const dl = p.waitForEvent("download");
  await click(p, "تنزيل الملف");
  const backup = await (await dl).path();
  await click(p, "استعادة نسخة");
  await expect(p.getByText("اختيار ملف النسخة")).toBeVisible();
  await p.locator("dialog input[type=file]").setInputFiles({
    name: "نسخة-تجريبية.json",
    mimeType: "application/json",
    buffer: await readFile(backup),
  });
  await expect(p.getByText("نسخة-تجريبية.json")).toBeVisible();
  await shot(p, "restore-file");
  await click(p, "فحص النسخة");
  await expect(p.getByText(/التطبيق 1.0.1/)).toBeVisible();
  await click(p, "تأكيد استبدال البيانات");
  await expect(p.locator(".hero")).toContainText("الذراع غير محددة");
});
for (const theme of ["light", "dark"] as const) {
  test("narrow date and time controls " + theme, async ({ page: p }) => {
    await p.setViewportSize({ width: 320, height: 568 });
    await p.emulateMedia({ colorScheme: theme });
    await open(p);
    for (const [openForm, name] of [
      ["تسجيل الدواء", "موعد 1"],
      ["تسجيل التحاليل", "تاريخ التحليل"],
    ] as const) {
      await click(p, openForm);
      const control = input(p, name);
      await control.focus();
      await expect(control).toBeFocused();
      await expect(control).toHaveCSS("margin-top", "5px");
      await expect(control).toHaveCSS("padding-left", "12px");
      await expect(control).toHaveCSS("padding-right", "12px");
      expect(
        await p
          .locator("dialog")
          .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      ).toBe(true);
      await shot(p, theme + "-" + (name === "موعد 1" ? "time" : "date"));
      await p.keyboard.press("Escape");
      await expect(p.locator("dialog")).toHaveCount(0);
    }
  });
}
