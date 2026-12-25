// Opening balances: set, part-paid, fully paid, overpaid; suppliers in parts; the bank on payments.
import { expect, test, type Page } from "@playwright/test";
import { makeContact, ownFirm, paise, tag } from "./api";
import { runs } from "./repeat";

async function receive(page: Page, amount: string) {
  await page.getByRole("button", { name: "Receive payment" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount received (₹)").fill(amount);
  return dialog;
}

for (const i of runs) {
  test.describe(`opening balance #${i + 1}`, () => {
    test("customer: receipts clear it first, then the bill, then stay as advance", { tag: ["@daily", "@opening", "@payments"] }, async ({ page }) => {
      const t = tag(`OPC${i}`);
      const api = await ownFirm(page, `${t} FIRM`);
      const customer = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      await api.patch("/businesses/profile", { trackStock: false });
      await api.post("/businesses/banks", { name: "HDFC BANK" });
      const { item } = await api.post<{ item: { id: string } }>("/items", { description: `${t} KURTA`, hsnCode: "62114290", unit: "PCS" });

      await page.goto(`/customers/${customer.id}`);
      await page.getByRole("button", { name: "Set opening balance" }).click();
      const set = page.getByRole("dialog");
      await set.getByLabel("Amount (₹)").fill("5000");
      await set.getByLabel("As on").fill("2026-04-01");
      await set.getByRole("button", { name: "Save", exact: true }).click();
      await expect(set).toBeHidden();
      const owed = page.getByTestId("customer-owed");
      const opening = page.getByTestId("customer-opening");
      await expect.poll(async () => paise(await owed.textContent())).toBe(500000);
      await expect(page.getByTestId("customer-oldest-unpaid")).toHaveText("1 Apr 2026");

      // A bill of 2 x 1,000 + 5% = 2,100, on the opening day itself (allowed).
      await api.post("/sales", { date: "2026-04-01", billedToContactId: customer.id, lines: [{ itemId: item.id, qty: 2, rate: 100000 }], discounts: [] });
      await page.reload();
      await expect.poll(async () => paise(await owed.textContent())).toBe(710000);

      // Part: 2,000 by UPI. The printed bank is already chosen. 5,000 - 2,000 = 3,000 left.
      let dialog = await receive(page, "2000");
      await expect(dialog.getByLabel("Bank")).toHaveCount(0);
      await dialog.getByLabel("Mode").selectOption("upi");
      await expect(dialog.getByLabel("Bank").locator("option:checked")).toHaveText("HDFC BANK");
      await expect(dialog.getByRole("region", { name: "What this payment clears" })).toContainText("Opening balance");
      await dialog.getByRole("button", { name: "Save receipt" }).click();
      await expect(opening).toContainText("₹3,000.00 left");

      // Full: 3,000 finishes it; the bill is untouched.
      dialog = await receive(page, "3000");
      await dialog.getByRole("button", { name: "Save receipt" }).click();
      await expect(opening).toContainText("cleared");
      await expect.poll(async () => paise(await owed.textContent())).toBe(210000);
      // Over: 2,500 clears the 2,100 bill, 400 stays as advance.
      dialog = await receive(page, "2500");
      await dialog.getByRole("button", { name: "Save receipt" }).click();
      // The big figure now shows the advance; the server owes nothing.
      await expect.poll(async () => paise(await owed.textContent())).toBe(40000);
      const { asCustomer } = await api.get<{ asCustomer: { owed: number; surplus: number } }>(`/contacts/${customer.id}/account`);
      expect([asCustomer.owed, asCustomer.surplus]).toEqual([0, 40000]);
    });

    test("supplier: paid in parts, never more than what is left", { tag: ["@daily", "@opening", "@payments"] }, async ({ page }) => {
      const t = tag(`OPS${i}`);
      const api = await ownFirm(page, `${t} FIRM`);
      const supplier = await makeContact(api, { name: `${t} SUPP`, contactType: "supplier", city: "Agra", stateCode: "09" });
      await api.put(`/contacts/${supplier.id}/opening-balance`, { side: "supplier", amount: 1000000, asOn: "2026-04-01" });
      await page.goto(`/customers/${supplier.id}`);
      const owed = page.getByTestId("supplier-owed");
      const pay = page.getByRole("button", { name: "Pay opening balance" });
      await expect.poll(async () => paise(await owed.textContent())).toBe(1000000);
      await pay.click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Amount paid (₹)").fill("10001");
      await expect(dialog).toContainText("Only ₹10,000.00 is left");
      await dialog.getByLabel("Amount paid (₹)").fill("4000");
      await dialog.getByRole("button", { name: "Save payment" }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(async () => paise(await owed.textContent())).toBe(600000);
      await pay.click();
      await dialog.getByLabel("Amount paid (₹)").fill("6000");
      await dialog.getByRole("button", { name: "Save payment" }).click();
      await expect(page.getByTestId("supplier-opening")).toContainText("cleared");
      await expect(pay).toHaveCount(0);
    });
  });
}
