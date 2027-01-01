// The Summary pages: opening GST credit, years, months, one month's bills, GST to pay, Print and Excel.
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { makeContact, ownFirm, tag, type Api } from "./api";
import { runs } from "./repeat";

const GST = ["@summary", "@gst"];

type Saved = { invoice: { id: string; invoiceNo: string; supplierInvoiceNo: string } };

/** A firm with known bills: see the amounts beside each one. */
async function firmWithBills(page: Page, name: string) {
  const api: Api = await ownFirm(page, `${name} FIRM`);
  await api.patch("/businesses/profile", { trackStock: false });
  const local = await makeContact(api, { name: `${name} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
  const delhi = await makeContact(api, { name: `${name} DELHI`, contactType: "customer", city: "Delhi", stateCode: "07" });
  const supplier = await makeContact(api, { name: `${name} MILL`, contactType: "supplier", city: "Agra", stateCode: "09", gstin: "09ABCDE1234F1Z5" });
  const { item } = await api.post<{ item: { id: string } }>("/items", { description: `${name} KURTA`, hsnCode: "62114290", unit: "PCS" });
  let n = 0;
  const sell = async (date: string, rupees: number, to = local.id) =>
    (await api.post<Saved>("/sales", { date, billedToContactId: to, lines: [{ itemId: item.id, qty: 1, rate: rupees * 100 }], discounts: [] })).invoice;
  const buy = async (date: string, rupees: number) =>
    (await api.post<Saved>("/purchases", {
      date,
      supplierContactId: supplier.id,
      supplierInvoiceNo: `M-${++n}`,
      lines: [{ kind: "free", description: "CLOTH", hsnCode: "5208", unit: "MTR", qtyMilli: 1000, rate: rupees * 100, gstRateBp: 500 }],
      paid: { mode: "cash" },
    })).invoice;
  await sell("2026-03-31", 1000); //  year before: 1,050.00
  const april = await sell("2026-04-10", 2000); // 2,100.00 = 2,000 + C50 + S50
  await sell("2026-04-11", 1000, delhi.id); //    1,050.00 = 1,000 + I50
  const purchase = await buy("2026-04-12", 400); // 420.00 =   400 + C10 + S10, paid
  await sell("2026-08-05", 3000); //               3,540.00 = 3,000 + C270 + S270 (18%)
  const wrong = await sell("2026-04-13", 900);
  await api.post(`/sales/${wrong.id}/cancel`, { reason: "test" });
  await api.post("/payments/receive", { contactId: local.id, date: "2026-05-01", amount: 50_000, kasar: 1_000, mode: "cash" }); // 500.00 in hand
  return { api, april, purchase, sell };
}

for (const i of runs) {
  test.describe(`summary #${i + 1}`, () => {
    test("opening GST credit: set, correct, remove in Firm settings", { tag: GST }, async ({ page }) => {
      await ownFirm(page, `${tag(`GOP${i}`)} FIRM`);
      await page.goto("/settings");
      await page.getByRole("button", { name: "Set opening GST credit" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("As on the 1st of").selectOption("June");
      await dialog.getByLabel("Year").selectOption("2026");
      await dialog.getByLabel("CGST").fill("12x");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog.getByText("Enter an amount, like 1500.50")).toBeVisible();
      await dialog.getByLabel("CGST").fill("1,500.50");
      await dialog.getByLabel("IGST").fill("200");
      await dialog.getByRole("button", { name: "Save" }).click();
      const line = page.getByTestId("gst-opening");
      await expect(line).toHaveText("1 June 2026: CGST ₹1,500.50, SGST ₹0.00, IGST ₹200.00");
      await page.reload();
      await expect(line).toContainText("₹1,500.50");

      await page.getByRole("button", { name: "Edit opening GST credit" }).click();
      await expect(dialog.getByLabel("CGST")).toHaveValue("1500.50");
      await dialog.getByLabel("SGST").fill("7");
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(line).toContainText("SGST ₹7.00");
      await page.getByRole("button", { name: "Edit opening GST credit" }).click();
      await dialog.getByRole("button", { name: "Remove" }).click();
      await expect(page.getByText("None set.")).toBeVisible();
    });

    test("years: in the menu for the owner, one row a year, Enter opens it, Esc comes back", { tag: ["@summary"] }, async ({ page }) => {
      await firmWithBills(page, tag(`SYR${i}`));
      await page.goto("/bills");
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Summary" }).click();
      const table = page.getByRole("table", { name: "Financial years" });
      await expect(table.locator("tbody tr")).toHaveText([/^2026-276,690.00420.00690.0020.00$/, /^2025-261,050.000.0050.000.00$/]);
      await expect(table.locator("tfoot tr")).toHaveText("All years7,740.00420.00740.0020.00");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.waitForURL("**/summary/2026-27");
      await page.keyboard.press("Escape");
      await page.waitForURL("**/summary");
      await expect(table).toBeVisible();
    });

    test("staff: no Summary in the menu, and the page refuses", { tag: ["@summary"] }, async ({ page }) => {
      await ownFirm(page, `${tag(`SST${i}`)} FIRM`);
      await page.addInitScript(() => {
        const key = "munshi-ji.session";
        const s = JSON.parse(localStorage.getItem(key)!);
        localStorage.setItem(key, JSON.stringify({ ...s, businesses: s.businesses.map((b: object) => ({ ...b, role: "staff" })) }));
      });
      await page.goto("/summary");
      await expect(page.getByText("Only the owner can see the summary")).toBeVisible();
      await expect(page.getByRole("link", { name: "Firm settings" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Summary" })).toHaveCount(0);
      await page.goto("/settings");
      await expect(page.getByRole("heading", { name: "Banks" })).toBeVisible();
      await expect(page.getByText("Opening GST credit")).toHaveCount(0);
    });
  });
}
