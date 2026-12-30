import { test, expect, type Page } from "@playwright/test";
const url = "http://127.0.0.1:4198/?demo=1";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function shot(p: Page, name: string) {
  if (process.env.PC_SHOTS && test.info().project.name === "chromium") {
    await p.evaluate(() => document.fonts.ready.then(() => true));
    await p.screenshot({
      path: "review/PC-02A/screenshots/" + name + ".png",
      animations: "disabled",
    });
  }
}
async function layout(p: Page) {
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
  expect(await p.locator("nav button").count()).toBe(5);
  expect(
    await p.locator("nav button").evaluateAll((ns) =>
      ns.every((e, i) => {
        const rect = e.getBoundingClientRect();
        return (
          rect.width >= 44 &&
          rect.height >= 44 &&
          rect.bottom <= innerHeight + 1 &&
          (!i || rect.right <= ns[i - 1]!.getBoundingClientRect().left + 1)
        );
      }),
    ),
  ).toBeTruthy();
  expect(
    await p
      .locator("button:visible")
      .evaluateAll((ns) =>
        ns
          .filter(
            (n) =>
              n.getBoundingClientRect().height < 43.9 ||
              n.getBoundingClientRect().width < 43.9,
          )
          .map((n) => n.textContent),
      ),
  ).toEqual([]);
}
for (const width of [320, 375, 390, 414, 430, 768, 1440])
  test("RTL and responsive controls " + width, async ({ page: p }) => {
    await p.setViewportSize({ width, height: 844 });
    await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    const external: string[] = [];
    p.on("request", (r) => {
      if (!r.url().startsWith("http://127.0.0.1:4198/")) external.push(r.url());
    });
    await p.goto(url);
    await expect(p.locator(".reading")).toHaveText("118/76");
    await expect(p.locator(".reading")).toHaveCSS("direction", "ltr");
    await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
    await layout(p);
    await shot(p, "dashboard-dark-" + width);
    await p.emulateMedia({ colorScheme: "light" });
    await expect(p.locator("html")).toHaveAttribute("data-theme", "light");
    await layout(p);
    if (width === 390) await shot(p, "dashboard-light");
    for (const name of [
      "الصحة",
      "نمط الحياة",
      "الأدوية",
      "التقارير",
      "الملف الشخصي",
      "الإعدادات",
    ]) {
      await button(p, name).click();
      await layout(p);
    }
    await button(p, "تخصيص الصفحة الرئيسية").click();
    await layout(p);
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(
      await p.evaluate(
        () =>
          document
            .querySelector("main .stack > button.soft")!
            .getBoundingClientRect().bottom <=
          document.querySelector("nav")!.getBoundingClientRect().top,
      ),
    ).toBeTruthy();
    expect(external).toEqual([]);
    expect(
      await p.evaluate(async () =>
        (await indexedDB.databases()).map((d) => d.name),
      ),
    ).not.toContain("PulseCoreDB");
  });
test("production ignores demo query and onboarding can be skipped", async ({
  page: p,
}) => {
  await p.goto("/?demo=1");
  await expect(p.locator(".reading")).toHaveText("— / —");
  await expect(p.locator(".badge")).toHaveCount(0);
  await shot(p, "empty");
  await button(p, "إعداد PulseCore").click();
  await shot(p, "onboarding");
  await p.locator("dialog").getByText("تخطي الآن").click();
  await expect(p.locator("dialog")).toHaveCount(0);
  await p.reload();
  await expect(p.locator(".hero")).toBeVisible();
  await expect(p.locator(".intro")).toHaveCount(0);
});
test("form validation, keyboard focus and preview only", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 530 });
  await p.goto(url);
  await button(p, "قياس جديد").focus();
  await p.keyboard.press("Enter");
  const dialog = p.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await p.keyboard.press("Tab");
  expect(
    await p.evaluate(() =>
      document.activeElement?.matches("dialog :focus-visible"),
    ),
  ).toBeTruthy();
  await button(p, "مراجعة البيانات").click();
  await expect(dialog.locator("input:invalid").first()).toBeVisible();
  await dialog.locator("input[type=number]").nth(0).fill("118");
  await dialog.locator("input[type=number]").nth(1).fill("76");
  await dialog.locator("input[type=number]").nth(2).fill("72");
  await dialog.locator("select").selectOption({ label: "اليمنى" });
  await button(p, "مراجعة البيانات").click();
  await expect(button(p, "إغلاق دون حفظ")).toBeVisible();
  await p.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button(p, "قياس جديد")).toBeFocused();
  expect(
    await p.evaluate(async () => (await indexedDB.databases()).length),
  ).toBe(0);
});
test("interactive sections, charts, preferences and reports", async ({
  page: p,
}) => {
  await p.emulateMedia({ colorScheme: "light" });
  await p.goto(url);
  await expect(p.locator(".reading")).toBeVisible();
  for (const [name, file] of [
    ["الصحة", "pressure"],
    ["الوزن", "weight"],
    ["التحاليل", "labs"],
    ["نمط الحياة", "timer"],
    ["تثقيف", "education"],
    ["الأدوية", "medication"],
    ["الحقن", "injections"],
    ["التقارير", "reports"],
    ["الملف الشخصي", "profile"],
    ["الإعدادات", "settings"],
    ["تخصيص الصفحة الرئيسية", "customize"],
  ] as const) {
    await button(p, name).click();
    await shot(p, file);
    if (file === "pressure") {
      await button(p, "شهر").click();
      await p.locator(".chart input").press("ArrowLeft");
    }
    if (file === "injections") {
      await button(p, "تسجيل حقنة تيرزيباتيد").click();
      await p.getByRole("switch").click();
      await expect(p.getByText("الجرعة الفعلية المؤكدة")).toHaveCount(0);
      await shot(p, "injection-form");
      await button(p, "إغلاق").click();
    }
    if (file === "reports") {
      await button(p, "معاينة التقرير").click();
      await expect(button(p, "PDF")).toBeDisabled();
    }
    if (file === "settings") await button(p, "ليلي").click();
  }
  await button(p, "خفض ضغط الدم").click();
  await p.getByRole("switch", { name: "ضغط الدم", exact: true }).click();
  await p.reload();
  await expect(p.locator(".quick")).toBeVisible();
  await expect(p.locator(".hero")).toHaveCount(0);
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
});
test("weekly schedule validation and independent controls", async ({
  page: p,
}) => {
  await p.goto(url);
  await button(p, "تسجيل الدواء").click();
  const dialog = p.getByRole("dialog");
  await dialog
    .locator("input[type=text]")
    .first()
    .fill("اختبار اسم دواء طويل للتحقق من التفاف النص العربي في شاشة المراجعة");
  await dialog.locator("input[type=text]").nth(1).fill("للمعاينة");
  await button(p, "أسبوعي").click();
  await dialog.locator("input[type=time]").first().fill("09:00");
  await button(p, "مراجعة البيانات").click();
  await expect(dialog.getByRole("alert")).toContainText("اختر يومًا");
  await dialog.getByText("الأحد").click();
  await button(p, "+ إضافة موعد").click();
  await dialog.locator("input[type=time]").nth(1).fill("09:00");
  await button(p, "مراجعة البيانات").click();
  await expect(dialog.getByRole("alert")).toContainText("متكررة");
  await dialog.locator("input[type=time]").nth(1).fill("17:00");
  await button(p, "مراجعة البيانات").click();
  await expect(button(p, "إغلاق دون حفظ")).toBeVisible();
  expect(
    await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth),
  ).toBeTruthy();
});
test("contrast, long labels and preview sheets at narrow width", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 640 });
  await p.goto(url);
  await expect(p.locator(".hero")).toBeVisible();
  for (const colorScheme of ["dark", "light"] as const) {
    await p.emulateMedia({ colorScheme });
    await expect(p.locator("html")).toHaveAttribute("data-theme", colorScheme);
    const ratios = await p.evaluate(() => {
      const tokens = getComputedStyle(document.documentElement);
      function lum(hex: string) {
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.fillStyle = hex.trim();
        hex = ctx.fillStyle;
        return hex
          .trim()
          .slice(1)
          .match(/../g)!
          .reduce((sum, c, i) => {
            const s = parseInt(c, 16) / 255;
            return (
              sum +
              [0.2126, 0.7152, 0.0722][i]! *
                (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
            );
          }, 0);
      }
      const contrast = (a: string, b: string) => {
        const x = lum(a),
          y = lum(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      };
      return ["--panel", "--bg", "--soft"]
        .flatMap((bg) =>
          ["--ink", "--muted", "--accent"].map((f) =>
            contrast(tokens.getPropertyValue(bg), tokens.getPropertyValue(f)),
          ),
        )
        .concat(contrast("#092d2c", tokens.getPropertyValue("--mint")));
    });
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
  }
  for (const x of ["الضغط", "الوزن", "الدواء", "وجبة", "الماء", "التحاليل"]) {
    await button(p, "تسجيل " + x).click();
    const d = p.getByRole("dialog");
    await expect(d).toBeVisible();
    await button(p, "مراجعة البيانات").scrollIntoViewIfNeeded();
    expect(
      await d.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBeTruthy();
    await button(p, "إغلاق").click();
  }
  await button(p, "التقارير").click();
  await button(p, "فترة مخصصة").click();
  await layout(p);
});

test("the health timeline groups all ten types and exposes their individual histories", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 844 });
  await p.goto(url);
  const timeline = p.locator(".timeline");
  const cards = timeline.locator(":scope > .row");
  await expect(cards).toHaveCount(3);
  await expect(cards.filter({ hasText: "شرب الماء" })).toHaveCount(1);
  await button(p, "عرض الكل").click();
  await expect(cards).toHaveCount(10);
  await expect(cards.filter({ hasText: "تذكير" })).toHaveCount(0);
  const expected = [
    ["ضغط الدم", 30],
    ["الوزن", 16],
    ["الصيام المتقطع", 2],
    ["التحاليل الطبية", 2],
    ["شرب الماء", 2],
    ["الأدوية", 1],
    ["الوجبات والمشروبات", 1],
    ["النوم", 1],
    ["النشاط والمشي", 1],
    ["الحقن", 1],
  ] as const;
  for (const [kind, count] of expected) {
    const summary = cards.filter({ hasText: kind });
    await expect(summary).toHaveCount(1);
    await expect(summary).toContainText(
      (kind === "الصيام المتقطع" ? "عرض كل الجلسات" : "عرض كل السجلات") +
        " (" +
        count +
        ")",
    );
    await summary.click();
    const dialog = p.getByRole("dialog", { name: kind, exact: true });
    await expect(dialog.locator(".row")).toHaveCount(count);
    if (kind === "ضغط الدم") {
      await expect(dialog.locator(".row").first()).toContainText("118/76");
      await expect(dialog.locator(".row").last()).toContainText("127/77");
    }
    if (kind === "الصيام المتقطع") {
      await expect(dialog.locator(".row").first()).toContainText("مستمرة");
      await expect(dialog.locator(".row").last()).toContainText("انتهت");
    }
    await layout(p);
    await button(p, "إغلاق").click();
    await expect(dialog).toHaveCount(0);
  }
  for (const colorScheme of ["light", "dark"] as const) {
    await p.emulateMedia({ colorScheme });
    await expect(p.locator("html")).toHaveAttribute("data-theme", colorScheme);
    await layout(p);
    if (process.env.PC_SHOTS && test.info().project.name === "chromium") {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({
        path: "review/1.0.5/screenshots/timeline-" + colorScheme + ".png",
        fullPage: true,
        animations: "disabled",
      });
      await cards.filter({ hasText: "ضغط الدم" }).click();
      await p.screenshot({
        path: "review/1.0.5/screenshots/pressure-" + colorScheme + ".png",
        animations: "disabled",
      });
      await button(p, "إغلاق").click();
    }
  }
});
