import { expect, test, type Page } from "@playwright/test";
import { Api, fakeGstin, makeContact, makeItem, tag, type Item } from "./api";
import { addItemLine, addRawLine, changeSupplier, chooseSupplier, gst, gstShown, liveTotal, savePurchase } from "./pages";
import { runs } from "./repeat";

type Detail = { invoice: { grandTotal: number; cgst: number; sgst: number; igst: number }; lines: { gstRateBp: number }[] };
const NOTE = "Supplier has no GSTIN";

async function setup(i: number) {
  const api = new Api();
  const t = tag(`GST${i}`);
  const withGstin = await makeContact(api, { name: `${t} REG`, contactType: "supplier", city: "Agra", gstin: fakeGstin("09") });
  const noGstin = await makeContact(api, { name: `${t} UNREG`, contactType: "supplier", city: "Agra", stateCode: "09" });
  const item = await makeItem(api, `${t} KURTA`, 0);
  // Per-piece value below ₹2,500 -> rule 5%; above -> 18% (rule from 22 Sep 2025).
  const rate = i % 2 ? `${2600 + i * 50}` : `${500 + i * 75}`;
  const ruleLabel = i % 2 ? "As per rule (18%)" : "As per rule (5%)";
  return { api, t, withGstin, noGstin, item, rate, ruleLabel };
}

async function lines(page: Page, item: Item, rate: string, rawGst?: string) {
  await addItemLine(page, 1, item, "4", rate);
  await addRawLine(page, 2, { description: "Cotton fabric", hsn: "5208", qty: "45.5", unit: "mtr", rate: "120.50", gst: rawGst });
}

async function expectLocked(page: Page) {
  for (const n of [1, 2]) {
    await expect(gst(page, n)).toBeDisabled();
    expect(await gstShown(page, n)).toBe("0%");
  }
  await expect(page.getByText(NOTE, { exact: true })).toHaveCount(2);
}

async function saved(api: Api, id: string) {
  return api.get<Detail>(`/purchases/${id}`);
}

for (const i of runs) {
  test.describe(`GST cases #${i + 1}`, () => {
    test("a) no supplier: not locked, items as per rule, raw material needs a rate", { tag: ["@gst", "@purchases"] }, async ({ page }) => {
      const s = await setup(i);
      await page.goto("/purchases/new");
      // The page starts in the supplier search with its list open; close it, as a person would.
      await expect(page.getByRole("combobox", { name: "Supplier" })).toBeFocused();
      await page.keyboard.press("Escape");
      await lines(page, s.item, s.rate);
      await expect(gst(page, 1)).toBeEnabled();
      await expect.poll(() => gstShown(page, 1)).toBe(s.ruleLabel);
      await expect(gst(page, 2)).toBeEnabled();
      expect(await gstShown(page, 2)).toBe("Choose");
      await expect(page.getByText(NOTE)).toHaveCount(0);
      await expect(page.getByText("1 line is not complete yet")).toBeVisible();

      await gst(page, 2).selectOption({ label: "12%" });
      const before = await liveTotal(page);
      await chooseSupplier(page, s.withGstin); // same state, GSTIN: the total must not move
      expect(await liveTotal(page)).toBe(before);
      const id = await savePurchase(page, `${s.t.slice(4)}-A`);
      expect((await saved(s.api, id)).invoice.grandTotal).toBe(before);
    });

    test("b) supplier with GSTIN: unlocked, picked rates count", { tag: ["@gst", "@purchases"] }, async ({ page }) => {
      const s = await setup(i);
      await page.goto("/purchases/new");
      await chooseSupplier(page, s.withGstin);
      await lines(page, s.item, s.rate, "12%");
      await expect.poll(() => gstShown(page, 1)).toBe(s.ruleLabel);
      const pickRate = i % 3 === 0 ? undefined : ["28%", "0%"][i % 2];
      if (pickRate) {
        await gst(page, 1).selectOption({ label: pickRate });
        // The rule's rate stays on its option after another rate is picked.
        await expect(gst(page, 1).locator("option").first()).toHaveText(s.ruleLabel);
      }
      await expect(page.getByText(NOTE)).toHaveCount(0);
      const shown = await liveTotal(page);
      const id = await savePurchase(page, `${s.t.slice(4)}-B`);
      const doc = await saved(s.api, id);
      expect(doc.invoice.grandTotal).toBe(shown);
      expect(doc.lines[1].gstRateBp).toBe(1200);
      if (pickRate) expect(doc.lines[0].gstRateBp).toBe(Number(pickRate.replace("%", "")) * 100);
    });

    test("c) supplier without GSTIN: every line locked at 0% with the note", { tag: ["@gst", "@purchases"] }, async ({ page }) => {
      const s = await setup(i);
      await page.goto("/purchases/new");
      await chooseSupplier(page, s.noGstin);
      await lines(page, s.item, s.rate);
      await expectLocked(page);
      await expect(page.getByText(/^CGST 0%/)).toBeVisible();
      const shown = await liveTotal(page);
      const id = await savePurchase(page, `${s.t.slice(4)}-C`);
      const doc = await saved(s.api, id);
      expect(doc.invoice.grandTotal).toBe(shown);
      expect(doc.invoice.cgst + doc.invoice.sgst + doc.invoice.igst).toBe(0);
      expect(doc.lines.map((l) => l.gstRateBp)).toEqual([0, 0]);
    });

    test("d) switching b->c->b (odd runs then ->c again): choices come back, saved = shown", { tag: ["@gst", "@purchases"] }, async ({ page }) => {
      const s = await setup(i);
      const endsLocked = i % 2 === 1; // even runs end on b, odd runs end on c
      await page.goto("/purchases/new");
      await chooseSupplier(page, s.withGstin);
      await lines(page, s.item, s.rate, "12%");
      await gst(page, 1).selectOption({ label: "18%" });
      const withGst = await liveTotal(page);

      await changeSupplier(page, s.noGstin);
      await expectLocked(page);
      const withoutGst = await liveTotal(page);
      expect(withoutGst).toBeLessThan(withGst);

      await changeSupplier(page, s.withGstin);
      expect(await gstShown(page, 1)).toBe("18%");
      expect(await gstShown(page, 2)).toBe("12%");
      expect(await liveTotal(page)).toBe(withGst);

      if (endsLocked) {
        await changeSupplier(page, s.noGstin);
        await expectLocked(page);
      }
      const shown = await liveTotal(page);
      expect(shown).toBe(endsLocked ? withoutGst : withGst);
      const id = await savePurchase(page, `${s.t.slice(4)}-D`);
      const doc = await saved(s.api, id);
      expect(doc.invoice.grandTotal).toBe(shown);
      expect(doc.lines.map((l) => l.gstRateBp)).toEqual(endsLocked ? [0, 0] : [1800, 1200]);
    });
  });
}
