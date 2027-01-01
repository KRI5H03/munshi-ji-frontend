// Clicks shared by the specs. They use what a person sees: labels, roles and text.
import { expect, type Page } from "@playwright/test";
import { paise, type Contact, type Item } from "./api";

/** Types in a search box and picks the option that contains `match`. */
export async function choose(page: Page, combobox: string | RegExp, search: string, match: string) {
  const box = page.getByRole("combobox", { name: combobox });
  await box.click();
  await box.fill("");
  // Type like a person, so the search box's own key handling runs.
  await box.pressSequentially(search, { delay: 5 });
  await expect(box).toHaveValue(search);
  await page.getByRole("option").filter({ hasText: match }).first().click();
}

export async function chooseSupplier(page: Page, supplier: Contact) {
  await choose(page, "Supplier", supplier.name, supplier.name);
  await expect(page.getByText(supplier.name, { exact: true })).toBeVisible();
  // The form moves the cursor to the bill no. right after; wait so the next typing is not lost.
  await expect(page.getByRole("textbox", { name: "Supplier bill no." })).toBeFocused();
}

export async function changeSupplier(page: Page, supplier: Contact) {
  await page.getByRole("button", { name: "Change", exact: true }).click();
  await chooseSupplier(page, supplier);
}

/** The live total on New bill / New purchase. */
export async function liveTotal(page: Page): Promise<number> {
  const out = page.locator("output");
  await expect(out).toBeVisible();
  return paise(await out.textContent());
}

/** Purchase: an item line through "Add item". `n` is the line number it becomes. */
export async function addItemLine(page: Page, n: number, item: Item, pieces: string, rate: string) {
  await choose(page, /Add (another )?item/, item.designNo, item.designNo);
  await page.getByRole("textbox", { name: `Pieces, line ${n}` }).fill(pieces);
  await page.getByRole("textbox", { name: `Rate in rupees, line ${n}` }).fill(rate);
}

export type RawLine = { description: string; hsn: string; qty: string; unit: string; rate: string; gst?: string };

/** Purchase: a raw-material line through "Add raw material". */
export async function addRawLine(page: Page, n: number, line: RawLine) {
  await page.getByRole("button", { name: "Add raw material" }).click();
  await page.getByRole("textbox", { name: `Description, line ${n}` }).fill(line.description);
  await page.getByRole("textbox", { name: `HSN code, line ${n}` }).fill(line.hsn);
  await page.getByRole("textbox", { name: `Qty, line ${n}` }).fill(line.qty);
  await page.getByRole("combobox", { name: `Unit, line ${n}` }).fill(line.unit);
  await page.getByRole("textbox", { name: `Rate in rupees, line ${n}` }).fill(line.rate);
  if (line.gst) await gst(page, n).selectOption({ label: line.gst });
}

export const gst = (page: Page, n: number) => page.getByRole("combobox", { name: `GST, line ${n}` });

/** The text of the option the GST dropdown shows. */
export async function gstShown(page: Page, n: number): Promise<string> {
  return gst(page, n).evaluate((s: HTMLSelectElement) => s.selectedOptions[0]?.text ?? "");
}

/** Saves the purchase and returns its id from the address it opens. */
export async function savePurchase(page: Page, billNo: string): Promise<string> {
  await page.getByRole("textbox", { name: "Supplier bill no." }).fill(billNo);
  await page.getByRole("button", { name: /Save purchase/ }).click();
  await page.waitForURL(/\/purchases\/[0-9a-f-]{36}$/);
  return page.url().split("/").at(-1)!;
}

/** Presses `how` (the Save bill button, or a key) and returns the saved bill. New bill stays open, blank again. */
export async function saveBill(page: Page, how: () => Promise<void> = () => page.getByRole("button", { name: /^Save bill/ }).click()) {
  const [reply] = await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/sales") && r.request().method() === "POST"), how()]);
  const { invoice } = (await reply.json()) as { invoice: { id: string; invoiceNo: string; grandTotal: number } };
  await expect(lastBill(page)).toContainText(invoice.invoiceNo);
  return invoice;
}

/** The line above a blank bill about the one just saved. */
export const lastBill = (page: Page) => page.getByRole("status", { name: "Last bill" });
