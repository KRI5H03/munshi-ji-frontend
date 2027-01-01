import { expect, test } from "@playwright/test";
import { Api, makeContact, makeItem, tag } from "./api";
import { runs } from "./repeat";

for (const i of runs) {
  test.describe(`no Aadhaar #${i + 1}`, () => {
    test("not on the party form, not on the printed bill; PAN still is", { tag: ["@customers", "@fixes"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`NA${i}`);
      const c = await makeContact(api, { name: `${t} PARTY`, contactType: "customer", city: "Agra", stateCode: "09", pan: "ABCDE1234F" });
      const item = await makeItem(api, `${t} KURTA`, 10);
      const { invoice } = await api.post<{ invoice: { id: string } }>("/sales", {
        date: "2026-12-01",
        billedToContactId: c.id,
        lines: [{ itemId: item.id, qty: 1, rate: 100_000 }],
      });

      await page.goto(`/customers/${c.id}/edit`);
      await expect(page.getByLabel("PAN (optional)")).toHaveValue("ABCDE1234F");
      await expect(page.getByText(/aadhaar/i)).toHaveCount(0);

      await page.goto(`/bills/${invoice.id}`);
      await expect(page.locator(".sheet").first().getByText("ABCDE1234F").first()).toBeVisible();
      await expect(page.getByText(/aadhaar/i)).toHaveCount(0);
    });
  });
}
