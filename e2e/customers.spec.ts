import { expect, test } from "@playwright/test";
import { Api, fakeGstin, makeContact, tag } from "./api";
import { runs } from "./repeat";

for (const i of runs) {
  test.describe(`customers filter #${i + 1}`, () => {
    test("All / Customers / Suppliers, with Both in each; columns name, city, owed", { tag: "@customers" }, async ({ page }) => {
      const api = new Api();
      const t = tag(`CF${i}`);
      // A different mix each run.
      const mix = { customer: 1 + (i % 3), supplier: 1 + ((i + 1) % 3), both: i % 2 };
      for (const [type, n] of Object.entries(mix)) {
        for (let k = 0; k < n; k++) {
          await makeContact(api, {
            name: `${t} ${type.toUpperCase()} ${k}`,
            contactType: type,
            city: "Agra",
            ...(k % 2 ? { gstin: fakeGstin("09") } : { stateCode: "09" }),
          });
        }
      }
      await page.goto("/customers");
      await page.getByLabel("Search customers and suppliers").fill(t);
      const rows = page.locator("table tbody tr").filter({ hasText: t });
      const show = page.getByRole("radiogroup", { name: "Show" });

      await show.getByRole("radio", { name: "All" }).click();
      await expect(rows).toHaveCount(mix.customer + mix.supplier + mix.both);
      await show.getByRole("radio", { name: "Customers" }).click();
      await expect(rows).toHaveCount(mix.customer + mix.both);
      await show.getByRole("radio", { name: "Suppliers" }).click();
      await expect(rows).toHaveCount(mix.supplier + mix.both);
      // The list is just name, city, owed. New parties owe nothing: a dash.
      await show.getByRole("radio", { name: "All" }).click();
      await expect(page.locator("table thead th")).toHaveText(["Name", "City", "Owed"]);
      const owedCells = await rows.locator("td:nth-child(3)").allTextContents();
      expect(owedCells.every((c) => c.trim() === "—")).toBe(true);
    });
  });
}
