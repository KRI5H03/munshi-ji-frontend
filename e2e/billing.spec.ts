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

/** Replaces the print window. Notes what would go to paper each time; `fail` makes it throw. */
async function watchPrint(page: Page, fail = false) {
  await page.addInitScript((broken) => {
    const w = window as unknown as { prints: { title: string; sheets: string[] }[]; leaked: number };
    w.prints = [];
    w.leaked = 0;
    window.print = () => {
      w.prints.push({ title: document.title, sheets: [...document.querySelectorAll<HTMLElement>(".sheet")].map((s) => s.textContent ?? "") });
      if (broken) throw new Error("no printer");
      window.dispatchEvent(new Event("afterprint"));
    };
    // Ctrl+P that nobody stopped would open the browser's own print of the form.
    document.addEventListener("DOMContentLoaded", () => setTimeout(() => window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "p") setTimeout(() => (w.leaked += e.defaultPrevented ? 0 : 1));
    })));
  }, fail);
  const read = <T,>(key: string) => page.evaluate((k) => (window as unknown as Record<string, T>)[k]!, key);
  return { prints: () => read<{ title: string; sheets: string[] }[]>("prints"), leaked: () => read<number>("leaked") };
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

    test("Ctrl+P saves and prints the bill page's print; pressed twice it is one bill, one print", { tag: ["@billing", "@sales"] }, async ({ page }) => {
      const paper = await watchPrint(page);
      const { api, customer, item } = await firm(page, `PRT${i}`);
      await page.goto("/bills/new");
      // Nothing typed yet: no browser print, no bill.
      await expect(customerBox(page)).toBeFocused();
      await page.keyboard.press("ControlOrMeta+p");
      await expect(page.getByText("Choose a customer")).toBeVisible();
      expect([await paper.leaked(), (await paper.prints()).length]).toEqual([0, 0]);

      await fill(page, customer.name, item.designNo);
      await expect(page.getByRole("button", { name: /^Save bill (Ctrl\+|⌘)S$/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /^Save and print (Ctrl\+|⌘)P$/ })).toBeVisible();
      const bill = await saveBill(page, async () => {
        await page.keyboard.press("ControlOrMeta+p");
        await page.keyboard.press("ControlOrMeta+p");
      });
      await expect.poll(async () => (await paper.prints()).length).toBe(1);
      await expect(customerBox(page)).toBeFocused();
      await expect(customerBox(page)).toHaveValue("");
      const [print] = await paper.prints();
      expect(print!.title).toContain(bill.invoiceNo.replace("/", "-"));
      expect([await billCount(api), await paper.leaked()]).toEqual([1, 0]);

      // On paper: three sheets and nothing of the form. The same sheets as the bill page.
      await page.emulateMedia({ media: "print" });
      await expect(page.locator(".sheet").first()).toBeVisible();
      await expect(page.getByRole("button", { name: /^Save bill/ })).toBeHidden();
      await expect(page.getByRole("heading", { name: "New bill" })).toBeHidden();
      const pages = (await page.pdf({ preferCSSPageSize: true })).toString("latin1").match(/\/Type\s*\/Page\b/g)!.length;
      expect(pages).toBe(3);
      await page.emulateMedia({ media: "screen" });
      await page.goto(`/bills/${bill.id}`);
      await expect(page.locator(".sheet")).toHaveCount(3);
      expect(await page.locator(".sheet").allTextContents()).toEqual(print!.sheets);
    });

    test("a print that fails: the bill stays saved, and is not saved again", { tag: ["@billing", "@sales"] }, async ({ page }) => {
      await watchPrint(page, true);
      const { api, customer, item } = await firm(page, `NOP${i}`);
      await page.goto("/bills/new");
      await fill(page, customer.name, item.designNo);
      const bill = await saveBill(page, () => page.keyboard.press("ControlOrMeta+p"));
      await expect(page.getByText(`Bill ${bill.invoiceNo} is saved, but it could not be printed.`, { exact: false })).toBeVisible();
      await page.keyboard.press("ControlOrMeta+p");
      await page.keyboard.press("ControlOrMeta+s");
      await expect(customerBox(page)).toBeFocused();
      expect(await billCount(api)).toBe(1);
    });

    test("Enter walks through the boxes and never saves; ? shows Ctrl+P", { tag: ["@billing", "@keys"] }, async ({ page }) => {
      const { api, customer, item } = await firm(page, `ENT${i}`);
      await page.goto("/bills/new");
      await fill(page, customer.name, item.designNo);
      await pieces(page, 1).focus();
      for (const next of [rate(page, 1), page.getByRole("combobox", { name: "Add another item" }), page.getByLabel("Discount 1 (%)"), page.getByLabel("Discount 2 (%)")]) {
        await page.keyboard.press("Enter");
        await expect(next).toBeFocused();
      }
      for (let k = 0; k < 5; k++) await page.keyboard.press("Enter");
      await expect(page.getByLabel("Discount 2 (%)")).toBeFocused();
      expect(await billCount(api)).toBe(0);
      await page.getByLabel("Discount 2 (%)").blur();
      await page.keyboard.press("?");
      await expect(page.getByRole("dialog", { name: "Keys" })).toContainText("Ctrl + P");
    });

    test("customer not found: Add <name> opens the form in a popup; the bill keeps what was typed", { tag: ["@billing", "@customers"] }, async ({ page }) => {
      const { t, api, item } = await firm(page, `NWC${i}`);
      await makeContact(api, { name: `${t} SUPP`, contactType: "supplier", city: "Agra", stateCode: "09" });
      await page.goto("/bills/new");
      await choose(page, /Add (another )?item/, item.designNo, item.designNo);
      await pieces(page, 1).fill("3");
      await rate(page, 1).fill("500");
      await page.getByLabel("Discount 1 (%)").fill("10");

      // One letter off an existing name: the match comes first, Add is the last choice.
      await customerBox(page).fill(`${t} CUS`);
      await expect(page.getByRole("option")).toHaveText([new RegExp(`${t} CUST`), `Add ${t} CUS`]);
      // Exactly an existing name, in any case: nothing to add. A supplier cannot be billed, so it is not a match.
      await customerBox(page).fill(`${t} cust`.toLowerCase());
      await expect(page.getByRole("option")).toHaveText([new RegExp(`${t} CUST`)]);
      await customerBox(page).fill(`${t} SUPP`);
      await expect(page.getByRole("option")).toHaveText([`Add ${t} SUPP`]);

      // Typed fast, with Enter before the search has answered.
      const name = `${t} Nayi Dukan`;
      await customerBox(page).fill(name);
      await page.keyboard.press("Enter");
      const popup = page.getByRole("dialog", { name: "Add customer" });
      await expect(popup.getByLabel("Name")).toHaveValue(name);
      await expect(popup.getByLabel("City")).toBeFocused();
      await expect(popup.getByRole("radio", { name: "Supplier" })).toHaveCount(0);

      // Esc closes only the popup, even half filled. The bill and the typed name are still there.
      await page.keyboard.type("Kanpur");
      await page.keyboard.press("Escape");
      await expect(popup).toHaveCount(0);
      await expect(page).toHaveURL(/\/bills\/new$/);
      await expect(customerBox(page)).toBeFocused();
      await expect(customerBox(page)).toHaveValue(name);
      await expect(pieces(page, 1)).toHaveValue("3");
      // The bill is still guarded: leaving asks first.
      await page.getByRole("link", { name: "Back to bills" }).click();
      const ask = page.getByRole("dialog", { name: "Discard changes?" });
      await expect(ask).toBeVisible();
      await ask.getByRole("button", { name: "Keep editing" }).click();

      // Again, and save with Ctrl+S: first a missing state, then right. No bill is saved by it.
      await customerBox(page).focus();
      await page.getByRole("option", { name: `Add ${name}` }).click();
      await page.keyboard.type("Kanpur");
      await page.keyboard.press("ControlOrMeta+s");
      await expect(popup.getByText("Choose the state, or enter a GSTIN")).toBeVisible();
      await popup.getByLabel("State").selectOption("09");
      await page.keyboard.press("ControlOrMeta+s");
      await expect(popup).toHaveCount(0);
      await expect(page.getByText("Kanpur, Uttar Pradesh, no GSTIN")).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Add another item" })).toBeFocused();
      await expect(pieces(page, 1)).toHaveValue("3");
      await expect(rate(page, 1)).toHaveValue("500");
      await expect(page.getByLabel("Discount 1 (%)")).toHaveValue("10");
      expect(await billCount(api)).toBe(0);
      // 3 x 500 - 10% = 1,350; + 5% = 1,417.50, rounded to 1,418.
      expect((await saveBill(page)).grandTotal).toBe(141_800);
    });

    test("item not found: Add <name> opens the item form; the item lands on the bill, cursor in pieces", { tag: ["@billing", "@items"] }, async ({ page }) => {
      const { t, api, customer, item } = await firm(page, `NWI${i}`);
      await page.goto("/bills/new");
      await fill(page, customer.name, item.designNo);
      const box = page.getByRole("combobox", { name: "Add another item" });
      // A design number that exists is not a new item.
      await box.fill(item.designNo.toLowerCase());
      await expect(page.getByRole("option")).toHaveCount(1);

      const name = `${t} SHERWANI`;
      await box.fill(name);
      await page.keyboard.press("Enter");
      const popup = page.getByRole("dialog", { name: "Add item" });
      await expect(popup.getByLabel("Item name")).toHaveValue(name);
      await page.keyboard.press("Escape");
      await expect(popup).toHaveCount(0);
      await expect(box).toBeFocused();
      await expect(box).toHaveValue(name);

      await page.keyboard.press("ArrowDown"); // opens the list again
      await page.keyboard.press("Enter");
      await expect(popup.getByLabel("Design no. (optional)")).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.type("62114290");
      await page.keyboard.press("Enter"); // unit
      await page.keyboard.press("Enter"); // opening stock
      await page.keyboard.type("20");
      await page.keyboard.press("Enter"); // the save button
      await page.keyboard.press("Enter");
      await expect(popup).toHaveCount(0);
      await expect(pieces(page, 2)).toBeFocused();
      await expect(box).toHaveValue("");
      await page.keyboard.type("4");
      await page.keyboard.press("Enter");
      await page.keyboard.type("250");
      await expect(pieces(page, 1)).toHaveValue("2");
      // 2 x 1,000 + 4 x 250 = 3,000; + 5% = 3,150.
      expect((await saveBill(page)).grandTotal).toBe(315_000);
      expect(await billCount(api)).toBe(1);
    });

    test("last rate: filled from this customer's newest bill, never over a typed rate, and again when the customer changes", { tag: ["@billing", "@sales"] }, async ({ page }) => {
      const { t, api, customer: a, item: kurta } = await firm(page, `LST${i}`);
      const b = await makeContact(api, { name: `${t} BABA`, contactType: "both", city: "Agra", stateCode: "09" });
      const shirt = await makeItem(api, `${t} SHIRT`, 100);
      const sell = (who: string, date: string, itemId: string, r: number) =>
        api.post<{ invoice: { id: string } }>("/sales", { date, billedToContactId: who, lines: [{ itemId, qty: 1, rate: r }] });
      await sell(a.id, "2026-12-10", kurta.id, 85_050);
      await sell(a.id, "2026-12-01", kurta.id, 70_000); // saved later, but an older date
      const wrong = (await sell(a.id, "2026-12-20", kurta.id, 99_900)).invoice;
      await api.post(`/sales/${wrong.id}/cancel`, { reason: "test" });
      await sell(b.id, "2026-11-05", kurta.id, 90_000);
      await sell(b.id, "2026-11-05", shirt.id, 40_000);

      await page.goto("/bills/new");
      // Item first, customer after: filled once the customer is known.
      await expect(customerBox(page)).toBeFocused();
      await page.keyboard.press("Escape"); // its list covers the item box
      await choose(page, /Add (another )?item/, kurta.designNo, kurta.designNo);
      await expect(rate(page, 1)).toHaveValue("");
      await choose(page, "Customer", a.name, a.name);
      await expect(rate(page, 1)).toHaveValue("850.50");
      await expect(page.getByText("Last rate, 10 Dec 2026")).toBeVisible();
      // Never bought by this customer: empty.
      await choose(page, /Add (another )?item/, shirt.designNo, shirt.designNo);
      await choose(page, /Add (another )?item/, kurta.designNo, kurta.designNo);
      await expect(rate(page, 3)).toHaveValue("850.50");
      await expect(rate(page, 2)).toHaveValue("");

      // Typing replaces the filled rate; its small text goes.
      await pieces(page, 1).focus();
      await page.keyboard.press("Enter");
      await page.keyboard.type("800");
      await expect(rate(page, 1)).toHaveValue("800");
      await expect(page.getByText(/^Last rate/)).toHaveCount(1);

      // Another customer: line 1 was typed and stays, lines 2 and 3 get the new customer's rates.
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await expect(rate(page, 3)).toHaveValue("");
      await choose(page, "Customer", b.name, b.name);
      await expect(rate(page, 2)).toHaveValue("400");
      await expect(rate(page, 3)).toHaveValue("900");
      await expect(rate(page, 1)).toHaveValue("800");
      await expect(page.getByText("Last rate, 5 Nov 2026")).toHaveCount(2);

      // A slow answer never lands on a rate typed meanwhile, nor comes from the customer before.
      await page.route("**/api/sales/last-rates**", async (route) => {
        await new Promise((ok) => setTimeout(ok, 700));
        await route.continue();
      });
      await choose(page, /Add (another )?item/, kurta.designNo, kurta.designNo);
      await rate(page, 4).fill("5");
      await page.waitForTimeout(1000);
      await expect(rate(page, 4)).toHaveValue("5");
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await choose(page, "Customer", a.name, a.name);
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await choose(page, "Customer", b.name, b.name);
      await expect(rate(page, 3)).toHaveValue("900");
      await page.waitForTimeout(800);
      await expect(rate(page, 3)).toHaveValue("900");
    });

    test("the whole sale bill without the mouse: new customer, new item, a second bill with the last rate, save and print", { tag: ["@billing", "@keys"] }, async ({ page }) => {
      const paper = await watchPrint(page);
      const t = tag(`KEY${i}`);
      const api = await ownFirm(page, `${t} FIRM`);
      const [customer, item] = [`${t} DUKAN`, `${t} KURTA`];
      const key = (k: string) => page.keyboard.press(k);
      const type = (text: string) => page.keyboard.type(text, { delay: 5 });
      const itemBox = page.getByRole("combobox", { name: /Add (another )?item/ });
      // From here on: the keyboard only. Nothing is clicked or filled in by the test.
      await page.goto("/bills");
      await expect(page.getByRole("heading", { name: "Bills", exact: true })).toBeVisible();
      await key("F8");
      await expect(customerBox(page)).toBeFocused();

      // A customer nobody has billed before.
      await type(customer);
      await key("Enter");
      const addCustomer = page.getByRole("dialog", { name: "Add customer" });
      await expect(addCustomer.getByLabel("City")).toBeFocused();
      await type("Agra");
      for (const next of ["Phone (optional)", "GSTIN (optional)", "State"]) {
        await key("Enter");
        await expect(addCustomer.getByLabel(next)).toBeFocused();
      }
      await type("09");
      await expect(addCustomer.getByLabel("State")).toHaveValue("09");
      await key("Enter"); // PAN
      await key("Enter"); // the save button
      await key("Enter");

      // A new item, 50 in stock.
      await expect(itemBox).toBeFocused();
      await type(item);
      await key("Enter");
      const addItem = page.getByRole("dialog", { name: "Add item" });
      await expect(addItem.getByLabel("Design no. (optional)")).toBeFocused();
      await key("Enter");
      await type("62114290");
      await key("Enter"); // unit
      await key("Enter"); // opening stock
      await type("50");
      await key("Enter"); // the save button
      await key("Enter");

      // Never bought: the rate is empty. 10 x 850 = 8,500, + 5% = 8,925.
      await expect(pieces(page, 1)).toBeFocused();
      await type("10");
      await key("Enter");
      await expect(rate(page, 1)).toBeFocused();
      await expect(rate(page, 1)).toHaveValue("");
      await type("850");
      expect((await saveBill(page, () => key("ControlOrMeta+s"))).grandTotal).toBe(892_500);

      // The next bill, for the same customer: the rate is there already. 4 x 850 = 3,400, + 5% = 3,570.
      await expect(customerBox(page)).toBeFocused();
      await type(customer);
      await key("Enter");
      await expect(itemBox).toBeFocused();
      await type(item);
      await key("Enter");
      await expect(pieces(page, 1)).toBeFocused();
      await type("4");
      await expect(rate(page, 1)).toHaveValue("850");
      const today = await page.evaluate(() => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
      await expect(page.getByText(`Last rate, ${today}`)).toBeVisible();
      const second = await saveBill(page, () => key("ControlOrMeta+p"));
      expect(second.grandTotal).toBe(357_000);
      await expect.poll(async () => (await paper.prints()).length).toBe(1);
      const sheets = (await paper.prints())[0]!.sheets;
      expect(sheets).toHaveLength(3);
      for (const text of [second.invoiceNo, customer, item, "3,570.00"]) expect(sheets[0]).toContain(text);
      await expect(customerBox(page)).toBeFocused();
      expect(await billCount(api)).toBe(2);
    });
  });
}
