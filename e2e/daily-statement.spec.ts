// Statement tab: ledger columns, dates, opening row, open a bill, print, Excel.
import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { makeContact, ownFirm, paise, tag } from "./api";
import { runs } from "./repeat";

for (const i of runs) {
  test(`statement #${i + 1}: dates, opening, totals, open bill, print and Excel`, { tag: ["@daily", "@statement", "@payments"] }, async ({ page }) => {
    const t = tag(`STM${i}`);
    const api = await ownFirm(page, `${t} FIRM`);
    await api.patch("/businesses/profile", { trackStock: false, msmeUdhyamNo: "UDYAM-UP-01-1234567" });
    const { bank } = await api.post<{ bank: { id: string } }>("/businesses/banks", { name: "HDFC BANK" });
    const c = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
    await api.put(`/contacts/${c.id}/opening-balance`, { side: "customer", amount: 500000, asOn: "2026-04-01" });
    const { item } = await api.post<{ item: { id: string } }>("/items", { description: `${t} KURTA`, hsnCode: "62114290", unit: "PCS" });
    // 2 x 1,000 + 5% = 2,100 in May; 3 x 1,000 + 5% = 3,150 in July; 4,000 received in June.
    const sale = (date: string, qty: number) =>
      api.post<{ invoice: { id: string; invoiceNo: string } }>("/sales", { date, billedToContactId: c.id, lines: [{ itemId: item.id, qty, rate: 100000 }], discounts: [] });
    const may = (await sale("2026-05-10", 2)).invoice;
    await api.post("/payments/receive", { contactId: c.id, date: "2026-06-15", amount: 400000, mode: "upi", bankId: bank.id });
    await sale("2026-07-20", 3);

    await page.goto(`/customers/${c.id}?tab=statement`);
    const tableEl = page.getByRole("table", { name: "Statement" });
    await expect(tableEl.getByRole("columnheader")).toHaveText(["Date", "Type", "Bill no.", "Details", "Debit", "Credit", "Balance", "Cancel"]);
    await expect(page.getByLabel("From")).toHaveValue("2026-04-01");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("2027-03-31");
    await expect(page.getByTestId("customer-opening-row")).toContainText("5,000.00 Dr");
    // Oldest first: opening, May sale, June receipt, July sale.
    await expect(tableEl.locator("tbody tr td:first-child")).toHaveText(["1 Apr 2026", "10 May 2026", "15 Jun 2026", "20 Jul 2026"]);
    await expect(page.getByRole("row").filter({ hasText: "Receipt" })).toContainText("UPI, HDFC BANK");
    // 5,000 + 2,100 + 3,150 - 4,000 = 6,250
    await expect(page.getByTestId("customer-closing")).toHaveText("6,250.00 Dr");

    // Only June: opening 5,000 + 2,100 = 7,100; received 4,000; closing 3,100.
    await page.getByLabel("From").fill("2026-06-01");
    await page.getByLabel("To", { exact: true }).fill("2026-06-30");
    await expect(page.getByTestId("customer-opening-row")).toContainText("7,100.00 Dr");
    expect(paise(await page.getByTestId("customer-total-credit").textContent())).toBe(400000);
    await expect(page.getByTestId("customer-closing")).toHaveText("3,100.00 Dr");
    // The dates are kept in the address: a reload shows the same.
    await page.reload();
    await expect(page.getByTestId("customer-closing")).toHaveText("3,100.00 Dr");
    await page.getByLabel("From").fill("2026-07-01");
    await expect(page.getByText("From cannot be after To")).toBeVisible();
    await page.getByRole("button", { name: "This financial year" }).click();
    await expect(page.getByTestId("customer-closing")).toHaveText("6,250.00 Dr");

    // Print: firm name, address, GSTIN and MSME no. on top.
    await page.evaluate(() => {
      window.print = () => document.body.setAttribute("data-printed", "1");
    });
    await page.getByRole("button", { name: "Print", exact: true }).click();
    await expect(page.locator("body[data-printed]")).toHaveCount(1);
    await page.emulateMedia({ media: "print" });
    const paper = page.locator(".print-area");
    for (const text of [`${t} FIRM`, "12 Hing Ki Mandi, Agra", "GSTIN: 09", "MSME Udyam no.: UDYAM-UP-01-1234567", `Statement of ${c.name}`]) {
      await expect(paper.getByText(text).first()).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Print", exact: true })).toBeHidden();
    await page.emulateMedia({ media: "screen" });

    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel" }).click()]);
    expect(file.suggestedFilename()).toBe(`Statement ${c.name} 2026-04-01 to 2027-03-31.xlsx`);
    const xml = execFileSync("unzip", ["-p", await file.path(), "xl/worksheets/sheet1.xml"]).toString();
    expect(xml).toContain("<v>6250</v>");

    // A click anywhere on a bill's row opens it; Back returns to the statement. Enter does the same.
    const row = page.getByRole("row").filter({ hasText: may.invoiceNo }).filter({ hasText: "Sale" }).first();
    await row.getByRole("cell").nth(3).click();
    await page.waitForURL(`**/bills/${may.id}`);
    await page.goBack();
    await expect(page.getByTestId("customer-closing")).toHaveText("6,250.00 Dr");
    await row.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(`**/bills/${may.id}`);
  });
}
