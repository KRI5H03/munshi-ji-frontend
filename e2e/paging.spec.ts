import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { Api, fakeGstin, makeContact, makeItem, ownFirm, tag, type Contact } from "./api";
import { runs } from "./repeat";

type Invoice = { id: string; invoiceNo: string; supplierInvoiceNo: string; grandTotal: number };
type Paged = { total: number };

const showing = (page: Page) => page.getByTestId("showing");
const n = (x: number) => x.toLocaleString("en-IN");
// Paging flows make dozens of bills each; 3 runs are plenty.
const pagingRuns = runs.slice(0, 3);

async function sale(api: Api, c: Contact, itemId: string, date: string, qty = 1) {
  return (await api.post<{ invoice: Invoice }>("/sales", { date, billedToContactId: c.id, lines: [{ itemId, qty, rate: 10_000 }] })).invoice;
}

for (const i of pagingRuns) {
  test.describe(`paging #${i + 1}`, () => {
    test("bills: pages of 20 with the total; Back from a bill returns to the same page; search finds an old bill", { tag: ["@paging", "@sales"] }, async ({ page }) => {
      const t = tag(`PG${i}`);
      // Its own firm: other tests add bills while this one counts them.
      const api = await ownFirm(page, `${t} FIRM`);
      const cust = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 500);
      // An old bill (far from page 1), and enough bills that the firm has at least 2 pages.
      const old = await sale(api, cust, item.id, "2026-04-0" + (1 + i));
      const have = (await api.get<Paged>("/sales?pageSize=1")).total;
      for (let k = have; k < 41; k++) await sale(api, cust, item.id, "2026-12-01");

      await page.goto("/bills");
      const total = (await api.get<Paged>("/sales?pageSize=1")).total;
      await expect(showing(page)).toHaveText(`Showing 1–20 of ${n(total)}`);
      await expect(page.getByText(/Showing the latest/)).toHaveCount(0);
      const pager = page.getByRole("navigation", { name: "Bills pages" });
      await pager.getByRole("link", { name: "Next" }).click();
      await expect(page).toHaveURL(/[?&]page=2/);
      await expect(showing(page)).toHaveText(`Showing 21–40 of ${n(total)}`);
      await expect(pager.locator('[aria-current="page"]')).toHaveText("2");
      const firstRow = page.locator("table tbody tr").first();
      const firstNo = (await firstRow.locator("td").first().textContent())!;

      // Open a bill on page 2, then Back: same page, same first row.
      await firstRow.getByRole("link", { name: /Open or print bill/ }).click();
      await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}$/);
      await page.goBack();
      await expect(page).toHaveURL(/[?&]page=2/);
      await expect(showing(page)).toHaveText(`Showing 21–40 of ${n(total)}`);
      await expect(page.locator("table tbody tr").first().locator("td").first()).toHaveText(firstNo);

      // Oldest first: the URL keeps it, page 1 again.
      await page.getByRole("radio", { name: "Oldest first" }).click();
      await expect(page).toHaveURL(/sort=oldest/);
      await expect(page).not.toHaveURL(/page=/);

      // Search runs over every bill: the April bill is found by its number, from any page.
      await page.getByLabel("Search bills").fill(old.invoiceNo);
      await expect(page).toHaveURL(/[?&]q=/);
      await expect(page.locator("table tbody tr").filter({ hasText: old.invoiceNo }).first()).toBeVisible();
      await expect(showing(page)).toHaveText(/^Showing 1–\d+ of \d+$/);
      // Reload: the search is still there (it lives in the URL).
      await page.reload();
      await expect(page.getByLabel("Search bills")).toHaveValue(old.invoiceNo);
    });

    test("customers and items: search and filter on the server, paged, kept in the URL", { tag: ["@paging", "@customers", "@items"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`PC${i}`);
      // 53 parties with the tag: every 4th a supplier. 52 items with the tag.
      for (let k = 0; k < 53; k++) {
        const supplier = k % 4 === 0;
        await makeContact(api, {
          name: `${t} P${String(k).padStart(2, "0")}`,
          contactType: supplier ? "supplier" : "customer",
          city: "Agra",
          ...(supplier ? { gstin: fakeGstin("09") } : { stateCode: "09" }),
        });
      }
      for (let k = 0; k < 52; k++) await makeItem(api, `${t} I${String(k).padStart(2, "0")}`, 5);

      await page.goto("/customers");
      await page.getByLabel("Search customers and suppliers").fill(t);
      await expect(showing(page)).toHaveText("Showing 1–20 of 53");
      await page.getByRole("navigation", { name: "Customers pages" }).getByRole("link", { name: "Page 3" }).click();
      await expect(showing(page)).toHaveText("Showing 41–53 of 53");
      await expect(page.locator("table tbody tr")).toHaveCount(13);
      // Suppliers: 14 of the 53 (k = 0, 4, … 52), back to page 1; the filter is in the URL.
      await page.getByRole("radiogroup", { name: "Show" }).getByRole("radio", { name: "Suppliers" }).click();
      await expect(page).toHaveURL(/type=suppliers/);
      await expect(showing(page)).toHaveText("Showing 1–14 of 14");
      await page.getByRole("link", { name: `${t} P04`, exact: true }).click();
      await expect(page.getByRole("heading", { name: `${t} P04`, level: 1 })).toBeVisible();
      await page.goBack();
      await expect(page.getByRole("radio", { name: "Suppliers" })).toHaveAttribute("aria-checked", "true");
      await expect(page.getByLabel("Search customers and suppliers")).toHaveValue(t);
      await expect(showing(page)).toHaveText("Showing 1–14 of 14");

      await page.goto(`/items?q=${encodeURIComponent(t)}&page=3`);
      await expect(page.getByLabel("Search items")).toHaveValue(t);
      await expect(showing(page)).toHaveText("Showing 41–52 of 52");
      await expect(page.getByText(/Showing the first/)).toHaveCount(0);
    });

    test("party page: cards side by side, one tab bar, each tab paged; Back keeps tab and page", { tag: ["@paging", "@customers"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`PP${i}`);
      const item = await makeItem(api, `${t} KURTA`, 500);
      const both = await makeContact(api, { name: `${t} BOTH`, contactType: "both", city: "Agra", gstin: fakeGstin("09") });
      const cust = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      // 53 sale bills and 2 unpaid purchases for the "both" party.
      for (let k = 0; k < 53; k++) await sale(api, both, item.id, `2026-1${k % 2}-${String(1 + (k % 28)).padStart(2, "0")}`);
      for (const no of ["A", "B"]) {
        await api.post("/purchases", {
          date: "2026-11-02",
          supplierContactId: both.id,
          supplierInvoiceNo: `${t.slice(4)}-${no}`,
          lines: [{ kind: "free", description: "Thread", hsnCode: "5204", qtyMilli: 1_000, unit: "KG", rate: 20_000, gstRateBp: 1200 }],
        });
      }

      // A plain customer: only "Owes you", tabs Sales bills and Statement.
      await page.goto(`/customers/${cust.id}`);
      await expect(page.getByRole("heading", { name: cust.name, level: 1 })).toBeVisible();
      await expect(page.getByTestId("customer-owed")).toBeVisible();
      await expect(page.getByTestId("supplier-owed")).toHaveCount(0);
      await expect(page.getByRole("tab")).toHaveText(["Sales bills", "Statement"]);

      // The "both" party: name, city + GSTIN, both cards side by side, three tabs.
      await page.goto(`/customers/${both.id}`);
      await expect(page.getByText(/^Agra, GSTIN 09/)).toBeVisible();
      const owes = page.getByTestId("customer-owed");
      const youOwe = page.getByTestId("supplier-owed");
      await expect(owes).toBeVisible();
      await expect(youOwe).toBeVisible();
      const [a, b] = [await owes.boundingBox(), await youOwe.boundingBox()];
      expect(Math.abs(a!.y - b!.y)).toBeLessThan(4); // same row
      expect(b!.x).toBeGreaterThan(a!.x);
      await expect(page.getByRole("button", { name: "Receive payment" })).toBeVisible();
      await expect(page.getByRole("tab")).toHaveText(["Sales bills", "Purchases", "Statement"]);

      // Sales bills: 53 over three pages.
      await expect(page.getByRole("tab", { name: "Sales bills" })).toHaveAttribute("aria-selected", "true");
      await expect(showing(page)).toHaveText("Showing 1–20 of 53");
      await page.getByRole("navigation", { name: "Sales bills pages" }).getByRole("link", { name: "Page 3" }).click();
      await expect(showing(page)).toHaveText("Showing 41–53 of 53");
      await expect(page.locator("tr[data-bill-no]")).toHaveCount(13);
      // Oldest first on page 1 starts with an October bill.
      await page.getByRole("radio", { name: "Oldest first" }).click();
      await expect(page).toHaveURL(/sort=oldest/);
      await expect(page.locator("tr[data-bill-no]").first()).toContainText("Oct 2026");
      await page.getByRole("navigation", { name: "Sales bills pages" }).getByRole("link", { name: "Page 2" }).click();
      await expect(showing(page)).toHaveText("Showing 21–40 of 53");

      // Open a bill from page 2, Back: same tab, page and order.
      await page.locator("tr[data-bill-no] a").first().click();
      await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}$/);
      await page.goBack();
      await expect(page).toHaveURL(/page=2/);
      await expect(page).toHaveURL(/sort=oldest/);
      await expect(showing(page)).toHaveText("Showing 21–40 of 53");

      // Purchases tab: Mark as paid on each unpaid row.
      await page.getByRole("tab", { name: "Purchases" }).click();
      await expect(page).toHaveURL(/tab=purchases/);
      await expect(showing(page)).toHaveText("Showing 1–2 of 2");
      await expect(page.getByRole("button", { name: /^Mark bill .* as paid$/ })).toHaveCount(2);

      // Statement: two ledgers, one at a time.
      await page.getByRole("tab", { name: "Statement" }).click();
      await expect(page).toHaveURL(/tab=statement/);
      await expect(showing(page)).toHaveText("Showing 1–20 of 53");
      // Print and Excel hold every line, not the 20 on screen.
      await page.evaluate(() => {
        window.print = () => document.body.setAttribute("data-printed", String(document.querySelectorAll(".print-area tbody tr").length));
      });
      await page.getByRole("button", { name: "Print", exact: true }).click();
      await expect(page.locator("body[data-printed]")).toHaveCount(1);
      expect(Number(await page.locator("body").getAttribute("data-printed"))).toBeGreaterThanOrEqual(53);
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel" }).click()]);
      const xml = execFileSync("unzip", ["-p", await file.path(), "xl/worksheets/sheet1.xml"]).toString();
      expect(xml.match(/<row /g)!.length).toBeGreaterThanOrEqual(53);
      await page.getByRole("radio", { name: "As supplier" }).click();
      await expect(showing(page)).toHaveText("Showing 1–2 of 2");
      await expect(page.getByTestId("supplier-closing")).toContainText("Cr");

      // Browser Back walks back through the tabs.
      await page.goBack();
      await expect(page.getByRole("tab", { name: "Purchases" })).toHaveAttribute("aria-selected", "true");
    });
  });
}
