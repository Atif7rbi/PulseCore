import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const click = (p: Page, name: string) => button(p, name).click();
const toggle = (p: Page, name: string) =>
  p.getByRole("switch", { name, exact: true }).click();
const management = async (p: Page) => {
  await click(p, "الإعدادات");
  await click(p, "إدارة التذكيرات");
};
async function mockDevice(p: Page, deny = false) {
  const requests: {
    method: string;
    body?: {
      hidden: boolean;
      jobs: { kind: string; at: number; every: number; hours?: number }[];
    };
  }[] = [];
  let offline = false;
  await p.exposeFunction("mockPush", (method: string, body?: string) => {
    if (offline) return 503;
    requests.push({ method, body: body ? JSON.parse(body) : undefined });
    return 204;
  });
  await p.addInitScript((deny) => {
    const realFetch = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      if (url === "/push/config")
        return Response.json({ publicKey: "synthetic" });
      if (url !== "/push") return realFetch(url, init);
      const status = await (
        window as unknown as Window & {
          mockPush: (method: string, body?: BodyInit | null) => Promise<number>;
        }
      ).mockPush(init?.method ?? "GET", init?.body);
      return new Response(null, { status });
    };
    let access = localStorage.getItem("permission") ?? "default";
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: {
        get permission() {
          return access;
        },
        requestPermission: async () => {
          access = deny ? "denied" : "granted";
          localStorage.setItem("permission", access);
          return access;
        },
      },
    });
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: class {},
    });
    const subscription = {
      toJSON: () => ({
        endpoint: "https://web.push.apple.com/synthetic",
        keys: { auth: "A".repeat(22), p256dh: "A".repeat(87) },
      }),
      unsubscribe: async () => {
        localStorage.removeItem("subscribed");
        return true;
      },
    };
    Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", {
      configurable: true,
      get: () => ({
        subscribe: async () => {
          localStorage.setItem("subscribed", "yes");
          return subscription;
        },
        getSubscription: async () =>
          localStorage.getItem("subscribed") ? subscription : null,
      }),
    });
    window.addEventListener("permission-revoked", () => {
      access = "denied";
      localStorage.setItem("permission", access);
    });
  }, deny);
  await p.clock.setFixedTime(new Date("2026-04-06T17:00:00Z"));
  await p.goto("/");
  await p.locator(".hero").waitFor();
  return {
    requests,
    disconnect: () => {
      offline = true;
    },
    reconnect: () => {
      offline = false;
    },
  };
}
test("explicit permission, schedule replacement, privacy, fasting and pending cancellation", async ({
  page: p,
  context,
}) => {
  const { requests, disconnect, reconnect } = await mockDevice(p);
  await management(p);
  const activate = button(p, "تفعيل إشعارات الآيفون");
  await expect(activate).toBeEnabled();
  expect(await p.evaluate(() => Notification.permission)).toBe("default");
  await activate.click();
  await expect(p.getByText("الإشعارات مفعّلة")).toBeVisible();
  await toggle(p, "الحقنة الأسبوعية");
  await p.getByLabel("وقت الحقنة").fill("20:04");
  await p.getByLabel("إشعارات الصيام المتقطع").selectOption("2");
  await click(p, "حفظ التذكيرات");
  await click(p, "رجوع");
  await expect(p.getByText(/موعد قادم اليوم · الحقنة الأسبوعية/)).toContainText(
    "20:04",
  );
  const latest = () => requests.at(-1)?.body;
  await expect
    .poll(() => latest()?.jobs)
    .toEqual([
      { kind: "injection", at: Date.parse("2026-04-06T17:04:00Z"), every: 168 },
    ]);
  await click(p, "بدء الصيام");
  await p.locator('dialog [name="وقت البداية"]').fill("15:00");
  await click(p, "حفظ");
  await expect
    .poll(() => latest()?.jobs.find((j) => j.kind === "fasting")?.hours)
    .toBe(6);
  await click(p, "تعديل البداية");
  await p.locator('dialog [name="وقت البداية"]').fill("17:30");
  await click(p, "حفظ");
  await expect
    .poll(() => latest()?.jobs.find((j) => j.kind === "fasting")?.at)
    .toBe(Date.parse("2026-04-06T18:30:00Z"));
  await management(p);
  await toggle(p, "إخفاء تفاصيل إشعارات شاشة القفل");
  await expect.poll(() => latest()?.hidden).toBe(true);
  await p.getByLabel("إشعارات الصيام المتقطع").selectOption("4");
  await p.getByLabel("وقت الحقنة").fill("20:06");
  await click(p, "حفظ التذكيرات");
  await expect
    .poll(() => latest()?.jobs[0]?.at)
    .toBe(Date.parse("2026-04-06T17:06:00Z"));
  await expect.poll(() => latest()?.jobs[1]?.every).toBe(4);
  await click(p, "رجوع");
  await click(p, "إنهاء الصيام");
  await click(p, "حفظ");
  await expect.poll(() => latest()?.jobs.length).toBe(1);
  await p.clock.setFixedTime(new Date("2026-04-06T17:06:00Z"));
  await p.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await expect(p.getByText("مستحق الآن")).toBeVisible();
  await expect(p.locator(".reminder-banner")).toContainText("الحقن الأسبوعية");
  await click(p, "إغلاق التنبيه");
  await management(p);
  await toggle(p, "الحقنة الأسبوعية");
  await click(p, "حفظ التذكيرات");
  await expect.poll(() => latest()?.jobs).toEqual([]);
  await click(p, "إدارة التذكيرات");
  await context.setOffline(true);
  disconnect();
  await click(p, "إيقاف إشعارات الآيفون");
  await expect(p.getByText("إلغاء الجدولة بانتظار المزامنة")).toBeVisible();
  reconnect();
  await context.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(p.getByText("الإشعارات متوقفة", { exact: true })).toBeVisible();
  expect(requests.at(-1)?.method).toBe("DELETE");
});
test("denial keeps internal reminders and no subscription", async ({
  page: p,
}) => {
  const { requests } = await mockDevice(p, true);
  await management(p);
  await click(p, "تفعيل إشعارات الآيفون");
  await expect(p.getByText(/رُفض إذن الإشعارات/)).toBeVisible();
  await toggle(p, "شرب الماء");
  await click(p, "حفظ التذكيرات");
  await click(p, "رجوع");
  await expect(p.locator(".reminder-banner")).toContainText("شرب الماء");
  expect(requests).toEqual([]);
});
test("settings revocation cancels the device and notification links open the correct sections", async ({
  page: p,
}) => {
  const { requests } = await mockDevice(p);
  await management(p);
  await click(p, "تفعيل إشعارات الآيفون");
  await expect(p.getByText("الإشعارات مفعّلة")).toBeVisible();
  await p.evaluate(() => {
    window.dispatchEvent(new Event("permission-revoked"));
    window.dispatchEvent(new Event("pageshow"));
  });
  await expect(p.getByText(/أُوقفت الإشعارات من إعدادات الآيفون/)).toBeVisible();
  await expect.poll(() => requests.at(-1)?.method).toBe("DELETE");
  for (const [kind, view] of [
    ["injection", "الحقن"],
    ["medication", "أدوية اليوم"],
    ["fasting", "الصيام المتقطع"],
  ]) {
    await p.evaluate((k) => (location.hash = "reminder=" + k), kind);
    await expect(p.getByText(view!, { exact: true }).first()).toBeVisible();
  }
  await p.evaluate(() =>
    navigator.serviceWorker.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "pulse-reminder", kind: "pressure" },
      }),
    ),
  );
  await expect(p.getByText("ضغط الدم والنبض")).toBeVisible();
});
test("both timeline views show intermittent fasting for active and closed sessions", async ({
  page: p,
}) => {
  await p.goto("/");
  await click(p, "بدء الصيام");
  await click(p, "حفظ");
  for (const state of ["بدأت", "انتهت"]) {
    await expect(p.locator(".row").filter({ hasText: state })).toContainText(
      "الصيام المتقطع",
    );
    await click(p, "عرض الكل");
    await expect(p.locator(".row").filter({ hasText: state })).toContainText(
      "الصيام المتقطع",
    );
    await expect(p.getByText("بين الوجبات", { exact: true })).toHaveCount(0);
    await click(p, "الرئيسية");
    if (state === "بدأت") {
      await click(p, "إنهاء الصيام");
      await click(p, "حفظ");
    }
  }
});

test("offline local erasure retains only a pending remote revocation until the server confirms it", async ({
  page: p,
}) => {
  const { requests, disconnect, reconnect } = await mockDevice(p);
  await management(p);
  await click(p, "تفعيل إشعارات الآيفون");
  await expect(p.getByText("الإشعارات مفعّلة")).toBeVisible();
  await click(p, "الملف الشخصي");
  await click(p, "حذف الملف الشخصي وجميع البيانات المحلية");
  disconnect();
  await click(p, "تأكيد حذف جميع البيانات");
  await expect(p.locator(".intro")).toBeVisible();
  await expect(
    p.getByText("إلغاء إشعارات الآيفون بانتظار المزامنة"),
  ).toBeVisible();
  await expect
    .poll(() => p.evaluate(() => localStorage.getItem("pulse.push-device")))
    .toBeNull();
  reconnect();
  await p.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    p.getByText("إلغاء إشعارات الآيفون بانتظار المزامنة"),
  ).toHaveCount(0);
  expect(requests.at(-1)?.method).toBe("DELETE");
  expect(
    await p.evaluate(() => localStorage.getItem("pulse.push-cancel")),
  ).toBeNull();
});

test("a transient sync failure recovers automatically using the latest settings", async ({
  page: p,
}) => {
  const { requests, disconnect, reconnect } = await mockDevice(p);
  await management(p);
  await click(p, "تفعيل إشعارات الآيفون");
  await expect(p.getByText("الإشعارات مفعّلة")).toBeVisible();
  await expect.poll(() => requests.length).toBeGreaterThanOrEqual(2);
  disconnect();
  await toggle(p, "إخفاء تفاصيل إشعارات شاشة القفل");
  await expect(p.getByText("جارٍ تحديث المواعيد…")).toBeVisible();
  reconnect();
  await expect.poll(() => requests.at(-1)?.body?.hidden).toBe(true);
  await expect(p.getByText("الإشعارات مفعّلة")).toBeVisible();
  await expect(button(p, "إعادة المحاولة")).toHaveCount(0);
  disconnect();
  await toggle(p, "إخفاء تفاصيل إشعارات شاشة القفل");
  await expect(button(p, "إعادة المحاولة")).toBeVisible();
  reconnect();
  await click(p, "إعادة المحاولة");
  await expect(p.getByText("الإشعارات مفعّلة")).toBeVisible();
  expect(requests.at(-1)?.body?.hidden).toBe(false);
});
