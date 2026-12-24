import { expect, test } from "@playwright/test";
import { Api, fakeGstin, makeContact, makeItem, stockOf, tag } from "./api";
import { choose, liveTotal } from "./pages";
import { runs } from "./repeat";

const DISCOUNTS: [string, string][] = [["", ""], ["10", ""], ["10", "4.762"]];

for (const i of runs) {
  test.describe(`sale bill #${i + 1}`, () => {
    test("new sale bill: screen total = saved total, stock goes down", { tag: "@sales" }, async ({ page }) => {
      const api = new Api();
      const t = tag(`SALE${i}`);
      const kind = i % 3;
      const customer = await makeContact(api, {
        name: `${t} CUST`,
        contactType: "customer",
        city: "Agra",
        ...(kind === 0 ? { gstin: fakeGstin("09") } : kind === 1 ? { gstin: fakeGstin("07") } : { stateCode: "09" }),
      });
      const item = await makeItem(api, `${t} KURTA`, 40);
      const qty = 1 + (i % 7);
      const rate = `${450 + i * 137}.${String((i * 25) % 100).padStart(2, "0")}`;
      const [d1, d2] = DISCOUNTS[i % 3];

      await page.goto("/bills/new");
      await choose(page, "Customer", customer.name, customer.name);
      await choose(page, /Add (another )?item/, item.designNo, item.designNo);
      await page.getByRole("textbox", { name: "Pieces, line 1" }).fill(String(qty));
      await page.getByRole("textbox", { name: "Rate in rupees, line 1" }).fill(rate);
      if (d1) await page.getByLabel("Discount 1 (%)").fill(d1);
      if (d2) await page.getByLabel("Discount 2 (%)").fill(d2);
      await expect(page.getByText(kind === 1 ? /^IGST/ : /^CGST/).first()).toBeVisible();

      const shown = await liveTotal(page);
      await page.getByRole("button", { name: /Save bill/ }).click();
      await page.waitForURL(/\/bills\/[0-9a-f-]{36}$/);
      const id = page.url().split("/").at(-1)!;
      const saved = await api.get<{ invoice: { grandTotal: number; igst: number; cgst: number } }>(`/sales/${id}`);

      expect(saved.invoice.grandTotal).toBe(shown);
      expect(kind === 1 ? saved.invoice.igst > 0 && saved.invoice.cgst === 0 : saved.invoice.igst === 0).toBe(true);
      expect(await stockOf(api, item.id)).toBe(40 - qty);
      await expect(page.getByText(new Intl.NumberFormat("en-IN").format(shown / 100)).first()).toBeVisible();
    });
  });
}
