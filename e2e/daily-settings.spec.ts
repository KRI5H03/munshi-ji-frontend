// Firm settings for daily use: Track stock, banks, and items without a design number.
import { expect, test } from "@playwright/test";
import { makeContact, ownFirm, tag } from "./api";
import { choose } from "./pages";
import { runs } from "./repeat";

for (const i of runs) {
  test.describe(`daily settings #${i + 1}`, () => {
    test("track stock OFF: stock is hidden everywhere, sells with 0 stock, cancels", { tag: ["@daily", "@stock"] }, async ({ page }) => {
      const t = tag(`STK${i}`);
      const api = await ownFirm(page, `${t} FIRM`);
      const customer = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      const item = (await api.post<{ item: { id: string } }>("/items", { description: `${t} KURTA`, hsnCode: "62114290", unit: "PCS" })).item;

      await page.goto("/items");
      await expect(page.getByRole("columnheader", { name: "In stock" })).toBeVisible();
      await page.goto("/settings");
      const sw = page.getByRole("switch", { name: "Track stock" });
      await expect(sw).toBeChecked();
      await sw.click();
      await expect(sw).not.toBeChecked();

      await page.goto("/items");
      await expect(page.getByRole("cell", { name: `${t} KURTA`, exact: true })).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/stock/i);
      await page.goto("/items/new");
      await expect(page.getByLabel("HSN code")).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/stock/i);

      await page.goto("/bills/new");
      await choose(page, "Customer", customer.name, customer.name);
      await choose(page, /Add (another )?item/, `${t} KURTA`, `${t} KURTA`);
      await page.getByRole("textbox", { name: "Pieces, line 1" }).fill("5");
      await page.getByRole("textbox", { name: "Rate in rupees, line 1" }).fill("1000");
      await expect(page.locator("main")).not.toContainText(/stock/i);
      await page.getByRole("button", { name: /Save bill/ }).click();
      await page.waitForURL(/\/bills\/[0-9a-f-]{36}$/);
      // Blank design number prints as blank.
      await expect(page.locator(".sheet").first()).toContainText(`${t} KURTA`);
      await expect(page.locator(".sheet").first()).not.toContainText(/null|undefined/);
      await page.getByRole("button", { name: "Cancel bill" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).not.toContainText(/stock/i);
      await dialog.getByRole("textbox", { name: "Reason" }).fill("test");
      await dialog.getByRole("button", { name: "Cancel bill" }).click();
      await expect(page.getByText(/^Cancelled on/)).toBeVisible();
      expect((await api.get<{ item: { stockQty: number } }>(`/items/${item.id}`)).item.stockQty).toBe(0);
    });

    test("banks: add two, choose which prints, remove one; design no. can be blank", { tag: ["@daily", "@banks", "@items"] }, async ({ page }) => {
      const t = tag(`BNK${i}`);
      const api = await ownFirm(page, `${t} FIRM`);
      await page.goto("/settings");
      const list = page.getByRole("list", { name: "Banks" });
      const add = async (name: string, account: string) => {
        await page.getByRole("button", { name: "Add bank" }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("Bank name").fill(name);
        await dialog.getByLabel(/Account no/).fill(account);
        await dialog.getByRole("button", { name: "Save bank" }).click();
        await expect(dialog).toBeHidden();
        await expect(list).toContainText(name);
      };
      await add("HDFC BANK", "123456789012");
      await add("SBI", "998877665544");
      const row = (name: string) => list.getByRole("listitem").filter({ hasText: name });
      await expect(row("HDFC BANK")).toContainText("Prints on bills");
      await page.getByRole("button", { name: "Print SBI on bills" }).click();
      await expect(row("SBI").getByText("Prints on bills", { exact: true })).toBeVisible();
      await expect(page.getByText("A/c No. : 998877665544")).toBeVisible(); // the "On the bill" preview
      await page.getByRole("button", { name: "Remove HDFC BANK" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
      await expect(row("HDFC BANK")).toHaveCount(0);

      for (const name of ["SHIRT", "PANT"]) {
        await page.goto("/items/new");
        await page.getByLabel("Item name").fill(`${t} ${name}`);
        await page.getByLabel("HSN code").fill("62114290");
        await page.getByRole("button", { name: "Save item" }).click();
        await expect(page.getByRole("cell", { name: `${t} ${name}`, exact: true })).toBeVisible();
      }
      const { items } = await api.get<{ items: { designNo: string | null }[] }>("/items");
      expect(items.map((x) => x.designNo)).toEqual([null, null]);
    });
  });
}
