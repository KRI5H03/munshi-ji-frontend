import { expect, test } from "@playwright/test";
import { API_URL } from "./env";
import { Api, makeContact, makeItem, tag } from "./api";
import { runs } from "./repeat";

type Invoice = { id: string; grandTotal: number };

/** Raw call that keeps the status and error body (Api throws on errors). */
async function raw(api: Api, method: string, path: string, body?: unknown) {
  const res = await fetch(API_URL + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${api.token}`, "X-Business-Id": api.biz },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string } };
  return { status: res.status, code: json.error?.code, message: json.error?.message };
}

const rupees = (p: number) => `₹${new Intl.NumberFormat("en-IN").format(p / 100)}`;

for (const i of runs) {
  test.describe(`delete guard #${i + 1}`, () => {
    test("a party with bills: no Delete on Edit, reason shown; API says 409 CONTACT_IN_USE", { tag: "@customers" }, async ({ page }) => {
      const api = new Api();
      const t = tag(`DG${i}`);
      const c = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 100);
      const n = 1 + (i % 3);
      let owed = 0;
      for (let k = 0; k < n; k++) {
        const { invoice } = await api.post<{ invoice: Invoice }>("/sales", { date: "2026-11-10", billedToContactId: c.id, lines: [{ itemId: item.id, qty: 1, rate: 10_000 * (k + 1) }] });
        owed += invoice.grandTotal;
      }
      const words = `has ${n} bill${n === 1 ? "" : "s"} and owes ${rupees(owed)}`;
      expect(await raw(api, "DELETE", `/contacts/${c.id}`)).toEqual({ status: 409, code: "CONTACT_IN_USE", message: `${c.name} ${words} — can't delete.` });

      await page.goto(`/customers/${c.id}/edit`);
      await expect(page.getByTestId("delete-blocked")).toContainText(`Can't delete: ${c.name} ${words}`);
      await expect(page.getByRole("button", { name: "Delete customer" })).toHaveCount(0);
    });

    test("a bill made while Edit is open: Delete is refused with the server's message", { tag: "@customers" }, async ({ page }) => {
      const api = new Api();
      const t = tag(`DR${i}`);
      const c = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 100);
      await page.goto(`/customers/${c.id}/edit`);
      await expect(page.getByRole("button", { name: "Delete customer" })).toBeVisible();
      const { invoice } = await api.post<{ invoice: Invoice }>("/sales", { date: "2026-11-10", billedToContactId: c.id, lines: [{ itemId: item.id, qty: 2, rate: 25_000 }] });
      await page.getByRole("button", { name: "Delete customer" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      await expect(page.getByText(`${c.name} has 1 bill and owes ${rupees(invoice.grandTotal)} — can't delete.`)).toBeVisible();
      await expect(page.getByTestId("delete-blocked")).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/customers/${c.id}/edit$`));

      // Once its only bill is cancelled, the party can be deleted again.
      await api.post(`/sales/${invoice.id}/cancel`, { reason: "E2E" });
      await page.reload();
      await page.getByRole("button", { name: "Delete customer" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      await page.waitForURL(/\/customers$/);
      expect((await raw(api, "GET", `/contacts/${c.id}`)).code).toBe("CONTACT_NOT_FOUND");
    });

    test("impossible dates are refused with 400 on sales, purchases and payments", { tag: ["@sales", "@purchases", "@payments"] }, async () => {
      const api = new Api();
      const t = tag(`DT${i}`);
      const c = await makeContact(api, { name: `${t} BOTH`, contactType: "both", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 100);
      const bad = ["2026-02-30", "2026-13-01", "2026-04-31"][i % 3]!;
      const sale = await raw(api, "POST", "/sales", { date: bad, billedToContactId: c.id, lines: [{ itemId: item.id, qty: 1, rate: 10_000 }] });
      const purchase = await raw(api, "POST", "/purchases", {
        date: bad, supplierContactId: c.id, supplierInvoiceNo: `${t.slice(4)}-X`,
        lines: [{ kind: "item", itemId: item.id, qtyMilli: 1_000, rate: 10_000 }],
      });
      const receipt = await raw(api, "POST", "/payments/receive", { contactId: c.id, date: bad, amount: 100, mode: "cash" });
      for (const r of [sale, purchase, receipt]) expect([r.status, r.code]).toEqual([400, "VALIDATION_FAILED"]);
      // Bills today (GET /sales/day) uses the same real-date rule.
      expect((await raw(api, "GET", `/sales/day?date=${bad}`)).code).toBe("INVALID_DATE");
      // Nothing was saved: the party is still unused.
      expect((await api.get<{ usage: { inUse: boolean } }>(`/contacts/${c.id}`)).usage.inUse).toBe(false);
    });
  });
}
