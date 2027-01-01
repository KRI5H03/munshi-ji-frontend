import { expect, test } from "@playwright/test";
import { makeContact, makeItem, ownFirm, tag } from "./api";
import { runs } from "./repeat";

const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

for (const i of runs) {
  test.describe(`customers sorting #${i + 1}`, () => {
    test("name, most bills this month, owes us most, we owe most; also on page 2", { tag: ["@customers", "@fixes"] }, async ({ page }) => {
      const t = tag(`SORT${i}`);
      const api = await ownFirm(page, `${t} FIRM`);
      const item = await makeItem(api, `${t} KURTA`, 1000);
      // 22 parties, so the list has 2 pages of 20. ZED and YAK sort last by name.
      const plain = Array.from({ length: 19 }, (_, k) => ({ name: `P${String(k).padStart(2, "0")}`, contactType: "customer" }));
      const made: Record<string, string> = {};
      for (const p of [...plain, { name: "XAN", contactType: "supplier" }, { name: "YAK", contactType: "customer" }, { name: "ZED", contactType: "customer" }]) {
        made[p.name] = (await makeContact(api, { ...p, city: "Agra", stateCode: "09" })).id;
      }
      const sell = (name: string, rate: number) =>
        api.post("/sales", { date: today, billedToContactId: made[name], lines: [{ itemId: item.id, qty: 1, rate }] });
      // ZED: 2 small bills (₹105 each). YAK: 1 big bill (₹2,100). XAN: we owe ₹500.
      await sell("ZED", 10_000);
      await sell("ZED", 10_000);
      await sell("YAK", 200_000);
      await api.post("/purchases", { date: today, supplierContactId: made.XAN, supplierInvoiceNo: "X-1", lines: [{ kind: "item", itemId: item.id, qtyMilli: 1000, rate: 50_000 }] });

      await page.goto("/customers");
      const rows = page.locator("table tbody tr");
      const sort = page.getByLabel("Sort by");
      await expect(rows).toHaveCount(20);
      await expect(rows.first()).toContainText("P00");

      await sort.selectOption("Most bills this month");
      await expect(rows.nth(0)).toContainText("ZED");
      await expect(rows.nth(0)).toContainText("2 bills this month");
      await expect(rows.nth(1)).toContainText("XAN"); // 1 bill each: A to Z
      await expect(rows.nth(2)).toContainText("YAK");

      await sort.selectOption("Owes us most");
      await expect(rows.nth(0)).toContainText("₹2,100.00");
      await expect(rows.nth(0)).toContainText("YAK");
      await expect(rows.nth(1)).toContainText("ZED");

      // Page 2 keeps the sort: the two who owe are on page 1, so the last names A to Z are left.
      await page.getByRole("navigation", { name: "Customers pages" }).getByRole("link", { name: "Page 2" }).click();
      await expect(page).toHaveURL(/sort=owes_us/);
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0)).toContainText("P18");
      await expect(rows.nth(1)).toContainText("XAN");

      // Choosing another sort goes back to page 1.
      await sort.selectOption("We owe most");
      await expect(rows).toHaveCount(20);
      await expect(rows.nth(0)).toContainText("XAN");
      await expect(rows.nth(0)).toContainText("We owe ₹500.00");
      await page.reload();
      await expect(sort).toHaveValue("we_owe");
      await expect(rows.nth(0)).toContainText("XAN");
    });
  });
}

test("searching and then sorting at once keeps both, also on a slow line", { tag: ["@customers", "@fixes"] }, async ({ page }) => {
  await page.goto("/customers");
  await expect(page.locator("table tbody tr").first()).toBeVisible();
  // The address changes only when the server answers: slow that down.
  await page.route(/[?&]_rsc=/, async (route) => {
    await new Promise((ok) => setTimeout(ok, 600));
    await route.continue();
  });
  await page.getByLabel("Search customers and suppliers").fill("E2E");
  await page.getByLabel("Sort by").selectOption("Owes us most"); // the search reaches the address 0.3 s after this
  await expect(page).toHaveURL(/q=E2E/);
  await expect(page).toHaveURL(/sort=owes_us/);
  await expect(page.getByLabel("Sort by")).toHaveValue("owes_us");
});
