// The app can be installed from Chrome, and nothing of it is kept for offline use.
import { chromium, expect, test } from "@playwright/test";
import { Api, makeContact, tag } from "./api";
import { API_URL, BASE_URL } from "./env";

test.describe("install", () => {
  test("Chrome finds nothing missing: name, icons, own window", { tag: ["@install", "@fixes"] }, async ({}, info) => {
    // A normal profile: Chrome never offers to install from a private window, which tests use.
    const context = await chromium.launchPersistentContext(info.outputPath("profile"), { channel: "chromium" });
    try {
      const page = await context.newPage();
      await page.goto(`${BASE_URL}/login`);
      const cdp = await context.newCDPSession(page);
      const { data, errors } = await cdp.send("Page.getAppManifest");
      expect(errors).toEqual([]);
      const m = JSON.parse(data!) as { name: string; short_name: string; display: string; icons: { src: string; sizes: string }[] };
      expect(m).toMatchObject({ name: "Munshi Ji", short_name: "Munshi Ji", display: "standalone", start_url: "/" });
      for (const icon of m.icons) {
        const size = await page.evaluate(async (src) => {
          const img = await createImageBitmap(await (await fetch(src)).blob());
          return `${img.width}x${img.height}`;
        }, icon.src);
        expect(size).toBe(icon.sizes);
      }
      expect((await cdp.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("nothing is cached: no service worker, no stored pages, API replies say no-store", { tag: ["@install", "@fixes"] }, async ({ page }) => {
    const t = tag("PWA");
    await makeContact(new Api(), { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
    const replies: { url: string; cache: string | undefined }[] = [];
    page.on("response", (r) => {
      if (r.url().startsWith(API_URL) && r.request().method() !== "OPTIONS") replies.push({ url: r.url(), cache: r.headers()["cache-control"] });
    });
    await page.goto(`/customers?q=${encodeURIComponent(t)}`);
    await page.getByRole("link", { name: `${t} CUST` }).click();
    await expect(page.getByRole("heading", { level: 1, name: `${t} CUST` })).toBeVisible();
    expect(replies.length).toBeGreaterThan(1);
    expect(replies.filter((r) => r.cache !== "no-store")).toEqual([]);
    const kept = await page.evaluate(async (name) => ({
      workers: (await navigator.serviceWorker.getRegistrations()).length,
      caches: await caches.keys(),
      stored: JSON.stringify({ ...localStorage, ...sessionStorage }).includes(name),
    }), `${t} CUST`);
    expect(kept).toEqual({ workers: 0, caches: [], stored: false });
  });
});
