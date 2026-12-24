import { expect, test } from "@playwright/test";
import { Api, fakeGstin, makeContact, makeItem, paise, stockOf, tag } from "./api";
import { runs } from "./repeat";

type Invoice = { id: string; grandTotal: number; status: string };

for (const i of runs) {
  test.describe(`cancel purchase #${i + 1}`, () => {
    test("refused while its items are sold, then cancels and takes the stock back", { tag: ["@cancel", "@purchases"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`CAN${i}`);
      const supplier = await makeContact(api, { name: `${t} SUP`, contactType: "supplier", city: "Agra", gstin: fakeGstin("09") });
      const customer = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 0);
      const q = 3 + i;
      const { invoice } = await api.post<{ invoice: Invoice }>("/purchases", {
        date: "2026-12-01",
        supplierContactId: supplier.id,
        supplierInvoiceNo: `${t.slice(4)}-X`,
        lines: [
          { kind: "item", itemId: item.id, qtyMilli: q * 1000, rate: 50_000 + i * 1_000 },
          { kind: "free", description: "Thread", hsnCode: "5204", qtyMilli: 2_500 + i, unit: "KG", rate: 30_000, gstRateBp: 1200 },
        ],
      });
      // Sell one piece: now only q-1 are left, but this bill added q.
      await api.post("/sales", { date: "2026-12-01", billedToContactId: customer.id, lines: [{ itemId: item.id, qty: 1, rate: 60_000 }] });

      await page.goto(`/purchases/${invoice.id}`);
      await expect(page.getByRole("heading", { name: /^Purchase/ })).toBeVisible();
      // The screen total is the saved total.
      const header = await page.getByRole("heading", { name: /^Purchase/ }).locator("xpath=following-sibling::p").textContent();
      expect(paise(header)).toBe(invoice.grandTotal);

      const cancel = async (reason: string) => {
        await page.getByRole("button", { name: "Cancel purchase" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("textbox", { name: "Reason" }).fill(reason);
        await dialog.getByRole("button", { name: "Cancel purchase" }).click();
        return dialog;
      };

      const dialog = await cancel(`E2E refused ${i}`);
      await expect(dialog.getByRole("alert")).toContainText(`Cannot cancel: only ${q - 1} of ${item.designNo} left, but this bill added ${q}.`);
      await dialog.getByRole("button", { name: "Keep purchase" }).click();
      expect((await api.get<{ invoice: Invoice }>(`/purchases/${invoice.id}`)).invoice.status).toBe("active");
      expect(await stockOf(api, item.id)).toBe(q - 1);

      // Buy one more, then the cancel goes through.
      await api.post("/purchases", {
        date: "2026-12-01",
        supplierContactId: supplier.id,
        supplierInvoiceNo: `${t.slice(4)}-TOP`,
        lines: [{ kind: "item", itemId: item.id, qtyMilli: 1000, rate: 50_000 }],
      });
      await page.reload();
      await cancel(`E2E ok ${i}`);
      await expect(page.getByRole("status").filter({ hasText: "Cancelled on" })).toBeVisible();
      await expect(page.getByText("Its item pieces were taken back out of stock.")).toBeVisible();
      expect((await api.get<{ invoice: Invoice }>(`/purchases/${invoice.id}`)).invoice.status).toBe("cancelled");
      expect(await stockOf(api, item.id)).toBe(0);
    });
  });
}
