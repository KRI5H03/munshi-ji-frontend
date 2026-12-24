import { expect, test } from "@playwright/test";
import { Api, fakeGstin, makeContact, makeItem, stockOf, tag } from "./api";
import { addItemLine, addRawLine, chooseSupplier, gstShown, liveTotal, savePurchase } from "./pages";
import { runs } from "./repeat";

type Detail = {
  invoice: { grandTotal: number; igst: number; cgst: number; discounts: unknown[] };
  lines: { itemId: string | null; qtyMilli: number; unit: string; gstRateBp: number }[];
};
const SLABS = ["0%", "5%", "12%", "18%", "28%", "40%"];
const UNITS = ["mtr", "kg", "roll", "doz", "gross", "pcs"];

for (const i of runs) {
  test.describe(`purchase #${i + 1}`, () => {
    test("item line + raw-material line (3-decimal qty): screen total = saved, stock only for the item", { tag: "@purchases" }, async ({ page }) => {
      const api = new Api();
      const t = tag(`PUR${i}`);
      const supplier = await makeContact(api, {
        name: `${t} SUP`,
        contactType: i % 3 === 2 ? "both" : "supplier",
        city: "Surat",
        gstin: fakeGstin(i % 2 ? "24" : "09"),
      });
      const opening = i % 4;
      const item = await makeItem(api, `${t} SHIRT`, opening);
      const pieces = 2 + i;
      // 3 decimals, never a whole number: 12.125, 13.250, ...
      const qtyMilli = (12 + i) * 1000 + 125 * ((i % 7) + 1);
      const qty = `${Math.trunc(qtyMilli / 1000)}.${String(qtyMilli % 1000).padStart(3, "0")}`;
      const unit = UNITS[i % UNITS.length];

      await page.goto("/purchases/new");
      await chooseSupplier(page, supplier);
      await addItemLine(page, 1, item, String(pieces), `${300 + i * 410}`);
      await expect.poll(() => gstShown(page, 1)).toMatch(/^As per rule \(\d+%\)$/);
      await addRawLine(page, 2, { description: `${t} fabric`, hsn: "5208", qty, unit, rate: `${80 + i}.50`, gst: SLABS[i % 6] });
      if (i % 3) await page.getByLabel("Discount 1 (%)").fill(String(2 + i));
      await expect(page.getByText(i % 2 ? /^IGST/ : /^CGST/).first()).toBeVisible();

      const shown = await liveTotal(page);
      const id = await savePurchase(page, `${t.slice(4)}-B`);
      const saved = await api.get<Detail>(`/purchases/${id}`);

      expect(saved.invoice.grandTotal).toBe(shown);
      expect(saved.lines[0]).toMatchObject({ itemId: item.id, qtyMilli: pieces * 1000 });
      expect(saved.lines[1]).toMatchObject({ itemId: null, qtyMilli, unit: unit.toUpperCase() });
      expect(saved.lines[1].gstRateBp).toBe(Number(SLABS[i % 6].replace("%", "")) * 100);
      expect(await stockOf(api, item.id)).toBe(opening + pieces);
      // The purchase page shows the same figures.
      await expect(page.locator("td").getByText("Raw material", { exact: true })).toBeVisible();
      await expect(page.getByText(`${qty.replace(/0+$/, "").replace(/\.$/, "")} ${unit}`)).toBeVisible();
      await expect(page.getByText(new Intl.NumberFormat("en-IN").format(shown / 100)).first()).toBeVisible();
    });
  });
}
