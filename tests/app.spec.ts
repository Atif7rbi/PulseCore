import { test, expect } from "@playwright/test";
test("Arabic RTL, local assets and empty native database", async ({
  page,
  baseURL,
}) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== baseURL) external.push(r.url());
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.getByRole("status")).toHaveText("التخزين المحلي جاهز");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const counts = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("PulseCoreDB");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return Promise.all(
      Array.from(
        db.objectStoreNames,
        (key) =>
          new Promise<number>((resolve) => {
            const req = db.transaction(key).objectStore(key).count();
            req.onsuccess = () => resolve(req.result);
          }),
      ),
    );
  });
  expect(counts).toEqual(Array(14).fill(0));
  expect(external).toEqual([]);
});
test("standalone manifest and offline reload", async ({ page, context }) => {
  await page.goto("/");
  const manifest = await page.evaluate(async () =>
    (
      await fetch(
        document.querySelector<HTMLLinkElement>("link[rel=manifest]")!.href,
      )
    ).json(),
  );
  expect(manifest).toMatchObject({
    dir: "rtl",
    display: "standalone",
    lang: "ar",
  });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "PulseCore" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("التخزين المحلي جاهز");
});
