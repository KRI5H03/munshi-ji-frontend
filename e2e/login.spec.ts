import { expect, test } from "@playwright/test";
import { request, type Login } from "./api";
import { EMAIL, password } from "./env";
import { runs } from "./repeat";

// Starts logged out: this is the one spec that goes through the login screen.
test.use({ storageState: { cookies: [], origins: [] } });

for (const i of runs) {
  test.describe(`login #${i + 1}`, () => {
    test("wrong password is refused, right one opens a firm", { tag: "@login" }, async ({ page }) => {
      const login = await request<Login>("POST", "/auth/login", { email: EMAIL, password: password() });
      const firm = login.businesses[i % login.businesses.length];

      await page.goto("/login");
      await page.getByLabel("Email").fill(EMAIL);
      await page.getByLabel("Password").fill(`wrong-${i}-${password()}`);
      await page.getByRole("button", { name: "Log in" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);

      await page.getByLabel("Password").fill(password());
      await page.getByRole("button", { name: "Log in" }).click();
      if (login.businesses.length > 1) {
        await expect(page.getByRole("heading", { name: "Which firm today?" })).toBeVisible();
        await page.getByText(firm.name, { exact: true }).click();
        await page.getByRole("button", { name: "Open firm" }).click();
      }
      await expect(page).toHaveURL(/\/bills$/);
      await expect(page.getByText(firm.name).first()).toBeVisible();
    });
  });
}
