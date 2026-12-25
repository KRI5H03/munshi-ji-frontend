import { expect, test, type Page } from "@playwright/test";
import { Api, fakeGstin, makeContact, makeItem, paise, tag, type Contact } from "./api";
import { addRawLine, chooseSupplier, savePurchase } from "./pages";
import { runs } from "./repeat";

type Bill = { id: string; date: string; billNo: string; total: number; paid: number; due: number; state: string; paymentId: string | null };
type Summary = { owed: number; surplus: number; oldestUnpaidDate: string | null; overdue: boolean };
type Side = Summary & { bills: Bill[]; statement: { balance: number }[]; payments: { id: string; receiptNo: string | null; status: string }[] };
type Account = { asCustomer: Side | null; asSupplier: Side | null };
type AccountPage = {
  asCustomer: Summary | null;
  asSupplier: Summary | null;
  list: { rows: unknown[]; total: number };
  payments: Side["payments"];
};
type Invoice = { id: string; grandTotal: number; date: string; invoiceNo: string; supplierInvoiceNo: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const rupeesInput = (p: number) => `${Math.trunc(p / 100)}.${String(p % 100).padStart(2, "0")}`;
const STATE = { paid: "Paid", part_paid: "Part-paid", unpaid: "Unpaid", cancelled: "Cancelled" } as Record<string, string>;

async function openParty(page: Page, c: Contact) {
  await page.goto("/customers");
  await page.getByLabel("Search customers and suppliers").fill(c.name);
  await page.getByRole("link", { name: c.name, exact: true }).first().click();
  await expect(page.getByRole("heading", { name: c.name, level: 1 })).toBeVisible();
}

/** What the server saved, both sides: summary, every bill (oldest first), the whole statement and its payments. */
async function account(api: Api, id: string): Promise<Account> {
  const base = `/contacts/${id}/account?sort=oldest&pageSize=100`;
  const first = await api.get<AccountPage>(base);
  const side = async (which: "customer" | "supplier"): Promise<Side | null> => {
    const summary = which === "customer" ? first.asCustomer : first.asSupplier;
    if (!summary) return null;
    const [bills, st] = await Promise.all([
      api.get<AccountPage>(`${base}&tab=${which === "customer" ? "sales" : "purchases"}`),
      api.get<AccountPage>(`${base}&tab=statement&side=${which}&all=1`),
    ]);
    return { ...summary, bills: bills.list.rows as Bill[], statement: st.list.rows as Side["statement"], payments: st.payments }; // newest first
  };
  return { asCustomer: await side("customer"), asSupplier: await side("supplier") };
}

/** Every bill row on screen shows the saved state. */
async function expectBillStates(page: Page, side: Side) {
  for (const b of side.bills) {
    await expect(page.locator(`tr[data-bill-no="${b.billNo}"]`)).toContainText(STATE[b.state]!);
  }
}

for (const i of runs) {
  test.describe(`payments #${i + 1}`, () => {
    test("customer: receive payment clears oldest bills first; statement; cancel re-opens them", { tag: "@payments" }, async ({ page }) => {
      const api = new Api();
      const t = tag(`PAY${i}`);
      const customer = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 100);
      // 3 bills on different past dates, made out of order.
      const dates = ["2026-11-20", "2026-09-05", "2026-10-12"];
      const bills: Invoice[] = [];
      for (const [k, date] of dates.entries()) {
        const { invoice } = await api.post<{ invoice: Invoice }>("/sales", {
          date,
          billedToContactId: customer.id,
          lines: [{ itemId: item.id, qty: 1 + ((i + k) % 4), rate: 40_000 + i * 7_300 + k * 11_100 }],
        });
        bills.push(invoice);
      }
      const [newest, oldest, middle] = bills as [Invoice, Invoice, Invoice];
      const total = bills.reduce((a, b) => a + b.grandTotal, 0);

      await openParty(page, customer);
      await expect(page.getByTestId("customer-owed")).toContainText(new Intl.NumberFormat("en-IN").format(Math.trunc(total / 100)));
      expect(paise(await page.getByTestId("customer-owed").textContent())).toBe(total);
      await expect(page.getByTestId("customer-oldest-unpaid")).toHaveText(shortDate("2026-09-05"));
      await expect(page.getByTestId("customer-last-payment")).toHaveText("None yet");

      // Edit (top left) saves and comes back to this party page.
      await page.getByRole("link", { name: `Edit ${customer.name}` }).click();
      const city = ["Mathura", "Firozabad", "Aligarh"][i % 3]!;
      await page.getByLabel("City").fill(city);
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.waitForURL(new RegExp(`/customers/${customer.id}$`));
      await expect(page.getByText(`${city}, no GSTIN`)).toBeVisible();

      // Pay the oldest bill in full and part of the middle one (some runs with kasar).
      const kasar = i % 3 === 0 ? 1_000 + i * 100 : 0;
      const part = 1_000 + i * 500;
      const amount = oldest.grandTotal + part - kasar;
      await page.getByRole("button", { name: "Receive payment" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Amount received (₹)").fill(rupeesInput(amount));
      if (kasar) await dialog.getByLabel("Kasar (₹)").fill(rupeesInput(kasar));
      const preview = dialog.getByRole("region", { name: "What this payment clears" });
      await expect(preview).toContainText(`Bill ${oldest.invoiceNo}`);
      await expect(preview).toContainText(`Clears ₹`);
      await expect(preview).toContainText(`Bill ${middle.invoiceNo}`);
      await expect(preview).not.toContainText(`Bill ${newest.invoiceNo}`);
      await dialog.getByLabel("Mode").selectOption(["cash", "upi", "bank", "cheque"][i % 4]!);
      await dialog.getByRole("button", { name: "Save receipt" }).click();
      await expect(dialog).toBeHidden();

      // Screen = saved = our sums.
      const owed = total - amount - kasar;
      await expect.poll(async () => paise(await page.getByTestId("customer-owed").textContent())).toBe(owed);
      const saved = (await account(api, customer.id)).asCustomer!;
      expect(saved.owed).toBe(owed);
      expect(saved.bills.map((b) => [b.id, b.state])).toEqual([
        [oldest.id, "paid"],
        [middle.id, "part_paid"],
        [newest.id, "unpaid"],
      ]);
      await expectBillStates(page, saved);
      await expect(page.getByTestId("customer-oldest-unpaid")).toHaveText(shortDate(middle.date));
      expect(paise(await page.getByTestId("customer-last-payment").textContent())).toBe(amount);

      // Oldest first puts the September bill on top.
      await page.getByRole("radio", { name: "Oldest first" }).click();
      await expect(page.locator("tr[data-bill-no]").first()).toHaveAttribute("data-bill-no", oldest.invoiceNo);
      await page.getByRole("radio", { name: "Newest first" }).click();
      await expect(page.locator("tr[data-bill-no]").first()).toHaveAttribute("data-bill-no", newest.invoiceNo);

      // Statement: closing balance = owed (Dr).
      await page.getByRole("tab", { name: "Statement" }).click();
      const closing = page.getByTestId("customer-closing");
      expect(paise(await closing.textContent())).toBe(owed);
      await expect(closing).toContainText("Dr");
      if (kasar) await expect(page.getByRole("cell", { name: /^Kasar on receipt R-\d+\/\d{4}-\d{2}$/ })).toBeVisible();

      // Owner cancels the receipt: it stays (cancelled), the bills are due again.
      const receiptNo = saved.payments[0]!.receiptNo!;
      expect(receiptNo).toMatch(/^R-\d+\/2026-27$/); // year in the number, like bills
      await page.getByRole("button", { name: `Cancel receipt ${receiptNo}` }).click();
      const cancelDialog = page.getByRole("dialog");
      await cancelDialog.getByRole("textbox", { name: "Reason" }).fill(`E2E wrong amount ${i}`);
      await cancelDialog.getByRole("button", { name: "Cancel payment" }).click();
      await expect(page.getByRole("cell", { name: `Cancelled receipt ${receiptNo}` })).toBeVisible();
      await expect.poll(async () => paise(await page.getByTestId("customer-closing").textContent())).toBe(total);
      expect((await account(api, customer.id)).asCustomer!.owed).toBe(total);
    });

    test("supplier: Paid on the form, Mark as paid, a paid bill cannot be cancelled", { tag: ["@payments", "@purchases"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`SPAY${i}`);
      const supplier = await makeContact(api, { name: `${t} SUP`, contactType: i % 2 ? "both" : "supplier", city: "Surat", gstin: fakeGstin("09") });
      const mode = ["Cash", "UPI", "Bank", "Cheque"][i % 4]!;

      // 1) New purchase with Paid.
      await page.goto("/purchases/new");
      await chooseSupplier(page, supplier);
      await addRawLine(page, 1, { description: `${t} cloth`, hsn: "5208", qty: `${10 + i}.250`, unit: "mtr", rate: `${90 + i}`, gst: "5%" });
      await page.getByRole("radio", { name: "Paid", exact: true }).click();
      await page.getByLabel("Paid by").selectOption({ label: mode });
      const paidId = await savePurchase(page, `${t.slice(4)}-P`);
      const billDate = (await api.get<{ invoice: Invoice }>(`/purchases/${paidId}`)).invoice.date;
      await expect(page.getByRole("status", { name: "Payment" })).toContainText(`Paid on ${shortDate(billDate)} by ${mode}`);
      await expect(page.getByRole("button", { name: "Cancel purchase" })).toHaveCount(0);

      // 2) One not paid, made through the API.
      const { invoice: unpaid } = await api.post<{ invoice: Invoice }>("/purchases", {
        date: "2026-11-01",
        supplierContactId: supplier.id,
        supplierInvoiceNo: `${t.slice(4)}-U`,
        lines: [{ kind: "free", description: "Thread", hsnCode: "5204", qtyMilli: 2_000 + i * 125, unit: "KG", rate: 30_000 + i * 900, gstRateBp: 1200 }],
      });
      await openParty(page, supplier);
      // A "both" party opens on Sales bills; its purchases are one tab over.
      await page.getByRole("tab", { name: "Purchases" }).click();
      await expect(page.getByRole("tab", { name: "Purchases" })).toHaveAttribute("aria-selected", "true");
      await expect.poll(async () => paise(await page.getByTestId("supplier-owed").textContent())).toBe(unpaid.grandTotal);
      await expect(page.getByTestId("supplier-oldest-unpaid")).toHaveText(shortDate("2026-11-01"));
      await page.getByRole("button", { name: `Mark bill ${unpaid.supplierInvoiceNo} as paid` }).click();
      const dialog = page.getByRole("dialog");
      // Before the bill date is refused on screen (and by the server).
      await dialog.getByLabel("Paid on").fill("2026-10-31");
      await dialog.getByRole("button", { name: "Mark as paid" }).click();
      await expect(dialog).toContainText("Cannot be before the bill date, 1 Nov 2026");
      const refused = await api.post(`/purchases/${unpaid.id}/pay`, { date: "2026-10-31", mode: "cash" }).then(
        () => "OK",
        (e: { body?: { error?: { code?: string } } }) => e.body?.error?.code,
      );
      expect(refused).toBe("PAID_BEFORE_BILL");
      await dialog.getByLabel("Paid on").fill(["2026-11-01", "2026-11-15", "2026-12-01"][i % 3]!);
      await dialog.getByLabel("Mode").selectOption({ label: mode });
      await dialog.getByRole("button", { name: "Mark as paid" }).click();
      await expect(dialog).toBeHidden();
      await expect(page.locator(`tr[data-bill-no="${unpaid.supplierInvoiceNo}"]`)).toContainText("Paid");
      await expect.poll(async () => paise(await page.getByTestId("supplier-owed").textContent())).toBe(0);
      const saved = (await account(api, supplier.id)).asSupplier!;
      expect(saved.owed).toBe(0);
      expect(saved.bills.every((b) => b.state === "paid")).toBe(true);
      await expectBillStates(page, saved);
      // "both": both cards, all three tabs; a plain supplier only "You owe", no Sales bills.
      await expect(page.getByTestId("customer-owed")).toHaveCount(i % 2);
      await expect(page.getByRole("tab")).toHaveText(i % 2 ? ["Sales bills", "Purchases", "Statement"] : ["Purchases", "Statement"]);

      // 3) Owner cancels the payment on the purchase page: Not paid again, Cancel purchase comes back.
      await page.goto(`/purchases/${unpaid.id}`);
      await page.getByRole("button", { name: `Cancel payment for bill ${unpaid.supplierInvoiceNo}` }).click();
      const c = page.getByRole("dialog");
      await c.getByRole("textbox", { name: "Reason" }).fill("E2E paid by mistake");
      await c.getByRole("button", { name: "Cancel payment" }).click();
      await expect(page.getByRole("status", { name: "Payment" })).toContainText("Not paid yet");
      await expect(page.getByRole("button", { name: "Cancel purchase" })).toBeVisible();
      expect((await account(api, supplier.id)).asSupplier!.owed).toBe(unpaid.grandTotal);
    });

    test("customers list: owed shown, red only for customers unpaid over 60 days", { tag: ["@payments", "@customers"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`OD${i}`);
      const item = await makeItem(api, `${t} KURTA`, 20);
      const old = await makeContact(api, { name: `${t} OLD`, contactType: "customer", city: "Agra", stateCode: "09" });
      const fresh = await makeContact(api, { name: `${t} NEW`, contactType: "customer", city: "Agra", stateCode: "09" });
      const sup = await makeContact(api, { name: `${t} SUPP`, contactType: "supplier", city: "Agra", gstin: fakeGstin("09") });
      const sell = (c: Contact, date: string) =>
        api.post<{ invoice: Invoice }>("/sales", { date, billedToContactId: c.id, lines: [{ itemId: item.id, qty: 1, rate: 50_000 + i * 1_000 }] });
      const a = (await sell(old, ["2026-08-01", "2026-09-15", "2026-10-01"][i % 3]!)).invoice; // > 60 days before 20 Dec
      const b = (await sell(fresh, "2026-12-01")).invoice;
      const p = (
        await api.post<{ invoice: Invoice }>("/purchases", {
          date: "2026-07-01",
          supplierContactId: sup.id,
          supplierInvoiceNo: `${t.slice(4)}-O`,
          lines: [{ kind: "free", description: "Button", hsnCode: "9606", qtyMilli: 1_000, unit: "GROSS", rate: 20_000, gstRateBp: 1800 }],
        })
      ).invoice;
      await page.goto("/customers");
      await page.getByLabel("Search customers and suppliers").fill(t);
      const cell = (c: Contact) => page.locator("table tbody tr").filter({ hasText: c.name }).locator("td:nth-child(3)");
      await expect(cell(old)).toContainText("over 60 days");
      expect(paise(await cell(old).textContent())).toBe(a.grandTotal);
      await expect(cell(old).locator(".text-destructive")).toHaveCount(1);
      expect(paise(await cell(fresh).textContent())).toBe(b.grandTotal);
      await expect(cell(fresh).locator(".text-destructive")).toHaveCount(0);
      await expect(cell(sup)).toContainText("We owe");
      expect(paise(await cell(sup).textContent())).toBe(p.grandTotal);
      await expect(cell(sup).locator(".text-destructive")).toHaveCount(0);
    });
  });
}
