// The Summary pages: opening GST credit, years, months, one month's bills, GST to pay, Print and Excel.
import { expect, test } from "@playwright/test";
import { ownFirm, tag } from "./api";
import { runs } from "./repeat";

const GST = ["@summary", "@gst"];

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
  });
}
