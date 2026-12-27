import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const click = (p: Page, name: string) => btn(p, name).click();
const field = (p: Page, name: string) =>
  p.locator('dialog [name="' + name + '"]');
const fill = (p: Page, name: string, value: string) =>
  field(p, name).fill(value);
const save = async (p: Page) => {
  await btn(p, "حفظ").click({ timeout: 3000 });
  await expect(p.getByRole("dialog")).toHaveCount(0);
};
const open = async (p: Page) => {
  await p.goto("/");
  await expect(p.locator(".hero")).toBeVisible();
};
const shot = async (p: Page, name: string) => {
  if (process.env.PC_SHOTS && test.info().project.name === "chromium") {
    await p.evaluate(() => document.fonts.ready.then(() => true));
    await p.screenshot({ path: "review/PC-02A/screenshots/" + name + ".png" });
  }
};
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Riyadh" }).format(
    new Date(),
  );
const yesterday = () =>
  new Date(Date.parse(today()) - 86400000).toISOString().slice(0, 10);
test("onboarding, photo, goals, settings, backup and offline reopening", async ({
  page: p,
  context,
}) => {
  await open(p);
  await click(p, "إعداد PulseCore");
  await click(p, "إعداد الملف الشخصي");
  await fill(p, "الاسم", "اختبار");
  await fill(p, "الطول", "180");
  await fill(p, "الوزن المستهدف", "75");
  await fill(p, "بداية المتابعة", yesterday());
  await field(p, "الصورة الشخصية").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2UAAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await save(p);
  await expect(p.locator(".intro")).toHaveCount(0);
  for (const [date, value] of [
    [yesterday(), "81"],
    [today(), "78"],
  ] as const) {
    await click(p, "تسجيل الوزن");
    await fill(p, "الوزن", value);
    await fill(p, "تاريخ التسجيل", date);
    await save(p);
  }
  await click(p, "الصحة");
  await click(p, "الوزن");
  await expect(p.locator("progress")).toHaveAttribute("value", "50");
  await expect(
    p.locator(".row").filter({ hasText: "مؤشر كتلة الجسم" }),
  ).toContainText("24.1");
  await shot(p, "goals");
  await click(p, "الإعدادات");
  await click(p, "ليلي");
  await click(p, "تخصيص الصفحة الرئيسية");
  await click(p, "خفض ضغط الدم");
  await p.getByRole("switch", { name: "ضغط الدم", exact: true }).click();
  await expect(
    p.getByRole("switch", { name: "ضغط الدم", exact: true }),
  ).toHaveAttribute("aria-checked", "false");
  await p.waitForFunction(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open("PulseCoreDB");
      req.onsuccess = () => resolve(req.result);
    });
    const rows = await new Promise<
      { cards: { key: string; visible: boolean }[] }[]
    >((resolve) => {
      const req = db.transaction("settings").objectStore("settings").getAll();
      req.onsuccess = () => resolve(req.result);
    });
    db.close();
    return rows[0]?.cards.some((c) => c.key === "ضغط الدم" && !c.visible);
  });
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.reload();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await p.reload();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(p.locator(".metric").last()).toContainText("78");
  await expect(p.locator(".hero")).toHaveCount(0);
  await expect(p.locator("h2")).toContainText("اختبار");
  await click(p, "الإعدادات");
  await click(p, "تصدير نسخة JSON");
  await shot(p, "backup");
  const download = p.waitForEvent("download");
  await click(p, "تنزيل الملف");
  const file = await download;
  const json = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(Object.keys(json.stores)).toHaveLength(14);
  expect(json.stores.profile[0].photo.base64).toMatch(/^iVBOR/);
  expect(json.stores.settings[0].cards[0].key).toBe("النبض والوزن");
  expect(json.stores.weight_records).toHaveLength(2);
});
test("pressure, oxygen and pulse create edit delete with confirmation", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "تسجيل الضغط");
  for (const [name, value] of [
    ["الانقباضي", "120"],
    ["الانبساطي", "80"],
    ["النبض", "75"],
    ["الأكسجين", "97"],
  ] as const)
    await fill(p, name, value);
  await field(p, "الذراع").selectOption({ label: "اليمنى" });
  await shot(p, "pressure-form");
  await save(p);
  await expect(p.locator(".reading")).toHaveText("120/80");
  await expect(p.locator(".metric").first()).toContainText("75");
  await shot(p, "dashboard");
  await p.reload();
  await click(p, "الصحة");
  await p.getByRole("button", { name: /120 \/ 80/ }).click();
  await expect(field(p, "الأكسجين")).toHaveValue("97");
  await fill(p, "الانقباضي", "115");
  await save(p);
  await expect(p.locator(".reading")).toHaveText("115/80");
  await p.getByRole("button", { name: /115 \/ 80/ }).click();
  await click(p, "حذف السجل");
  await click(p, "إلغاء");
  await click(p, "حذف السجل");
  await click(p, "تأكيد حذف السجل");
  await expect(p.locator(".reading")).toHaveText("— / —");
});
test("timer persists, edits active start and closes into history", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "نمط الحياة");
  await click(p, "بدء جلسة");
  await fill(p, "تاريخ البداية", yesterday());
  await save(p);
  await p.reload();
  await click(p, "نمط الحياة");
  await expect(p.locator(".dial")).not.toHaveText("00:00:00");
  await shot(p, "active-timer");
  await click(p, "تعديل أوقات الجلسة");
  await fill(p, "وقت البداية", "09:00");
  await save(p);
  await click(p, "إنهاء الجلسة");
  await save(p);
  await expect(p.locator(".dial")).toHaveText("00:00:00");
  await expect(p.getByText(/النهاية ·/)).toBeVisible();
});
test("multiple doses, revision and archival preserve historical prescription", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الأدوية");
  await click(p, "إضافة دواء");
  await fill(p, "اسم الدواء", "دواء تجريبي");
  await fill(p, "الجرعة الموصوفة", "أ");
  await fill(p, "تاريخ بدء الوصفة", yesterday());
  await fill(p, "وقت بدء الوصفة", "00:00");
  await fill(p, "موعد 1", "08:00");
  await click(p, "+ إضافة موعد");
  await fill(p, "موعد 2", "20:00");
  await save(p);
  await expect(p.getByText("لم تُسجّل بعد")).toHaveCount(2);
  await p.getByLabel("تاريخ الجرعات").fill(yesterday());
  await btn(p, "فاتت الجرعة").first().click();
  await expect(p.locator("dialog")).toBeVisible();
  await save(p);
  await shot(p, "medication-schedule");
  await click(p, "أدويتي");
  await p
    .locator("main")
    .getByRole("button", { name: /دواء تجريبي/ })
    .click();
  await click(p, "تغيير الوصفة");
  await fill(p, "الجرعة الموصوفة", "ب");
  await save(p);
  await expect(p.getByText(/أ · يوميًا/).last()).toBeVisible();
  await p.getByRole("button", { name: /فاتت الجرعة/ }).click();
  await click(p, "تم التناول");
  await save(p);
  await expect(p.getByText(/أ · .*التناول/)).toBeVisible();
  await click(p, "تغيير الوصفة");
  await click(p, "أرشفة الدواء");
  await click(p, "تأكيد أرشفة الدواء");
  await expect(
    p
      .locator("main")
      .getByRole("button", { name: /دواء تجريبي/ })
      .first(),
  ).toBeVisible();
  await click(p, "السجل");
  await expect(p.getByText(/أ · .*التناول/)).toBeVisible();
});
test("legacy preferences migrate once, partial profile and weight edits survive reload", async ({
  page: p,
}) => {
  await p.addInitScript(() =>
    localStorage.setItem(
      "pulse.preferences",
      JSON.stringify({ theme: "ليلي", unit: "lb", started: true }),
    ),
  );
  await open(p);
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await click(p, "الملف الشخصي");
  await click(p, "تعديل الملف");
  await fill(p, "الطول", "168");
  await save(p);
  await click(p, "تعديل الملف");
  await fill(p, "الاسم", "اختبار");
  await save(p);
  await click(p, "الرئيسية");
  await click(p, "تسجيل الوزن");
  await expect(field(p, "وحدة الوزن")).toHaveValue("lb");
  await fill(p, "الوزن", "160");
  await fill(p, "محيط الخصر", "80");
  await save(p);
  await click(p, "الصحة");
  await click(p, "الوزن");
  await p.getByRole("button", { name: /160 lb/ }).click();
  await fill(p, "الوزن", "159");
  await save(p);
  await click(p, "الإعدادات");
  await click(p, "نهاري");
  await expect(p.getByText("تم حفظ التفضيلات على هذا الجهاز")).toBeAttached();
  await p.reload();
  await expect(p.locator(".metric").last()).toContainText("159");
  await expect(p.locator("html")).toHaveAttribute("data-theme", "light");
  await click(p, "الصحة");
  await click(p, "الوزن");
  await p.getByRole("button", { name: /159 lb/ }).click();
  await expect(field(p, "محيط الخصر")).toHaveValue("80");
  await click(p, "حذف السجل");
  await click(p, "تأكيد حذف السجل");
  await expect(
    p.getByText("ستظهر القياسات هنا لتعديلها ومقارنتها"),
  ).toBeVisible();
});

test("future missed actions stay disabled in schedule and dose form until the slot", async ({
  page: p,
}) => {
  const now = new Date("2026-04-06T06:59:00Z");
  await p.clock.install({ time: now });
  await open(p);
  await click(p, "الأدوية");
  await click(p, "إضافة دواء");
  await fill(p, "اسم الدواء", "اختبار الفترة");
  await fill(p, "الجرعة الموصوفة", "أ");
  await fill(p, "موعد 1", "10:00");
  await save(p);
  await expect(btn(p, "فاتت الجرعة")).toBeDisabled();
  await click(p, "تم التناول");
  const missed = p
    .locator("dialog")
    .getByRole("button", { name: "فاتت الجرعة" });
  await expect(missed).toBeDisabled();
  await p.clock.fastForward(61000);
  await expect(missed).toBeEnabled();
  await missed.click();
  await save(p);
  await expect(p.getByText("فاتت الجرعة")).toBeVisible();
});

test("historical schedule respects prescription changes, archive and logged slots", async ({
  page: p,
}) => {
  await p.clock.setFixedTime(new Date("2026-04-06T12:00:00Z"));
  await open(p);
  await click(p, "الأدوية");
  await click(p, "إضافة دواء");
  await fill(p, "اسم الدواء", "اختبار التاريخ");
  await fill(p, "الجرعة الموصوفة", "الأولى");
  await fill(p, "تاريخ بدء الوصفة", "2026-04-03");
  await fill(p, "وقت بدء الوصفة", "09:00");
  await fill(p, "موعد 1", "08:00");
  await click(p, "+ إضافة موعد");
  await fill(p, "موعد 2", "10:00");
  await save(p);
  await click(p, "أدويتي");
  await p
    .locator("main")
    .getByRole("button", { name: /اختبار التاريخ/ })
    .click();
  await click(p, "تغيير الوصفة");
  await fill(p, "الجرعة الموصوفة", "الثانية");
  await fill(p, "تاريخ بدء الوصفة", "2026-04-04");
  await fill(p, "وقت بدء الوصفة", "09:00");
  await fill(p, "موعد 2", "16:00");
  await save(p);
  await click(p, "تغيير الوصفة");
  await click(p, "أرشفة الدواء");
  await click(p, "تأكيد أرشفة الدواء");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await click(p, "اليوم");
  const input = p.getByLabel("تاريخ الجرعات");
  await input.fill("2026-04-02");
  await expect(p.getByText("لم تُسجّل بعد")).toHaveCount(0);
  await input.fill("2026-04-03");
  await expect(p.getByText("لم تُسجّل بعد")).toHaveCount(1);
  await expect(p.getByText(/الأولى · 10:00/)).toBeVisible();
  await input.fill("2026-04-04");
  await expect(p.getByText(/الأولى · 08:00/)).toBeVisible();
  await expect(p.getByText(/الثانية · 16:00/)).toBeVisible();
  await btn(p, "فاتت الجرعة").first().click();
  await save(p);
  await expect(btn(p, "فاتت الجرعة")).toHaveCount(1);
  await p.reload();
  await click(p, "الأدوية");
  await input.fill("2026-04-04");
  await expect(btn(p, "فاتت الجرعة")).toHaveCount(1);
  await click(p, "السجل");
  await expect(
    p.getByRole("button", {
      name: /اختبار التاريخ.*الأولى.*08:00.*فاتت الجرعة/,
    }),
  ).toBeVisible();
});

test("remove one profile value and photo, keep other fields after reopening", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "الملف الشخصي");
  await click(p, "تعديل الملف");
  await fill(p, "الاسم", "اختبار");
  await fill(p, "الطول", "175");
  await fill(p, "الوزن المستهدف", "70");
  await field(p, "الصورة الشخصية").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2UAAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await save(p);
  await click(p, "تعديل الملف");
  await fill(p, "الوزن المستهدف", "");
  await save(p);
  await expect(p.locator("img.avatar").first()).toBeVisible();
  await click(p, "تعديل الملف");
  await p.getByRole("switch", { name: "إزالة الصورة الشخصية" }).click();
  await save(p);
  await p.reload();
  await click(p, "الملف الشخصي");
  await click(p, "تعديل الملف");
  await expect(field(p, "الاسم")).toHaveValue("اختبار");
  await expect(field(p, "الطول")).toHaveValue("175");
  await expect(field(p, "الوزن المستهدف")).toHaveValue("");
  await expect(
    p.getByRole("switch", { name: "إزالة الصورة الشخصية" }),
  ).toHaveCount(0);
  await expect(p.locator("img.avatar")).toHaveCount(0);
});
