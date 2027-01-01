import { expect, test } from "@playwright/test";

test("requires an account and starts an authenticated tournament", async ({ page }) => {
  test.skip(process.env.AUTH_COMPUTE_TEST_URL !== "http://localhost:3157", "Requires the isolated Firebase emulators.");
  await page.goto("http://localhost:3157/?view=tournament");
  await page.getByRole("button", { name: "Sign in to play" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Create account" }).first().click();
  await dialog.getByLabel("Email").fill("ui-player@example.test");
  await dialog.getByLabel("Password").fill("example-password");
  await dialog.getByRole("button", { name: "Create account" }).last().click();
  await expect(dialog).not.toBeVisible();

  const start = page.waitForResponse((response) =>
    response.url().endsWith("/api/tournament") &&
    response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start tournament" }).click();
  expect((await start).status()).toBe(200);
  await expect(page.getByText("Tournament running")).toBeVisible();
});
