// Change password, each run with its own new user. Needs the local API with ALLOW_REGISTER=true.
import { expect, test, type Page } from "@playwright/test";
import { fakeGstin, request, tag } from "./api";
import { runs } from "./repeat";

// Starts logged out, not as the shared test user: this test throws old logins away.
test.use({ storageState: { cookies: [], origins: [] } });

async function logIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

for (const i of runs) {
  test(`change password #${i + 1}: errors, this device stays in, the other is logged out`, { tag: ["@password", "@login"] }, async ({ page, browser }) => {
    const email = `${tag(`PW${i}`).replace(/\W+/g, "-").toLowerCase()}@example.com`;
    const [old, fresh] = ["first-password", "second-password"];
    await request("POST", "/auth/register", { name: "Staff", email, password: old, businessName: `PW FIRM ${i}`, gstin: fakeGstin("09"), address: "Agra" });
    await logIn(page, email, old);
    await expect(page).toHaveURL(/\/bills$/);
    const phone = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
    await logIn(phone, email, old);
    await expect(phone).toHaveURL(/\/bills$/);

    await page.getByRole("link", { name: "Change password" }).click();
    await page.waitForURL("**/password");
    const box = (name: string) => page.getByLabel(name, { exact: true });
    const save = page.getByRole("button", { name: "Change password" });
    const fill = async (now: string, next: string, again: string) => {
      // After an error the form puts the cursor in the wrong box a moment later. A person types after that;
      // the test can be faster, and its text then lands in the other box. So check the boxes first.
      await expect(async () => {
        await box("Current password").fill(now);
        await box("New password").fill(next);
        await box("New password again").fill(again);
        await expect(box("Current password")).toHaveValue(now, { timeout: 100 });
        await expect(box("New password")).toHaveValue(next, { timeout: 100 });
        await expect(box("New password again")).toHaveValue(again, { timeout: 100 });
      }).toPass();
      await save.click();
    };
    await fill(old, "short", "short");
    await expect(page.getByText("At least 8 characters", { exact: true })).toBeVisible();
    await fill(old, fresh, `${fresh}x`);
    await expect(page.getByText("The two new passwords are not the same")).toBeVisible();
    await fill("not-my-password", fresh, fresh);
    await expect(page.getByText("The current password is wrong. 4 tries left.")).toBeVisible();
    await expect(page).toHaveURL(/\/password$/); // still logged in

    await fill(old, fresh, fresh);
    await expect(page.getByRole("status").filter({ hasText: "Your other devices are logged out" })).toBeVisible();
    await expect(box("Current password")).toHaveValue("");
    await page.goto("/customers");
    await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/customers$/);

    await phone.goto("/customers");
    await expect(phone).toHaveURL(/\/login$/);
    await logIn(phone, email, old);
    await expect(phone.getByRole("alert").filter({ hasText: "Email or password is wrong." })).toBeVisible();
    await logIn(phone, email, fresh);
    await expect(phone).toHaveURL(/\/bills$/);
    await phone.context().close();
  });
}
