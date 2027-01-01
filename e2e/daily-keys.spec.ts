// Shortcut keys, pressed with Windows key codes in Chrome, and slim rows.
import { expect, test, type Page } from "@playwright/test";
import { makeContact, ownFirm, paise, tag } from "./api";
import { runs } from "./repeat";

/** The raw key events a Windows keyboard sends (virtual key code + scan code). */
const WINDOWS = {
  F6: { vk: 0x75, scan: 0x40, text: undefined, shift: false },
  F8: { vk: 0x77, scan: 0x42, text: undefined, shift: false },
  F9: { vk: 0x78, scan: 0x43, text: undefined, shift: false },
  ArrowDown: { vk: 0x28, scan: 0xe050, text: undefined, shift: false },
  ArrowUp: { vk: 0x26, scan: 0xe048, text: undefined, shift: false },
  Enter: { vk: 0x0d, scan: 0x1c, text: "\r", shift: false },
  Escape: { vk: 0x1b, scan: 0x01, text: undefined, shift: false },
  "?": { vk: 0xbf, scan: 0x35, text: "?", shift: true, code: "Slash" },
} as const;

async function winKeys(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return async (key: keyof typeof WINDOWS) => {
    const k = WINDOWS[key];
    const base = { key, code: "code" in k ? k.code : key, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.scan, modifiers: k.shift ? 8 : 0 };
    await cdp.send("Input.dispatchKeyEvent", { type: k.text ? "keyDown" : "rawKeyDown", ...base, ...(k.text ? { text: k.text } : {}) });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  };
}

for (const i of runs) {
  test.describe(`keys #${i + 1}`, () => {
    test("Esc right after Enter goes back, though the cursor is still on the hidden row", { tag: ["@daily", "@keys", "@summary"] }, async ({ page }) => {
      const api = await ownFirm(page, `${tag(`KEF${i}`)} FIRM`);
      await api.patch("/businesses/profile", { trackStock: false });
      const c = await makeContact(api, { name: "FAST CUST", contactType: "customer", city: "Agra", stateCode: "09" });
      const { item } = await api.post<{ item: { id: string } }>("/items", { description: "FAST KURTA", hsnCode: "62114290", unit: "PCS" });
      const { invoice } = await api.post<{ invoice: { invoiceNo: string } }>("/sales", { date: "2026-05-01", billedToContactId: c.id, lines: [{ itemId: item.id, qty: 1, rate: 100000 }], discounts: [] });
      await page.goto("/bills");
      await page.locator("tr[data-row]").first().focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".sheet").filter({ hasText: invoice.invoiceNo }).first()).toBeVisible();
      await page.evaluate(() => {
        // The browser takes the cursor off a hidden row a moment late; hold it there for this key press.
        const row = document.querySelector("tr[data-row]")!;
        if (row.checkVisibility()) throw new Error("the list should be hidden");
        Object.defineProperty(document, "activeElement", { configurable: true, get: () => row });
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        delete (document as { activeElement?: Element }).activeElement;
      });
      await expect(page).toHaveURL(/\/bills$/);
    });

    test("F8, F9, F6, ? and list keys work; nothing fires while typing", { tag: ["@daily", "@keys"] }, async ({ page }) => {
      const t = tag(`KEY${i}`);
      const api = await ownFirm(page, `${t} FIRM`);
      await api.patch("/businesses/profile", { trackStock: false });
      const c = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      await api.put(`/contacts/${c.id}/opening-balance`, { side: "customer", amount: 500000, asOn: "2026-04-01" });
      const { item } = await api.post<{ item: { id: string } }>("/items", { description: `${t} KURTA`, hsnCode: "62114290", unit: "PCS" });
      const ids: string[] = [];
      for (const day of ["01", "02", "03"]) {
        const { invoice } = await api.post<{ invoice: { id: string } }>("/sales", { date: `2026-05-${day}`, billedToContactId: c.id, lines: [{ itemId: item.id, qty: 1, rate: 100000 }], discounts: [] });
        ids.unshift(invoice.id); // newest first, like the list
      }
      const press = await winKeys(page);
      const rows = page.locator("tr[data-row]");
      const box = page.getByRole("searchbox");

      await page.goto("/bills");
      await expect(rows).toHaveCount(3);

      // Typing: nothing fires, "?" goes in the box.
      await box.click();
      for (const k of ["F8", "F9", "F6", "ArrowDown"] as const) await press(k);
      await press("?");
      await expect(box).toHaveValue("?");
      await expect(page).toHaveURL(/\/bills(\?|$)/);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await box.fill("");
      await expect(rows).toHaveCount(3);
      await box.blur();

      await press("?");
      await expect(page.getByRole("dialog", { name: "Keys" })).toContainText("Receive payment");
      await press("F8"); // not over an open box
      await expect(page).toHaveURL(/\/bills(\?|$)/);
      await press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);

      // Arrows, Enter, Esc.
      await press("ArrowDown");
      await expect(rows.nth(0)).toBeFocused();
      await press("ArrowDown");
      await press("ArrowDown");
      await press("ArrowDown"); // stays on the last
      await expect(rows.nth(2)).toBeFocused();
      await press("ArrowUp");
      await expect(rows.nth(1)).toBeFocused();
      await press("Enter");
      await page.waitForURL(`**/bills/${ids[1]}`);
      await expect(page.locator(".sheet").first()).toBeVisible();
      await press("Escape");
      await page.waitForURL(/\/bills(\?|$)/);
      await expect(rows).toHaveCount(3);
      await press("ArrowDown"); // goes on from the bill just opened
      await expect(rows.nth(1)).toBeFocused();
      await press("Escape");
      await expect(rows.nth(1)).not.toBeFocused();

      // F6 away from a party asks who paid; the money clears the opening balance first.
      await press("F6");
      const dialog = page.getByRole("dialog");
      const who = dialog.getByRole("combobox", { name: "Customer" });
      await expect(who).toBeFocused();
      await who.pressSequentially(c.name);
      await dialog.getByRole("option").filter({ hasText: c.name }).click();
      await dialog.getByLabel("Amount received (₹)").fill("1000");
      await expect(dialog.getByRole("region", { name: "What this payment clears" })).toContainText("Opening balance");
      await dialog.getByRole("button", { name: "Save receipt" }).click();
      await expect(dialog).toHaveCount(0);

      // On the party's page F6 opens it for that party at once. 5,000 + 3 x 1,050 - 1,000 = 7,150.
      await page.goto(`/customers/${c.id}`);
      expect(paise(await page.getByTestId("customer-owed").textContent())).toBe(715000);
      await press("F6");
      await expect(dialog.getByLabel("Amount received (₹)")).toBeFocused();
      await press("Escape");
      await expect(dialog).toHaveCount(0);

      await press("F9");
      await page.waitForURL("**/purchases/new");
      await page.goto("/items");
      await expect(rows).toHaveCount(1);
      await press("F8");
      await page.waitForURL("**/bills/new");
      // A half-typed bill is not lost: Esc asks first.
      await page.getByLabel("Discount 1 (%)").fill("10");
      await page.getByLabel("Discount 1 (%)").blur();
      await press("Escape");
      await expect(page.getByRole("dialog", { name: "Discard changes?" })).toBeVisible();
    });

    test("slim rows: about 20 on a full screen", { tag: ["@daily", "@keys"] }, async ({ page }) => {
      const t = tag(`SLM${i}`);
      const api = await ownFirm(page, `${t} FIRM`);
      await Promise.all(Array.from({ length: 25 }, (_, n) => makeContact(api, { name: `${t} P${n}`, contactType: "customer", city: "Agra", stateCode: "09" })));
      await page.setViewportSize({ width: 1920, height: 950 }); // Chrome on a 1080p screen
      await page.goto("/customers");
      const rows = page.locator("tr[data-row]");
      await expect(rows).toHaveCount(20); // one page
      const bottoms = await rows.evaluateAll((all) => all.map((r) => r.getBoundingClientRect().bottom));
      expect(bottoms.filter((b) => b <= 950).length).toBeGreaterThanOrEqual(20);
    });
  });
}
