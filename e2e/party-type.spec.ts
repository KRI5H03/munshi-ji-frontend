import { expect, test } from "@playwright/test";
import { Api, makeContact, makeItem, tag } from "./api";
import { runs } from "./repeat";

for (const i of runs) {
  test.describe(`party type #${i + 1}`, () => {
    test("Edit: Customer with a bill cannot become Supplier, and says why; Both is fine", { tag: ["@customers", "@fixes"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`TY${i}`);
      const c = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 10);
      await api.post("/sales", { date: "2026-12-01", billedToContactId: c.id, lines: [{ itemId: item.id, qty: 1, rate: 100_000 }] });
      await page.goto(`/customers/${c.id}/edit`);
      await page.getByText("Supplier", { exact: true }).click();
      await page.getByRole("button", { name: "Save changes" }).click();
      const why = `Can't change ${c.name} to Supplier: it still has 1 sale bill as a customer, which would be hidden. Choose Both instead.`;
      await expect(page.getByRole("alert").filter({ hasText: why })).toBeVisible();
      await page.getByText("Both", { exact: true }).click();
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.waitForURL(`**/customers/${c.id}`);
      await expect(page.getByText(/Customer and supplier/)).toBeVisible();
      await expect(page.getByRole("tab", { name: "Sales bills" })).toBeVisible();
    });
  });
}
