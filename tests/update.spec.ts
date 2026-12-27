import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

// Serve two revisions on one isolated origin without changing the release files.
test("waiting update preserves drafts, returns on reopening and clears after activation", async ({
  page,
  context,
}, info) => {
  const files = new Map<string, Buffer>();
  for (const file of readdirSync("dist", {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!file.isFile()) continue;
    const path = file.parentPath + "/" + file.name;
    files.set(path.slice("dist".length), readFileSync(path));
  }
  const html = files.get("/index.html")!.toString();
  const worker = files.get("/sw.js")!.toString();
  const revised = html.replace("<html ", '<html data-test-revision="2" ');
  const revision = createHash("md5").update(revised).digest("hex");
  const revisedWorker = worker.replace(
    /(url:"index.html",revision:")[a-f0-9]+/,
    (_, prefix) => prefix + revision,
  );
  expect(revisedWorker).not.toBe(worker);
  const types: Record<string, string> = {
    html: "text/html",
    js: "text/javascript",
    css: "text/css",
    woff2: "font/woff2",
    png: "image/png",
    svg: "image/svg+xml",
    webmanifest: "application/manifest+json",
  };
  const server = createServer((req, res) => {
    const path = req.url === "/" ? "/index.html" : req.url!;
    const file = files.get(path);
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, {
      "Content-Type": types[path.split(".").pop()!]!,
      "Cache-Control": "no-cache",
    });
    res.end(file);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Missing local test port");
    const origin = "http://127.0.0.1:" + address.port;
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    const notice = page.locator(".update-notice");
    await page.goto(origin);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expect(notice).toHaveCount(0);
    await click("تسجيل الماء");
    await click("250 مل");
    await click("حفظ");
    await expect(page.getByText("250 مل اليوم")).toBeVisible();
    await click("تسجيل الضغط");
    const draft = page.locator('dialog [name="الانقباضي"]');
    await draft.fill("119");
    files.set("/index.html", Buffer.from(revised));
    files.set("/sw.js", Buffer.from(revisedWorker));
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await expect(notice).toContainText("تحديث جاهز");
    await expect(draft).toHaveValue("119");
    await expect(draft).toBeFocused();
    await expect(page.locator("html")).not.toHaveAttribute(
      "data-test-revision",
      "2",
    );
    await click("إغلاق");
    await expect(notice).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.PC_UPDATE_SHOT && info.project.name === "chromium")
      await page.screenshot({
        path: "review/PC-03A-R1/update.png",
        animations: "disabled",
      });
    await click("لاحقًا");
    await expect(notice).toHaveCount(0);
    expect(
      await page.evaluate(
        async () => !!(await navigator.serviceWorker.ready).waiting,
      ),
    ).toBe(true);
    const other = await context.newPage();
    await other.setViewportSize({ width: 320, height: 650 });
    await other.emulateMedia({ colorScheme: "dark" });
    await other.goto(origin);
    await expect(other.locator(".update-notice")).toBeVisible();
    await expect(other.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(
      await other.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(other.locator("html")).not.toHaveAttribute(
      "data-test-revision",
      "2",
    );
    await page.close();
    await expect(other.locator(".update-notice")).toBeVisible();
    await other.close();
    const reopened = await context.newPage();
    await reopened.goto(origin);
    await reopened.waitForFunction(
      async () => !(await navigator.serviceWorker.ready).waiting,
    );
    await reopened.reload();
    await expect(reopened.locator("html")).toHaveAttribute(
      "data-test-revision",
      "2",
    );
    await expect(reopened.getByText("250 مل اليوم")).toBeVisible();
    await expect(reopened.locator(".update-notice")).toHaveCount(0);
    await context.setOffline(true);
    await reopened.reload();
    await expect(reopened.getByText("250 مل اليوم")).toBeVisible();
    await expect(reopened.locator(".update-notice")).toHaveCount(0);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
