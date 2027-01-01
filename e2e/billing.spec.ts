// New sale bill, fast: keys, one blank bill after another, never two bills from one form.
import { expect, test, type Page } from "@playwright/test";
import { makeContact, makeItem, ownFirm, tag, type Api } from "./api";
import { choose, lastBill, saveBill } from "./pages";
import { runs } from "./repeat";

const customerBox = (page: Page) => page.getByRole("combobox", { name: "Customer" });
const pieces = (page: Page, n: number) => page.getByRole("textbox", { name: `Pieces, line ${n}` });
const rate = (page: Page, n: number) => page.getByRole("textbox", { name: `Rate in rupees, line ${n}` });
const billCount = async (api: Api) => (await api.get<{ total: number }>("/sales?pageSize=1")).total;

async function firm(page: Page, prefix: string) {
  const t = tag(prefix);
  const api = await ownFirm(page, `${t} FIRM`);
  const customer = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
  const item = await makeItem(api, `${t} KURTA`, 100);
  return { t, api, customer, item };
}

/** Fills one line: 2 pieces at ₹1,000, so the total is ₹2,100. */
async function fill(page: Page, customer: string, item: string) {
  await choose(page, "Customer", customer, customer);
  await choose(page, /Add (another )?item/, item, item);
  await pieces(page, 1).fill("2");
  await rate(page, 1).fill("1000");
}

for (const i of runs) {
  test.describe(`fast billing #${i + 1}`, () => {
    test("after saving: a blank bill, same date, cursor in Customer, and the last bill on top", { tag: ["@billing", "@sales"] }, async ({ page }) => {
      const { api, customer, item } = await firm(page, `NXT${i}`);
      await page.goto("/bills/new");
      await expect(customerBox(page)).toBeFocused();
      await expect(lastBill(page)).toHaveCount(0);
      await page.getByLabel("Bill date").fill("2026-12-05");
      await fill(page, customer.name, item.designNo);
      const bill = await saveBill(page);

      await expect(page).toHaveURL(/\/bills\/new$/);
      await expect(lastBill(page)).toContainText(bill.invoiceNo);
      await expect(lastBill(page)).toContainText(customer.name);
      await expect(lastBill(page)).toContainText("₹2,100.00");
      await expect(customerBox(page)).toBeFocused();
      await expect(customerBox(page)).toHaveValue("");
      await expect(pieces(page, 1)).toHaveCount(0);
      await expect(page.getByLabel("Bill date")).toHaveValue("2026-12-05");

      // A key press too many saves nothing and complains about nothing.
      await page.keyboard.press("ControlOrMeta+s");
      await expect(page.getByText("Choose a customer")).toHaveCount(0);
      expect(await billCount(api)).toBe(1);

      // The link opens that bill. New bill then starts again, with today's date.
      await lastBill(page).getByRole("link", { name: "Open bill" }).click();
      await page.waitForURL(`**/bills/${bill.id}`);
      await page.getByRole("link", { name: /New bill/ }).first().click();
      await page.waitForURL("**/bills/new");
      await expect(page.getByLabel("Bill date")).toHaveValue(await page.evaluate(() => new Date().toLocaleDateString("en-CA")));
      await expect(lastBill(page)).toHaveCount(0);
    });

    test("one form is one bill: keys pressed again and again, and a reply that got lost", { tag: ["@billing", "@sales"] }, async ({ page }) => {
      const { api, customer, item } = await firm(page, `ONE${i}`);
      await page.goto("/bills/new");
      await fill(page, customer.name, item.designNo);
      await page.route("**/api/sales", async (route) => {
        await new Promise((ok) => setTimeout(ok, 400)); // a slow line
        await route.continue();
      });
      await saveBill(page, async () => {
        for (let k = 0; k < 4; k++) await page.keyboard.press("ControlOrMeta+s");
      });
      await page.waitForTimeout(600);
      expect(await billCount(api)).toBe(1);

      // The bill reaches the server, the reply does not reach the screen. Saving again is not a second bill.
      await page.unroute("**/api/sales");
      await fill(page, customer.name, item.designNo);
      await page.route("**/api/sales", async (route) => {
        await route.fetch();
        await route.abort();
      }, { times: 1 });
      await page.keyboard.press("ControlOrMeta+s");
      await expect(page.getByRole("alert").filter({ hasText: "Cannot reach the server" })).toBeVisible();
      await expect(pieces(page, 1)).toHaveValue("2");
      await saveBill(page, () => page.keyboard.press("ControlOrMeta+s"));
      expect(await billCount(api)).toBe(2);
    });
  });
}
