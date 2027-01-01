import { expect, test } from "@playwright/test";
import { Api, makeContact, makeItem, tag } from "./api";
import { runs } from "./repeat";

for (const i of runs) {
  test.describe(`party names #${i + 1}`, () => {
    test("a click on the name opens the party: lists, bill, purchase and payment boxes", { tag: ["@customers", "@fixes"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`LN${i}`);
      const c = await makeContact(api, { name: `${t} CUST`, contactType: "customer", city: "Agra", stateCode: "09" });
      const shop = await makeContact(api, { name: `${t} SHOP`, contactType: "customer", city: "Agra", stateCode: "09" });
      const s = await makeContact(api, { name: `${t} MILLS`, contactType: "supplier", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 10);
      const sale = (await api.post<{ invoice: { id: string } }>("/sales", { date: "2026-12-01", billedToContactId: c.id, shippedToContactId: shop.id, lines: [{ itemId: item.id, qty: 1, rate: 100_000 }] })).invoice;
      const buy = (await api.post<{ invoice: { id: string } }>("/purchases", { date: "2026-12-01", supplierContactId: s.id, supplierInvoiceNo: "LN-1", lines: [{ kind: "item", itemId: item.id, qtyMilli: 1000, rate: 50_000 }] })).invoice;

      const opens = async (party: { id: string; name: string }) => {
        await page.waitForURL(`**/customers/${party.id}`);
        await expect(page.getByRole("heading", { level: 1, name: party.name })).toBeVisible();
      };
      const link = (name: string) => page.getByRole("link", { name, exact: true });

      await page.goto(`/bills?q=${encodeURIComponent(t)}`);
      await link(c.name).click();
      await opens(c);
      await page.keyboard.press("Escape"); // back to the list it came from
      await page.waitForURL(/\/bills\?q=/);
      // Elsewhere on the row still opens the bill.
      await page.locator("table tbody tr").first().locator("td").nth(1).click();
      await page.waitForURL(`**/bills/${sale.id}`);

      await link(c.name).first().click(); // under the title
      await opens(c);
      await page.goto(`/bills/${sale.id}`);
      await page.locator(".sheet").first().getByRole("link", { name: shop.name }).click(); // Shipped to, on the bill itself
      await opens(shop);

      // On paper the name is plain text: no link to this app in a PDF sent to the customer.
      await page.goto(`/bills/${sale.id}`);
      const sheet = page.locator(".sheet").first();
      await expect(sheet.getByRole("link", { name: c.name })).toBeVisible();
      await page.emulateMedia({ media: "print" });
      await expect(sheet.getByRole("link")).toHaveCount(0);
      await expect(sheet.getByText(c.name).filter({ visible: true })).toHaveCount(1);
      await page.emulateMedia({ media: "screen" });

      await page.goto(`/purchases?q=${encodeURIComponent(t)}`);
      await link(s.name).click();
      await opens(s);
      await page.goto(`/purchases/${buy.id}`);
      await link(s.name).first().click();
      await opens(s);
      await page.goto(`/purchases/${buy.id}`);
      await page.getByRole("button", { name: "Mark bill LN-1 as paid" }).click();
      await page.getByRole("dialog").getByRole("link", { name: s.name }).click();
      await opens(s);

      // Receive payment from anywhere (F6): the name opens the party and the box closes.
      await page.goto("/bills");
      await expect(page.getByRole("heading", { level: 1, name: "Bills" })).toBeVisible();
      await page.keyboard.press("F6");
      const who = page.getByRole("dialog").getByRole("combobox", { name: "Customer" });
      await who.pressSequentially(c.name, { delay: 5 });
      await page.getByRole("option").filter({ hasText: c.name }).click();
      await page.getByRole("dialog").getByRole("link", { name: c.name }).click();
      await opens(c);
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    test("on a phone: the name opens the party, the rest of the card opens the bill", { tag: ["@customers", "@fixes"] }, async ({ page }) => {
      const api = new Api();
      const t = tag(`LM${i}`);
      const c = await makeContact(api, { name: `${t} CUST`, contactType: "both", city: "Agra", stateCode: "09" });
      const item = await makeItem(api, `${t} KURTA`, 10);
      const sale = (await api.post<{ invoice: { id: string } }>("/sales", { date: "2026-12-01", billedToContactId: c.id, lines: [{ itemId: item.id, qty: 1, rate: 100_000 }] })).invoice;
      const buy = (await api.post<{ invoice: { id: string } }>("/purchases", { date: "2026-12-01", supplierContactId: c.id, supplierInvoiceNo: "LM-1", lines: [{ kind: "item", itemId: item.id, qtyMilli: 1000, rate: 50_000 }] })).invoice;
      await page.setViewportSize({ width: 390, height: 800 });
      for (const [list, id, price] of [["bills", sale.id, "₹1,050.00"], ["purchases", buy.id, "₹500.00"]] as const) {
        await page.goto(`/${list}?q=${encodeURIComponent(t)}`);
        const card = page.getByRole("listitem").filter({ hasText: c.name });
        await card.getByRole("link", { name: c.name }).click();
        await page.waitForURL(`**/customers/${c.id}`);
        await page.goBack();
        // Click where the amount is: the card's link lies over it.
        const box = (await card.getByText(price).boundingBox())!;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForURL(`**/${list}/${id}`);
      }
    });
  });
}
