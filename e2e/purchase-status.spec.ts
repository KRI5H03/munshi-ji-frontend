import { expect, test } from "@playwright/test";
import { Api, makeContact, makeItem, tag } from "./api";
import { runs } from "./repeat";

for (const i of runs) {
  test.describe(`purchase status #${i + 1}`, () => {
    test("the list says Paid, Unpaid or Cancelled, and follows a payment", { tag: ["@purchases", "@fixes"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`ST${i}`);
      const s = await makeContact(api, { name: `${t} MILLS`, contactType: "supplier", city: "Surat", stateCode: "24" });
      const item = await makeItem(api, `${t} KURTA`, 10);
      const buy = async (no: string, extra: object = {}) =>
        (
          await api.post<{ invoice: { id: string } }>("/purchases", {
            date: "2026-12-01",
            supplierContactId: s.id,
            supplierInvoiceNo: no,
            lines: [{ kind: "item", itemId: item.id, qtyMilli: 1000, rate: 50_000 }],
            ...extra,
          })
        ).invoice.id;
      const open = await buy("OPEN-1");
      await buy("PAID-1", { paid: { mode: "cash" } });
      await api.post(`/purchases/${await buy("GONE-1")}/cancel`, { reason: "test" });

      await page.goto(`/purchases?q=${encodeURIComponent(t)}`);
      const status = (no: string) => page.locator("table tbody tr").filter({ hasText: no }).locator("td").nth(4);
      await expect(page.locator("table tbody tr")).toHaveCount(3);
      await expect(status("OPEN-1")).toHaveText("Unpaid");
      await expect(status("PAID-1")).toHaveText("Paid");
      await expect(status("GONE-1")).toHaveText("Cancelled");
      await expect(page.getByText("Entered", { exact: true })).toHaveCount(0);

      await page.getByRole("link", { name: /Open bill OPEN-1/ }).click();
      await page.waitForURL(`**/purchases/${open}`);
      await page.getByRole("button", { name: "Mark bill OPEN-1 as paid" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Mark as paid" }).click();
      await expect(page.getByText(/^Paid on/)).toBeVisible();
      await page.goBack();
      await expect(status("OPEN-1")).toHaveText("Paid");
    });
  });
}
