// The Summary pages: opening GST credit, years, months, one month's bills, GST to pay, Print and Excel.
import { execFileSync } from "node:child_process";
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
  return { api, april, purchase, sell, customer: local };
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
      const year = (fy: string) => table.locator("tbody tr").filter({ hasText: fy });
      await expect(year("2026-27")).toHaveText(/^2026-276,690.00420.00690.0020.00$/);
      await expect(year("2025-26")).toHaveText(/^2025-261,050.000.0050.000.00$/);
      await expect(table.locator("tfoot tr")).toHaveText("All years7,740.00420.00740.0020.00");
      await year("2026-27").focus();
      await page.keyboard.press("Enter");
      await page.waitForURL("**/summary/2026-27");
      await expect(page.getByRole("table", { name: "Month totals" })).toBeVisible();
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

    test("a year: by month, quarter and full year, with a chart, and no profit anywhere", { tag: ["@summary"] }, async ({ page }) => {
      await firmWithBills(page, tag(`SMO${i}`));
      await page.goto("/summary/2026-27");
      const months = page.getByRole("table", { name: "Month totals" });
      await expect(months.getByRole("columnheader")).toHaveText(["Month", "Sales", "Purchases", "Received", "Paid", "GST collected", "GST paid"]);
      await expect(months.locator("tbody tr")).toHaveCount(12);
      await expect(months.locator("tbody tr").first().locator("td")).toHaveText(["April 2026", "3,150.00", "420.00", "0.00", "420.00", "150.00", "20.00"]);
      await expect(months.locator("tbody tr").nth(1).locator("td")).toHaveText(["May 2026", "0.00", "0.00", "500.00", "0.00", "0.00", "0.00"]); // no kasar
      await expect(months.locator("tbody tr").last()).toContainText("March 2027");
      const total = ["Total", "6,690.00", "420.00", "500.00", "420.00", "690.00", "20.00"];
      await expect(page.getByTestId("total-row").locator("td")).toHaveText(total);

      // The chart: 12 pairs; April's sales bar is about 7.5 times its purchases bar (3,150 to 420).
      await expect(page.locator("[data-bar]")).toHaveCount(12);
      const height = async (key: string) => (await page.locator(`[data-bar=Apr] [data-series=${key}]`).boundingBox())!.height;
      const ratio = (await height("sales")) / (await height("purchases"));
      expect(Math.abs(ratio - 7.5)).toBeLessThan(0.3);
      await page.locator("[data-bar=Apr]").hover();
      await expect(page.locator("[data-bar=Apr]").getByText("Sales ₹3,150.00")).toBeVisible();

      await page.getByRole("radio", { name: "Quarter" }).click();
      const quarters = page.getByRole("table", { name: "Quarter totals" });
      await expect(quarters.locator("tbody tr td:nth-child(2)")).toHaveText(["3,150.00", "3,540.00", "0.00", "0.00"]);
      await expect(page.getByTestId("total-row").locator("td")).toHaveText(total);
      await page.reload(); // the view is in the address
      await expect(quarters).toBeVisible();
      await page.getByRole("radio", { name: "Full year" }).click();
      await expect(page.getByRole("table", { name: "Year totals" }).locator("tbody tr td")).toHaveText(["Full year 2026-27", ...total.slice(1)]);
      await expect(page.locator("main")).not.toContainText(/profit/i);
    });

    test("a month: split by GST rate, then its bills; cancelled ones are left out", { tag: GST }, async ({ page }) => {
      const { april, purchase } = await firmWithBills(page, tag(`SRT${i}`));
      await page.goto("/summary/2026-27");
      await page.getByRole("row").filter({ hasText: "April 2026" }).getByRole("cell").nth(2).click(); // anywhere on the row
      await page.waitForURL("**/summary/2026-27/2026-04");
      const sales = page.getByRole("table", { name: "Sales by GST rate" });
      await expect(sales.locator("tbody tr td")).toHaveText(["5%", "3,000.00", "50.00", "50.00", "50.00", "3,150.00"]);
      await expect(sales.locator("tfoot td")).toHaveText(["Total of 2 bills", "3,000.00", "50.00", "50.00", "50.00", "3,150.00"]);
      const purchases = page.getByRole("table", { name: "Purchases by GST rate" });
      await expect(purchases.locator("tbody tr td")).toHaveText(["5%", "400.00", "10.00", "10.00", "0.00", "420.00"]);
      const bills = page.getByRole("table", { name: "Bills" });
      await expect(bills.locator("tbody tr")).toHaveCount(3);
      await expect(bills.locator("tbody tr td:nth-child(7)")).toHaveText(["420.00", "1,050.00", "2,100.00"]); // newest first
      await page.getByRole("radio", { name: "Purchases" }).click();
      await expect(bills.locator("tbody tr")).toHaveCount(1);
      await bills.getByRole("link", { name: purchase.supplierInvoiceNo }).click();
      await page.waitForURL(`**/purchases/${purchase.id}`);
      await page.goBack();
      await expect(page.getByRole("radio", { name: "Purchases" })).toBeChecked();
      await page.getByRole("radio", { name: "Sales", exact: true }).click();
      await bills.getByRole("link", { name: april.invoiceNo }).click();
      await page.waitForURL(`**/bills/${april.id}`);
      await expect(page.locator(".sheet").first()).toBeVisible();

      // August has one 18% bill; a quarter and the year open the same way.
      await page.goto("/summary/2026-27?view=quarter");
      await page.getByRole("link", { name: "July to September 2026" }).click();
      await expect(sales.locator("tbody tr td")).toHaveText(["18%", "3,000.00", "270.00", "270.00", "0.00", "3,540.00"]);
      await page.getByRole("link", { name: /^Back to/ }).click();
      await expect(page.getByRole("radio", { name: "Quarter" })).toBeChecked();
    });

    test("20 bills a page; Back, Esc and the browser's Back return to the same page", { tag: ["@summary", "@paging"] }, async ({ page }) => {
      const { sell } = await firmWithBills(page, tag(`SPG${i}`));
      for (let k = 0; k < 23; k++) await sell("2026-09-05", 100 + k);
      await page.goto("/summary/2026-27/2026-09");
      const rows = page.getByRole("table", { name: "Bills" }).locator("tbody tr");
      await expect(rows).toHaveCount(20);
      // The moment the switch shows "Oldest first", the page links carry it too.
      const href = await page.evaluate(async () => {
        const oldest = [...document.querySelectorAll("[role=radio]")].find((r) => r.textContent === "Oldest first") as HTMLElement;
        oldest.click();
        while (oldest.getAttribute("aria-checked") !== "true") await new Promise((r) => requestAnimationFrame(r));
        return document.querySelector('a[aria-label="Page 2"]')!.getAttribute("href");
      });
      expect(href).toContain("sort=oldest");
      await page.getByRole("link", { name: "Page 2" }).click();
      await expect(rows).toHaveCount(3);
      const here = page.url();
      expect(here).toContain("sort=oldest");
      const second = (await rows.nth(1).textContent())!;
      const back = [
        () => page.getByRole("link", { name: "Back to bills" }).click(),
        () => page.keyboard.press("Escape"),
        () => page.goBack(),
      ];
      for (const goBack of back) {
        await rows.nth(1).focus();
        await page.keyboard.press("Enter");
        await expect(page.locator(".sheet").first()).toBeVisible();
        await goBack();
        await expect(page).toHaveURL(here);
        await expect(rows).toHaveCount(3);
        await expect(rows.nth(1)).toHaveText(second);
      }
      // The arrow goes on from the row that was opened.
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await page.keyboard.press("ArrowDown");
      await expect(rows.nth(1)).toBeFocused();
    });

    test("GST to pay: month by month, from the first bill or from the opening credit", { tag: GST }, async ({ page }) => {
      const { api } = await firmWithBills(page, tag(`SGP${i}`));
      await page.goto("/summary/2026-27?view=gst");
      const month = (m: string) => page.locator(`tbody[data-month="${m}"] tr`);
      await expect(page.getByText("Estimate. Your CA confirms the final amount.")).toBeVisible();
      await expect(page.getByText("Starts in March 2026, the month of your first bill, with no credit.")).toBeVisible();
      // April: C50 S50 I50 collected, C10 S10 from purchases -> cash C40 S40 I50
      await expect(month("2026-04").nth(0).locator("td")).toHaveText(["April 2026", "150.00", "0.00", "20.00", "20.00", "130.00", "0.00"]);
      await expect(month("2026-04").nth(1).locator("td")).toHaveText(["CGST", "50.00", "0.00", "10.00", "10.00", "40.00", "0.00"]);
      await expect(month("2026-04").nth(3).locator("td")).toHaveText(["IGST", "50.00", "0.00", "0.00", "0.00", "50.00", "0.00"]);

      // IGST 100 in hand: 50 pays IGST; 25 and 25 go to CGST and SGST -> cash C15 S15.
      await api.put("/businesses/gst-opening", { month: "2026-04", cgst: 0, sgst: 0, igst: 10_000 });
      await page.reload();
      await expect(page.getByText(/^Starts in April 2026 with your opening credit: CGST ₹0.00, SGST ₹0.00, IGST ₹100.00/)).toBeVisible();
      await expect(month("2026-04").nth(0).locator("td")).toHaveText(["April 2026", "150.00", "100.00", "20.00", "120.00", "30.00", "0.00"]);
      await expect(month("2026-04").nth(3).locator("td")).toHaveText(["IGST", "50.00", "100.00", "0.00", "50.00", "0.00", "0.00"]);
      // Collected 690, credit from purchases 20, used 120, cash 570 (30 in April, 540 in August).
      await expect(page.getByTestId("gst-total").locator("td")).toHaveText(["Total", "690.00", "", "20.00", "120.00", "570.00", ""]);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.waitForURL("**/summary/2026-27/2026-04");
    });

    test("Excel for the CA: every bill of the month, and totals that match the screen", { tag: GST }, async ({ page }) => {
      const t = tag(`SXL${i}`);
      const { sell } = await firmWithBills(page, t);
      for (let k = 0; k < 22; k++) await sell("2026-04-20", 100 + k); // more than one page
      await page.goto("/summary/2026-27/2026-04");
      await expect(page.getByTestId("showing")).toHaveText("Showing 1–20 of 25");
      const onScreen = await page.getByRole("table", { name: "Sales by GST rate" }).locator("tfoot td").allTextContents();
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel" }).click()]);
      expect(file.suggestedFilename()).toBe(`Summary ${t} FIRM April 2026.xlsx`);
      const path = await file.path();
      const sheet = (n: number) => execFileSync("unzip", ["-p", path, `xl/worksheets/sheet${n}.xml`]).toString();
      const names = execFileSync("unzip", ["-p", path, "xl/workbook.xml"]).toString();
      for (const name of ["Sales register", "Purchase register", "HSN summary", "GST summary"]) expect(names).toContain(`name="${name}"`);
      expect(sheet(1).match(/<t xml:space="preserve">\d+\/2026-27<\/t>/g)).toHaveLength(24); // 2 + 22 sales
      // The last row's numbers, in paise: taxable, CGST, SGST, IGST, round off, total.
      const last = [...sheet(1).split("<row ").at(-1)!.matchAll(/<v>([^<]+)<\/v>/g)].map((m) => Math.round(Number(m[1]) * 100));
      const screen = onScreen.slice(1).map((x) => Number(x.replace(/[,.]/g, "")));
      expect([...last.slice(0, 4), last[5]]).toEqual(screen);
      expect(sheet(3)).toContain("62114290");
      expect(sheet(4)).toContain("Estimate. Your CA confirms the final amount.");

      await page.goto("/summary/2026-27");
      const [year] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel, full year" }).click()]);
      expect(year.suggestedFilename()).toBe(`Summary ${t} FIRM Full year 2026-27.xlsx`);
    });

    test("Print: every view has the firm on top; a month prints all its bills; a bill opened from here still prints 3 pages", { tag: ["@summary"] }, async ({ page }) => {
      const t = tag(`SPR${i}`);
      const { sell } = await firmWithBills(page, t);
      for (let k = 0; k < 42; k++) await sell("2026-04-20", 100 + k);
      await page.addInitScript(() => {
        window.print = () => document.body.setAttribute("data-printed", String(Number(document.body.getAttribute("data-printed") ?? 0) + 1));
      });
      const pages = async () => (await page.pdf({ preferCSSPageSize: true })).toString("latin1").match(/\/Type\s*\/Page\b/g)!.length;
      for (const [path, title] of [
        ["/summary", "Summary of all years"],
        ["/summary/2026-27", "Summary 2026-27, by month"],
        ["/summary/2026-27?view=quarter", "Summary 2026-27, by quarter"],
        ["/summary/2026-27?view=year", "Summary 2026-27"],
        ["/summary/2026-27?view=gst", "Summary 2026-27, GST to pay"],
      ]) {
        await page.goto(path!);
        await page.getByRole("button", { name: "Print", exact: true }).click();
        await expect(page.locator("body[data-printed='1']")).toHaveCount(1);
        await page.emulateMedia({ media: "print" });
        await expect(page.locator(".print-area").getByText(title!, { exact: true })).toBeVisible();
        await expect(page.locator(".print-area").getByText(`${t} FIRM`)).toBeVisible();
        await expect(page.getByRole("button", { name: "Print", exact: true })).toBeHidden();
        await page.emulateMedia({ media: null });
      }

      await page.goto("/summary/2026-27/2026-04?type=purchases&sort=oldest");
      const rows = page.getByRole("table", { name: "Bills" }).locator("tbody tr");
      await expect(rows).toHaveCount(1);
      await page.getByRole("button", { name: "Print", exact: true }).click();
      await expect(rows).toHaveCount(45); // 44 sales and 1 purchase
      expect(await pages()).toBe(2);
      await expect(rows).toHaveCount(1); // after printing, the screen is as it was

      await page.getByRole("radio", { name: "All bills" }).click();
      await page.getByRole("link", { name: "1/2026-27", exact: true }).click();
      await expect(page.locator(".sheet")).toHaveCount(3);
      expect(await pages()).toBe(3);
    });

    test("Back leaves a month in one press after paging, and remembers GST to pay", { tag: ["@summary", "@paging"] }, async ({ page }) => {
      const { sell } = await firmWithBills(page, tag(`SBK${i}`));
      for (let k = 0; k < 42; k++) await sell("2026-09-05", 100 + k);
      await page.goto("/summary/2026-27?view=gst");
      const rows = page.getByRole("table", { name: "Bills" }).locator("tbody tr");
      const gst = page.getByRole("table", { name: "GST to pay" });
      const leave = [() => page.getByRole("link", { name: /^Back to the year/ }).click(), () => page.keyboard.press("Escape")];
      for (const goBack of leave) {
        await gst.getByText("September 2026").click();
        await page.getByRole("link", { name: "Page 2" }).click();
        await expect(page.getByTestId("showing")).toHaveText("Showing 21–40 of 42");
        await page.getByRole("link", { name: "Page 3" }).click();
        await expect(rows).toHaveCount(2);
        await rows.first().focus();
        await page.keyboard.press("Enter");
        await expect(page.locator(".sheet").first()).toBeVisible();
        await page.getByRole("link", { name: "Back to bills" }).click();
        await expect(rows).toHaveCount(2); // the same page of the month
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await goBack();
        await expect(page).toHaveURL(/\/summary\/2026-27\?view=gst$/);
        await expect(gst).toBeVisible();
      }
    });

    test("paper: crores fit in every view, and Summary does not blank another page", { tag: ["@summary"] }, async ({ page }) => {
      const { customer } = await firmWithBills(page, tag(`SPP${i}`));
      // Every amount becomes ₹9,99,99,999.99 and more; the layout is what is tested here.
      await page.route(/\/api\/summary\//, async (route) => {
        const big = (v: unknown, key = ""): unknown =>
          Array.isArray(v) ? v.map((x) => big(x)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, big(x, k)])) : typeof v === "number" && !/gstRateBp|^bills$|page|pageSize|total$/.test(key) ? 999_999_99_99 : key === "total" && v ? 11_999_999_99_99 : v;
        const reply = await route.fetch();
        const json = (await reply.json()) as { bills?: { total: number } };
        const out = big(json) as { bills?: object };
        if (json.bills) out.bills = { ...out.bills, total: json.bills.total };
        await route.fulfill({ response: reply, json: out });
      });
      for (const path of ["/summary", "/summary/2026-27", "/summary/2026-27?view=quarter", "/summary/2026-27?view=year", "/summary/2026-27?view=gst", "/summary/2026-27/2026-04"]) {
        await page.goto(path);
        await expect(page.locator(".print-flat table").first()).toBeVisible();
        await page.emulateMedia({ media: "print" });
        await page.setViewportSize({ width: 703, height: 1000 }); // A4 less its margins
        const over = await page.locator(".print-flat").evaluateAll((els) => els.map((e) => e.scrollWidth - e.clientWidth));
        expect(Math.max(...over), path).toBeLessThanOrEqual(0);
        await page.emulateMedia({ media: null });
        await page.setViewportSize({ width: 1280, height: 900 });
      }

      await page.goto(`/customers/${customer.id}`);
      const bills = page.getByRole("table", { name: "Sale bills" });
      await expect(bills).toBeVisible();
      await page.getByRole("link", { name: "Summary" }).click();
      await expect(page.getByRole("table", { name: "Financial years" })).toBeVisible();
      await page.goBack();
      await expect(bills).toBeVisible();
      await page.emulateMedia({ media: "print" });
      await expect(bills).toBeVisible();
    });

    test("Back and Esc follow the trail to its start: bill, party, the same bill; also after a reload", { tag: ["@summary"] }, async ({ page }) => {
      const { april, customer } = await firmWithBills(page, tag(`STR${i}`));
      const month = "/summary/2026-27/2026-04";
      // With its number: an empty sheet is drawn before the app has started, and Back is then a plain link.
      const sheet = page.locator(".sheet").filter({ hasText: april.invoiceNo }).first();
      const sales = page.getByRole("table", { name: "Sale bills" });
      for (const how of ["Esc", "link"]) {
        await page.goto(month);
        await page.getByRole("link", { name: april.invoiceNo, exact: true }).click();
        await expect(sheet).toBeVisible();
        await page.getByRole("link", { name: customer.name }).first().click();
        await expect(sales).toBeVisible();
        await sales.getByRole("link", { name: april.invoiceNo, exact: true }).click();
        await expect(sheet).toBeVisible();
        await page.reload();
        await expect(sheet).toBeVisible();
        // One step back each time. Waiting for the page itself: its address changes a moment earlier.
        for (const [path, drawn] of [
          [`/customers/${customer.id}`, sales],
          [`/bills/${april.id}`, sheet],
          [month, page.getByRole("table", { name: "Bills" })],
        ] as const) {
          if (how === "Esc") await page.keyboard.press("Escape");
          else await page.getByRole("link", { name: /^Back to/ }).click();
          await expect(drawn).toBeVisible();
          await expect(page).toHaveURL(new RegExp(`${path}$`));
        }
      }
    });

    test("Esc still works after clicking a party's own name, and from a half-edited item", { tag: ["@summary", "@items"] }, async ({ page }) => {
      const { api, customer } = await firmWithBills(page, tag(`SES${i}`));
      await page.goto("/customers?sort=bills");
      await page.getByRole("link", { name: customer.name }).first().click();
      await expect(page.getByRole("table", { name: "Sale bills" })).toBeVisible();
      await page.keyboard.press("F6");
      await page.getByRole("dialog").getByRole("link", { name: customer.name }).click();
      await expect(page.getByRole("dialog")).toBeHidden();
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(/\/customers\?sort=bills$/);

      for (let k = 0; k < 21; k++) await api.post("/items", { description: `ITEM ${k}`, hsnCode: "62114290", unit: "PCS" });
      await page.goto("/items?page=2");
      const row = page.locator("tr[data-row]").first();
      for (const leave of [() => page.keyboard.press("Escape"), () => page.getByRole("link", { name: /^Back to/ }).click()]) {
        await row.focus();
        await page.keyboard.press("Enter");
        const name = page.getByLabel("Item name");
        await name.fill("CHANGED");
        await name.blur();
        await leave();
        await page.getByRole("dialog").getByRole("button", { name: "Discard changes" }).click();
        await expect(page).toHaveURL(/\/items\?page=2$/);
        await expect(row).toBeVisible();
      }
    });

    test("phone: only the tables scroll sideways, never the page", { tag: ["@summary"] }, async ({ page }) => {
      await firmWithBills(page, tag(`SPN${i}`));
      await page.setViewportSize({ width: 390, height: 800 });
      for (const path of ["/summary", "/summary/2026-27", "/summary/2026-27?view=quarter", "/summary/2026-27?view=gst", "/summary/2026-27/2026-04"]) {
        await page.goto(path);
        await expect(page.locator("main table").first()).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
      }
    });

    test("a receipt saved with F6 on top of Summary shows at once", { tag: ["@summary", "@payments"] }, async ({ page }) => {
      const { customer } = await firmWithBills(page, tag(`SF6${i}`));
      const today = new Date(Date.now() + 5.5 * 3600_000); // India
      const start = today.getUTCFullYear() - (today.getUTCMonth() < 3 ? 1 : 0);
      await page.goto(`/summary/${start}-${String(start + 1).slice(2)}`);
      const row = page.getByRole("table", { name: "Month totals" }).locator("tbody tr").nth((today.getUTCMonth() + 9) % 12);
      await expect(row).toBeVisible();
      await expect(row).not.toContainText("123.00");
      await page.keyboard.press("F6");
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("combobox", { name: "Customer" }).pressSequentially(customer.name);
      await dialog.getByRole("option").filter({ hasText: customer.name }).click();
      await dialog.getByLabel("Amount received (₹)").fill("123");
      await dialog.getByRole("button", { name: "Save receipt" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(row).toContainText("123.00");
    });

    test("phone: Back from a tapped card returns to that list, not an older page", { tag: ["@summary"] }, async ({ page }) => {
      const { april, purchase, customer, api } = await firmWithBills(page, tag(`SPB${i}`));
      const { item } = await api.post<{ item: { id: string } }>("/items", { description: "CARD ITEM", hsnCode: "62114290", unit: "PCS" });
      await page.setViewportSize({ width: 390, height: 800 });
      const back = page.getByRole("link", { name: /^Back to/ });
      await page.goto("/summary/2026-27/2026-04");
      await page.getByRole("link", { name: april.invoiceNo, exact: true }).click();
      await page.waitForURL(`**/bills/${april.id}`);
      await back.click();
      await page.waitForURL("**/summary/2026-27/2026-04");
      for (const [list, path] of [
        ["/bills?sort=oldest", `/bills/${april.id}`],
        ["/purchases?sort=oldest", `/purchases/${purchase.id}`],
        ["/customers?sort=bills", `/customers/${customer.id}`],
        ["/items?q=CARD", `/items/${item.id}`],
      ] as const) {
        await page.goto(list);
        await page.locator(`ul a[href="${path}"]`).first().click();
        await page.waitForURL(`**${path}`);
        await back.click();
        await expect(page).toHaveURL(new RegExp(`${list.replace("?", "\\?")}$`));
      }
    });
  });
}
