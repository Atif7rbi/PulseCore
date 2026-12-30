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
      path: "review/1.0.6/screenshots/" + name + ".png",
      animations: "disabled",
    });
  }
}
async function save(p: Page) {
  await click(p, "حفظ");
  await expect(p.locator("dialog")).toHaveCount(0);
}
async function checkDateTime(
  p: Page,
  label: string,
  date: string,
  time: string,
) {
  const fields = [input(p, "تاريخ " + label), input(p, "وقت " + label)];
  await expect(fields[0]!).toHaveValue(date);
  await expect(fields[1]!).toHaveValue(time);
  await p.setViewportSize({ width: 390, height: 465 });
  for (const field of fields) {
    await field.focus();
    await expect(field).toBeFocused();
    await expect(field).toHaveCSS("height", "48px");
    await expect(field).toHaveCSS("margin-top", "5px");
    await expect(field).toHaveCSS("padding-inline-start", "12px");
    await expect(field).toHaveCSS("padding-inline-end", "12px");
    await expect
      .poll(() =>
        field.evaluate((node) => {
          const rect = node.getBoundingClientRect();
          const dialog = node.closest("dialog")!;
          const header = dialog
            .querySelector("header")!
            .getBoundingClientRect();
          const save = dialog.querySelector(".save")!.getBoundingClientRect();
          return (
            rect.left >= 0 &&
            rect.right <= innerWidth &&
            rect.top >= header.bottom &&
            rect.bottom <= save.top &&
            dialog.scrollWidth <= dialog.clientWidth + 1
          );
        }),
      )
      .toBe(true);
  }
  await p.setViewportSize({ width: 390, height: 844 });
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
  await expect(p.locator("#error-pulse")).toContainText("20");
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
  await expect(p.getByText(/التطبيق 1.0.6/)).toBeVisible();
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
test("pressure and weight forms retain their dates, optional details and compact save control", async ({
  page: p,
}) => {
  await open(p);
  for (const kind of ["الضغط", "الوزن"]) {
    await click(p, "تسجيل " + kind);
    if (kind === "الضغط") {
      await input(p, "الانقباضي").fill("135");
      await input(p, "الانبساطي").fill("59");
      await input(p, "النبض").fill("72");
      const details = p.locator("dialog details.measurement-details");
      await expect(details).not.toHaveAttribute("open", "");
      await details.locator("summary").click();
      await input(p, "ظروف القياس").fill("اختبار");
      await input(p, "ملاحظات").fill("تفاصيل محفوظة");
      await details.locator("summary").click();
      await details.locator("summary").click();
      await expect(input(p, "ملاحظات")).toHaveValue("تفاصيل محفوظة");
      await details.locator("summary").click();
    } else await input(p, "الوزن").fill("95");
    await input(p, "تاريخ التسجيل").fill("2026-04-05");
    await input(p, "وقت التسجيل").fill("12:34");
    for (const width of [320, 375, 390, 414, 430]) {
      await p.setViewportSize({ width, height: 844 });
      const pair = p.locator("dialog .date-time");
      const [date, time] = await pair
        .locator("input")
        .evaluateAll((nodes) =>
          nodes.map((n) => n.getBoundingClientRect().toJSON()),
        );
      const bounds = await pair.boundingBox();
      expect(date.x).toBeGreaterThanOrEqual(bounds!.x - 1);
      expect(time.x).toBeGreaterThanOrEqual(bounds!.x - 1);
      expect(Math.max(date.right, time.right)).toBeLessThanOrEqual(
        bounds!.x + bounds!.width + 1,
      );
      expect(Math.abs(date.width - time.width)).toBeLessThan(1);
      expect(
        width < 414 ? time.top - date.bottom : date.left - time.right,
      ).toBeGreaterThanOrEqual(10);
      expect(
        await p
          .locator("dialog")
          .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      ).toBe(true);
      await expect(p.locator("dialog .save")).toHaveCSS("height", "44px");
      if (width === 390) {
        const label = kind === "الضغط" ? "pressure" : "weight";
        await pair.scrollIntoViewIfNeeded();
        await shot(p, label + "-full");
        await p.setViewportSize({ width, height: 465 });
        await input(p, "وقت التسجيل").focus();
        await expect(input(p, "وقت التسجيل")).toBeFocused();
        await shot(p, label + "-keyboard-viewport");
        await p.setViewportSize({ width, height: 844 });
      }
    }
    await save(p);
    if (kind === "الضغط") {
      await expect(p.locator(".hero .pressure-badge")).toHaveText("مرتفع");
      await click(p, "الصحة");
      await p.getByRole("button", { name: /135 \/ 59/ }).click();
      await expect(
        p.locator("dialog details.measurement-details"),
      ).toHaveAttribute("open", "");
      await expect(input(p, "ظروف القياس")).toHaveValue("اختبار");
      await expect(input(p, "ملاحظات")).toHaveValue("تفاصيل محفوظة");
    } else {
      await click(p, "الصحة");
      await click(p, "الوزن");
      await p.getByRole("button", { name: /95 kg/ }).click();
    }
    await checkDateTime(p, "التسجيل", "2026-04-05", "12:34");
    await input(p, "تاريخ التسجيل").fill("2026-04-06");
    await input(p, "وقت التسجيل").fill("09:15");
    await save(p);
    await p
      .getByRole("button", { name: kind === "الضغط" ? /135 \/ 59/ : /95 kg/ })
      .click();
    await expect(input(p, "تاريخ التسجيل")).toHaveValue("2026-04-06");
    await expect(input(p, "وقت التسجيل")).toHaveValue("09:15");
    await click(p, "إغلاق");
    await click(p, "الرئيسية");
  }
});
test("initial weight is one measurement and subsequent profile edits keep history", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "إعداد PulseCore");
  await click(p, "إعداد الملف الشخصي");
  await p.clock.setFixedTime(new Date("2026-04-06T12:00:15Z"));
  await input(p, "وزن البداية").fill("100");
  await input(p, "الوزن المستهدف").fill("80");
  await save(p);
  await p.clock.setFixedTime(new Date("2026-04-06T12:00:30Z"));
  await click(p, "تسجيل الوزن");
  await input(p, "الوزن").fill("95");
  await save(p);
  await click(p, "الملف الشخصي");
  await expect(p.locator(".goal-ring")).toContainText("25%");
  await expect(p.locator(".goal-values")).toContainText("-5 kg · -5%");
  await expect(p.locator(".goal-values")).toContainText("15 kg");
  await shot(p, "weight-goal");
  await click(p, "تعديل الملف");
  await expect(input(p, "وزن البداية")).toBeDisabled();
  await expect(input(p, "وزن البداية")).toHaveValue("100 kg");
  await input(p, "الاسم").fill("اختبار");
  await save(p);
  await click(p, "الصحة");
  await click(p, "الوزن");
  await expect(
    p.locator("button.row").filter({ hasText: /\d+ kg/ }),
  ).toHaveCount(2);
});
test("reset requires confirmation, allows backup and clears a second open window", async ({
  page: p,
  context,
}) => {
  await open(p);
  await click(p, "تسجيل الماء");
  await click(p, "250 مل");
  await save(p);
  await click(p, "الملف الشخصي");
  await click(p, "تعديل الملف");
  await input(p, "الاسم").fill("تجريبي");
  await save(p);
  const remove = "حذف الملف الشخصي وجميع البيانات المحلية";
  await click(p, remove);
  await shot(p, "delete-confirmation");
  await click(p, "إلغاء");
  await expect(p.locator("main")).toContainText("تجريبي");
  await click(p, remove);
  await click(p, "تصدير نسخة JSON قبل الحذف");
  const dl = p.waitForEvent("download");
  await click(p, "تنزيل الملف");
  expect(
    JSON.parse(await readFile(await (await dl).path(), "utf8")).stores
      .water_logs,
  ).toHaveLength(1);
  await expect(p.locator("dialog")).toHaveCount(0);
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator(".hero")).toBeVisible();
  await expect(other.locator("main")).toContainText("تجريبي");
  await click(other, "تسجيل الوزن");
  await click(p, remove);
  await click(p, "تأكيد حذف جميع البيانات");
  for (const tab of [p, other]) {
    await expect(tab.locator(".intro")).toBeVisible();
    await expect(tab.locator("dialog")).toHaveCount(0);
    await tab.reload();
    await expect(tab.locator(".intro")).toBeVisible();
    const counts = await tab.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open("PulseCoreDB");
        r.onsuccess = () => resolve(r.result);
      });
      const counts = await Promise.all(
        Array.from(
          db.objectStoreNames,
          (k) =>
            new Promise<number>((resolve) => {
              const r = db.transaction(k).objectStore(k).count();
              r.onsuccess = () => resolve(r.result);
            }),
        ),
      );
      db.close();
      return counts;
    });
    expect(counts).toEqual(Array(14).fill(0));
    expect(
      await tab.evaluate(() =>
        Object.keys(localStorage).filter((x) => x.startsWith("pulse.")),
      ),
    ).toEqual([]);
  }
});

test("fasting: correct 22:00 to 20:00 in place and hide guidance outside the session", async ({
  page: p,
}) => {
  const context = p.locator(".fasting-context");
  const idle = async () => {
    await expect(p.getByText("لا توجد جلسة نشطة")).toBeVisible();
    await expect(button(p, "بدء الصيام")).toBeVisible();
    await expect(button(p, "تعديل البداية")).toHaveCount(0);
    await expect(context).toHaveCount(0);
  };
  const sessions = () =>
    p.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("PulseCoreDB");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise<
          { id: string; startAt: string; endAt?: string }[]
        >((resolve, reject) => {
          const request = db
            .transaction("fasting_sessions")
            .objectStore("fasting_sessions")
            .getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      } finally {
        db.close();
      }
    });

  await p.clock.setFixedTime(new Date("2026-04-06T20:30:00Z"));
  await p.goto("/");
  await idle();
  await click(p, "نمط الحياة");
  await idle();
  await click(p, "الرئيسية");
  await click(p, "بدء الصيام");
  await input(p, "وقت البداية").fill("22:00");
  await expect(context).toHaveCount(0);
  await save(p);
  const timer = p.locator("section").filter({ has: context });
  await expect(timer).toContainText("01:30:00");
  const original = (await sessions())[0]!;
  expect(original.startAt).toBe("2026-04-06T19:00:00.000Z");

  await click(p, "تعديل البداية");
  await expect(input(p, "تاريخ البداية")).toHaveValue("2026-04-06");
  await expect(input(p, "وقت البداية")).toHaveValue("22:00");
  await input(p, "وقت البداية").fill("23:45");
  await click(p, "حفظ");
  await expect(p.getByRole("alert")).toContainText("حتى اللحظة الحالية");
  await input(p, "وقت البداية").fill("20:00");
  await click(p, "إلغاء");
  await expect(timer).toContainText("01:30:00");
  expect(await sessions()).toEqual([original]);

  // At 00:30 Riyadh the two start times fall on opposite sides of the four-hour boundary.
  await p.clock.setFixedTime(new Date("2026-04-06T21:30:00Z"));
  await click(p, "نمط الحياة");
  await expect(p.locator(".dial")).toHaveText("02:30:00");
  await expect(context.locator("small")).not.toContainText("الكبد");
  await click(p, "تعديل البداية");
  await expect(input(p, "تاريخ البداية")).toHaveValue("2026-04-06");
  await expect(input(p, "وقت البداية")).toHaveValue("22:00");
  await input(p, "وقت البداية").fill("20:00");
  await save(p);
  await expect(p.locator(".dial")).toHaveText("04:30:00");
  await expect(context.locator("small")).toContainText("الكبد");
  const corrected = await sessions();
  expect(corrected).toHaveLength(1);
  const updated = corrected[0]!;
  expect(updated.id).toBe(original.id);
  expect(updated.startAt).toBe("2026-04-06T17:00:00.000Z");
  expect(updated.endAt).toBeUndefined();

  await p.reload();
  await expect(timer).toContainText("04:30:00");
  await expect(context.locator("small")).toContainText("الكبد");
  expect(await sessions()).toEqual(corrected);
  await click(p, "تعديل البداية");
  await expect(input(p, "تاريخ البداية")).toHaveValue("2026-04-06");
  await expect(input(p, "وقت البداية")).toHaveValue("20:00");
  await click(p, "إلغاء");
  await click(p, "إنهاء الصيام");
  await checkDateTime(p, "البداية", "2026-04-06", "20:00");
  await checkDateTime(p, "النهاية", "2026-04-07", "00:30");
  await input(p, "وقت النهاية").fill("00:15");
  await save(p);
  await idle();
  await click(p, "نمط الحياة");
  await idle();
  await expect(p.getByText(/النهاية ·/)).toBeVisible();
  await p.getByRole("button", { name: /النهاية ·/ }).click();
  await checkDateTime(p, "البداية", "2026-04-06", "20:00");
  await checkDateTime(p, "النهاية", "2026-04-07", "00:15");
  await input(p, "تاريخ النهاية").fill("2026-04-06");
  await input(p, "وقت النهاية").fill("23:15");
  await save(p);
  expect((await sessions())[0]!.endAt).toBe("2026-04-06T20:15:00.000Z");
  await p.reload();
  await idle();
});

test("fasting explanation toggles above the text on both screens", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 568 });
  await open(p);
  await click(p, "بدء الصيام");
  await input(p, "وقت البداية").fill("10:00");
  await save(p);
  const context = p.locator(".fasting-context");
  const toggle = context.getByRole("button");
  const text = context.locator("p").first();
  for (const view of ["الرئيسية", "نمط الحياة"]) {
    await click(p, view);
    const timer = p
      .locator("section")
      .filter({ has: context })
      .locator(".value, .dial");
    for (let i = 0; i < 3; i++) {
      await expect(toggle).toHaveAccessibleName("اقرأ المزيد");
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(toggle.locator(".lucide-chevron-down")).toBeVisible();
      await expect(text).toBeHidden();
      await expect(timer).toHaveText("05:00:00");
      await expect(context.locator("small")).toContainText("الكبد");
      await toggle.click();
      await expect(toggle).toHaveAccessibleName("إخفاء التفاصيل");
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(toggle.locator(".lucide-chevron-up")).toBeVisible();
      await expect(text).toBeVisible();
      await expect(context.locator("a")).toHaveCount(2);
      expect((await toggle.boundingBox())!.y).toBeLessThan(
        (await text.boundingBox())!.y,
      );
      await expect(toggle).toBeInViewport();
      await toggle.click();
      await expect(text).toBeHidden();
      await expect(timer).toHaveText("05:00:00");
      await expect(context.locator("small")).toContainText("الكبد");
    }
  }
});

test("explicit opposite-arm comparison stays collapsed until opened, with no inferred pairs", async ({
  page: p,
}) => {
  await open(p);
  const enter = async (sys: string, dia: string, time: string) => {
    await input(p, "الانقباضي").fill(sys);
    await input(p, "الانبساطي").fill(dia);
    await input(p, "النبض").fill("72");
    await input(p, "وقت التسجيل").fill(time);
  };
  const compare = p.locator(".compare-toggle");
  const panel = p.locator(".pressure-comparison");
  await click(p, "قياس جديد");
  await enter("136", "86", "10:00");
  await input(p, "الذراع").selectOption({ label: "اليسرى" });
  await save(p);
  await expect(p.locator(".hero .pressure-badge")).toHaveText("مرتفع");
  await expect(compare).toHaveCount(0);
  await click(p, "قياس جديد");
  await enter("126", "82", "10:01");
  await input(p, "الذراع").selectOption({ label: "اليمنى" });
  await save(p);
  await expect(compare).toHaveCount(0);
  await click(p, "إضافة قراءة للمقارنة · اليسرى");
  await expect(input(p, "الذراع")).toBeDisabled();
  await expect(input(p, "الذراع")).toHaveValue("اليسرى");
  await enter("118", "78", "10:02");
  await save(p);
  await expect(compare).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toHaveCount(0);
  await expect(p.locator(".reading")).toHaveText("118/78");
  await p.locator(".hero").scrollIntoViewIfNeeded();
  await shot(p, "comparison-closed");
  for (const width of [390, 320, 375]) {
    await p.setViewportSize({ width, height: 844 });
    await click(p, "مقارنة");
    await expect(panel.locator("strong")).toHaveText([
      "اليمنى",
      "اليسرى",
      "متوسط القراءتين",
    ]);
    await expect(panel.locator("bdi")).toHaveText([
      "126/82",
      "118/78",
      "122 / 80 mmHg",
    ]);
    await expect(panel.locator(".pair small").first()).toContainText("10:01");
    expect(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width === 390) await shot(p, "comparison-open");
    await click(p, "إخفاء المقارنة");
    await expect(panel).toHaveCount(0);
  }
  await p.reload();
  await expect(compare).toHaveAttribute("aria-expanded", "false");
  await click(p, "الصحة");
  await click(p, "مقارنة");
  await expect(panel).toContainText("122 / 80");
  await expect(
    p.locator(".row").filter({ hasText: "متوسط الضغط" }),
  ).toContainText("126.7 / 82");
  await expect(p.locator("button.row").filter({ hasText: "mmHg" })).toHaveCount(
    3,
  );
});

test("pressure and oxygen alerts are immediate, and a severe first reading stays visible with a lower pair average", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "قياس جديد");
  await input(p, "الانقباضي").fill("180");
  await input(p, "الانبساطي").fill("80");
  const warning = p.locator("dialog .measurement-alert");
  await expect(warning).toContainText("مرتفع جدًا");
  await input(p, "الانقباضي").fill("179");
  await expect(warning).toHaveCount(0);
  await input(p, "الانبساطي").fill("120");
  await expect(warning).toContainText("مرتفع جدًا");
  await input(p, "الانقباضي").fill("220");
  await input(p, "الانبساطي").fill("130");
  await input(p, "النبض").fill("72");
  await input(p, "الأكسجين").fill("1");
  await expect(p.locator("#error-oxygenPercent")).toContainText("راجع الإدخال");
  await click(p, "حفظ");
  await expect(p.locator("dialog")).toBeVisible();
  await input(p, "الأكسجين").fill("88");
  await expect(warning.last()).toContainText("الأكسجين منخفض");
  await input(p, "الذراع").selectOption({ label: "اليمنى" });
  await input(p, "وقت التسجيل").fill("10:00");
  await expect(button(p, "حفظ")).toBeEnabled();
  await shot(p, "severe");
  await save(p);
  await expect(p.locator(".hero .pressure-badge")).toHaveText("مرتفع جدًا");
  await click(p, "إضافة قراءة للمقارنة · اليسرى");
  await input(p, "الانقباضي").fill("120");
  await input(p, "الانبساطي").fill("80");
  await input(p, "النبض").fill("70");
  await input(p, "وقت التسجيل").fill("10:01");
  await save(p);
  const alert = p.locator(".hero [role=alert]");
  await expect(alert).toContainText("220/130");
  await expect(alert).toContainText("مرتفع جدًا");
  await click(p, "مقارنة");
  await expect(p.locator(".pressure-comparison")).toContainText("170 / 105");
  await click(p, "إخفاء المقارنة");
  await expect(alert).toBeVisible();
  await click(p, "الصحة");
  await p.getByRole("button", { name: /220 \/ 130/ }).click();
  await input(p, "الأكسجين").fill("1");
  await click(p, "حفظ");
  await expect(p.locator("#error-oxygenPercent")).toBeVisible();
  await input(p, "الأكسجين").fill("96");
  await save(p);
  await expect(
    p.locator(".row").filter({ hasText: "متوسط الأكسجين" }),
  ).toContainText("96%");
});

test("weight entry and edits reject implausible values in both units", async ({
  page: p,
}) => {
  await open(p);
  await click(p, "تسجيل الوزن");
  for (const value of ["1", "9000"]) {
    await input(p, "الوزن").fill(value);
    await click(p, "حفظ");
    await expect(p.locator("dialog [role=alert]")).toContainText(
      "راجع الإدخال",
    );
  }
  await input(p, "وحدة الوزن").selectOption("lb");
  await input(p, "الوزن").fill("20");
  await click(p, "حفظ");
  await expect(p.locator("dialog [role=alert]")).toContainText("راجع الإدخال");
  await input(p, "الوزن").fill("180");
  await save(p);
  await click(p, "الصحة");
  await click(p, "الوزن");
  await p.getByRole("button", { name: /180 lb/ }).click();
  await input(p, "الوزن").fill("1600");
  await click(p, "حفظ");
  await expect(p.locator("dialog [role=alert]")).toContainText("راجع الإدخال");
  await input(p, "الوزن").fill("175");
  await save(p);
  await expect(p.getByRole("button", { name: /175 lb/ })).toBeVisible();
});

test("weight card updates the seven-day mean after add, edit, delete and unit changes", async ({
  page: p,
}) => {
  await open(p);
  const summary = p.locator(".weight-average");
  const empty = "لا توجد قراءات خلال آخر 7 أيام";
  const check = async (value: string, count: number) => {
    await expect(summary).toContainText("متوسط الوزن · آخر 7 أيام");
    await expect(summary.locator("bdi")).toHaveText(value);
    await expect(summary).toContainText("عدد القراءات " + count);
  };
  const record = async (day: string, time: string, weight: string) => {
    await click(p, "تسجيل الوزن");
    await input(p, "الوزن").fill(weight);
    await input(p, "تاريخ التسجيل").fill(day);
    await input(p, "وقت التسجيل").fill(time);
    await save(p);
  };
  await expect(summary).toContainText(empty);
  await record("2026-03-30", "23:59", "100");
  await expect(summary).toContainText(empty);
  await record("2026-03-31", "00:00", "80");
  await check("80.0 kg", 1);
  await record("2026-04-06", "08:00", "84");
  await check("82.0 kg", 2);
  await record("2026-04-06", "10:00", "88");
  await check("84.0 kg", 3);
  await summary.scrollIntoViewIfNeeded();
  await shot(p, "weight-weekly");
  await summary.click();
  await expect(
    p.locator(".row").filter({ hasText: "متوسط الفترة" }),
  ).toContainText("84.0 kg");
  await p.getByRole("button", { name: /84 kg/ }).click();
  await input(p, "الوزن").fill("79");
  await save(p);
  await click(p, "الرئيسية");
  await check("82.3 kg", 3);
  await summary.click();
  await p.getByRole("button", { name: /88 kg/ }).click();
  await click(p, "حذف السجل");
  await click(p, "تأكيد حذف السجل");
  await expect(p.locator("dialog")).toHaveCount(0);
  await click(p, "الرئيسية");
  await check("79.5 kg", 2);
  await click(p, "الإعدادات");
  await click(p, "lb");
  await click(p, "الرئيسية");
  await check("175.3 lb", 2);
  await p.setViewportSize({ width: 320, height: 844 });
  await summary.scrollIntoViewIfNeeded();
  await expect(summary).toBeVisible();
  await expect
    .poll(() => summary.evaluate((e) => e.scrollWidth <= e.clientWidth))
    .toBe(true);
  await shot(p, "weight-weekly-lb");
  await summary.click();
  await expect(
    p.locator(".row").filter({ hasText: "متوسط الفترة" }),
  ).toContainText("175.3 lb");
  for (const value of ["79 kg", "80 kg"]) {
    await p.getByRole("button", { name: new RegExp(value) }).click();
    await click(p, "حذف السجل");
    await click(p, "تأكيد حذف السجل");
    await expect(p.locator("dialog")).toHaveCount(0);
  }
  await click(p, "الرئيسية");
  await expect(summary).toContainText(empty);
  await expect(summary.locator("bdi")).toHaveCount(0);
});
