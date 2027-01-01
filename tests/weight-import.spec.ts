import { test, expect, type Page } from "@playwright/test";
const sample = "PULSE_WEIGHT_V1\n80.20000305175781\n2026-12-30T10:00:26+03:00";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function setup(p: Page, deny = false) {
  const requests: string[] = [];
  const logged: string[] = [];
  p.on("console", (message) => {
    if (/PULSE_WEIGHT_V1|80\.2|2026-12-30/.test(message.text()))
      logged.push(message.type());
  });
  p.on("request", (r) => {
    if (
      r.method() !== "GET" ||
      !r.url().startsWith("http://127.0.0.1:4197/") ||
      /80\.2|2026-12-30|PULSE_WEIGHT_V1/.test(r.url())
    )
      requests.push(r.method());
  });
  await p.clock.setFixedTime(new Date("2026-12-30T12:00:00Z"));
  await p.addInitScript(
    ({ sample, deny }) => {
      document.addEventListener(
        "click",
        (event) => {
          if ((event.target as Element).closest('a[href^="shortcuts:"]'))
            event.preventDefault();
        },
        true,
      );
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          readText: async () => {
            document.body.dataset.clipboardRead = "yes";
            if (deny) throw new DOMException("Denied", "NotAllowedError");
            return sample;
          },
        },
      });
    },
    { sample, deny },
  );
  await p.goto("/");
  await p.locator(".hero").waitFor();
  await button(p, "الصحة").click();
  await button(p, "الوزن").click();
  const shortcut = p.getByRole("link", { name: "مزامنة من صحتي" });
  await expect(shortcut).toHaveAttribute(
    "href",
    "shortcuts://run-shortcut?name=%D9%88%D8%B2%D9%86%20%D9%86%D8%A8%D8%B6",
  );
  return { shortcut, requests, logged };
}
test("shortcut import saves UTC directly and updates chart and mean", async ({
  page: p,
}, info) => {
  const { shortcut, requests, logged } = await setup(p);
  await button(p, "تسجيل الوزن").click();
  await p.locator('dialog [name="الوزن"]').fill("80");
  await p.locator('dialog [name="وقت التسجيل"]').fill("08:00");
  await button(p, "حفظ").click();
  await expect(p.locator("dialog")).toHaveCount(0);
  await shortcut.click();
  await expect(p.locator("body")).not.toHaveAttribute(
    "data-clipboard-read",
    "yes",
  );
  await button(p, "قراءة الحافظة وحفظ الوزن").click();
  const dialog = p.getByRole("dialog");
  await expect(dialog).toContainText("80.2 kg");
  await expect(dialog).toContainText("2026-12-30 · 10:00:26");
  if (process.env.PC_MAINT_SHOTS && info.project.name === "chromium") {
    await p.screenshot({
      path: "review/1.0.7/screenshots/import.png",
      animations: "disabled",
    });
  }
  await expect(dialog.getByRole("status")).toContainText("تم حفظ وزن صحتي");
  await button(p, "تم").click();
  await expect(dialog).toHaveCount(0);
  await expect(p.getByRole("img", { name: "kg 80، 80.2" })).toBeVisible();
  await expect(
    p.locator(".row").filter({ hasText: "متوسط الفترة" }),
  ).toContainText("80.1 kg");
  await shortcut.click();
  await button(p, "قراءة الحافظة وحفظ الوزن").click();
  await expect(dialog.getByRole("status")).toContainText("تم حفظ وزن صحتي");
  await button(p, "تم").click();
  await button(p, "الرئيسية").click();
  await expect(p.locator(".weight-average")).toContainText("80.1 kg");
  await expect(p.locator(".weight-average")).toContainText("عدد القراءات 2");
  await p.reload();
  await expect(p.locator(".weight-average")).toContainText("80.1 kg");
  await button(p, "الصحة").click();
  await button(p, "الوزن").click();
  await shortcut.click();
  await button(p, "قراءة الحافظة وحفظ الوزن").click();
  await expect(dialog.getByRole("status")).toContainText("تم حفظ وزن صحتي");
  await button(p, "تم").click();
  const weights = await p.evaluate(
    () =>
      new Promise<{ weight: number; unit: string; measuredAt: string }[]>(
        (resolve, reject) => {
          const db = indexedDB.open("PulseCoreDB");
          db.onsuccess = () => {
            const r = db.result
              .transaction("weight_records")
              .objectStore("weight_records")
              .getAll();
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
            db.result.close();
          };
          db.onerror = () => reject(db.error);
        },
      ),
  );
  expect(weights).toHaveLength(2);
  expect(weights.find((row) => row.weight === 80.2)).toMatchObject({
    unit: "kg",
    measuredAt: "2026-12-30T07:00:26.000Z",
  });
  expect(requests).toEqual([]);
  expect(logged).toEqual([]);
});
test("each sync becomes the current weight even after a later manual measurement, including on reload", async ({
  page: p,
}, info) => {
  const { shortcut, requests, logged } = await setup(p);
  const dialog = p.getByRole("dialog");
  const weight = dialog.locator('[name="الوزن"]');
  const sync = async () => {
    await shortcut.click();
    await expect(dialog.getByRole("textbox")).toHaveCount(0);
    await button(p, "قراءة الحافظة وحفظ الوزن").click();
    await expect(dialog.getByRole("status")).toContainText("تم حفظ وزن صحتي");
    await expect(dialog).toContainText("80.2 kg");
  };
  await button(p, "تسجيل الوزن").click();
  await weight.fill("83");
  await dialog.locator('[name="وقت التسجيل"]').fill("10:00");
  await button(p, "حفظ").click();
  await sync();
  await button(p, "تم").click();
  await p.getByRole("button", { name: /80\.2 kg/ }).click();
  await weight.fill("84");
  await button(p, "حفظ").click();
  await sync();
  await button(p, "تم").click();
  await expect(p.getByRole("button", { name: /80\.2 kg/ })).toHaveCount(1);
  await expect(p.getByRole("button", { name: /83 kg|84 kg/ })).toHaveCount(0);
  await button(p, "تسجيل الوزن").click();
  await weight.fill("85");
  await dialog.locator('[name="وقت التسجيل"]').fill("11:00");
  await button(p, "حفظ").click();
  const current = p
    .locator("section")
    .filter({ hasText: "الوزن الحالي" })
    .locator(".value")
    .first();
  await expect(current).toContainText("85");
  for (let i = 0; i < 4; i++) {
    await sync();
    await button(p, "تم").click();
    await expect(dialog).toHaveCount(0);
    await expect(current).toContainText("80.2");
  }
  await expect(p.getByRole("button", { name: /85 kg/ })).toHaveCount(1);
  await expect(p.getByRole("button", { name: /80\.2 kg/ })).toHaveCount(1);
  await expect(
    p.locator(".row").filter({ hasText: "مقارنة بالقراءة السابقة" }),
  ).toContainText("-4.8");
  if (process.env.PC_MAINT_SHOTS && info.project.name === "chromium")
    await p.screenshot({
      path: "review/1.0.7/screenshots/current.png",
      animations: "disabled",
    });
  await expect(p.getByRole("img", { name: "kg 80.2، 85" })).toBeVisible();
  await button(p, "الرئيسية").click();
  const homeWeight = p
    .locator(".metric")
    .filter({ hasText: "متوسط الوزن" })
    .locator(".value");
  await expect(homeWeight).toContainText("80.2");
  await p.reload();
  await expect(homeWeight).toContainText("80.2");
  await expect(p.locator(".weight-average")).toContainText("82.6 kg");
  await expect(p.locator(".weight-average")).toContainText("عدد القراءات 2");
  await button(p, "الصحة").click();
  await button(p, "الوزن").click();
  await expect(current).toContainText("80.2");
  expect(requests).toEqual([]);
  expect(logged).toEqual([]);
});
test("denied clipboard read allows manual paste and rejects malformed content", async ({
  page: p,
}, info) => {
  await p.setViewportSize({ width: 320, height: 650 });
  const { shortcut, requests, logged } = await setup(p, true);
  await shortcut.click();
  await button(p, "قراءة الحافظة وحفظ الوزن").click();
  const dialog = p.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toContainText("الصق النص يدويًا");
  const field = dialog.getByRole("textbox");
  await field.fill("invalid");
  await button(p, "حفظ الوزن").click();
  await expect(dialog.getByRole("alert")).toContainText("الأسطر الثلاثة");
  await expect(button(p, "حفظ القراءة")).toHaveCount(0);
  await button(p, "قراءة الحافظة وحفظ الوزن").click();
  await field.fill(sample);
  if (process.env.PC_MAINT_SHOTS && info.project.name === "chromium")
    await p.screenshot({
      path: "review/1.0.7/screenshots/manual.png",
      animations: "disabled",
    });
  await button(p, "حفظ الوزن").click();
  await expect(dialog).toContainText("80.2 kg");
  await button(p, "تم").click();
  await expect(dialog).toHaveCount(0);
  await expect(p.getByRole("button", { name: /80\.2 kg/ })).toHaveCount(1);
  expect(requests).toEqual([]);
  expect(logged).toEqual([]);
});
