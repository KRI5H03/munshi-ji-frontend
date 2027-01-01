// The agreed check bill, typed on the screen: five lines of the same item, two discounts.
import { expect, test } from "@playwright/test";
import { makeContact, ownFirm, tag } from "./api";
import { choose, lastBill, liveTotal, saveBill } from "./pages";
import { runs } from "./repeat";

for (const i of runs) {
  test(`agreed bill #${i + 1}: taxable 1,02,514.18, total 1,07,640.00`, { tag: ["@daily", "@sales"] }, async ({ page }) => {
    const t = tag(`BIL${i}`);
    const api = await ownFirm(page, `${t} FIRM`);
    const c = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
    await api.post("/items", { description: `${t} KURTA`, hsnCode: "62114290", unit: "PCS", openingStock: 64 });
    await page.goto("/bills/new");
    await choose(page, "Customer", c.name, c.name);
    for (const [n, [qty, rate]] of [[16, 1760], [12, 1920], [12, 1970], [12, 1760], [12, 1970]].entries()) {
      await choose(page, /Add (another )?item/, `${t} KURTA`, `${t} KURTA`);
      await page.getByRole("textbox", { name: `Pieces, line ${n + 1}` }).fill(String(qty));
      await page.getByRole("textbox", { name: `Rate in rupees, line ${n + 1}` }).fill(String(rate));
    }
    await page.getByLabel("Discount 1 (%)").fill("10");
    await page.getByLabel("Discount 2 (%)").fill("4.762");
    await expect(page.locator("main")).toContainText("1,02,514.18");
    expect(await liveTotal(page)).toBe(10764000);
    const { id } = await saveBill(page);
    await lastBill(page).getByRole("link", { name: "Open bill" }).click();
    await page.waitForURL(`**/bills/${id}`);
    const { invoice } = await api.get<{ invoice: { taxable: number; grandTotal: number } }>(`/sales/${id}`);
    expect([invoice.taxable, invoice.grandTotal]).toEqual([10251418, 10764000]);
    await expect(page.locator(".sheet").first()).toContainText("1,07,640.00");
  });
}
