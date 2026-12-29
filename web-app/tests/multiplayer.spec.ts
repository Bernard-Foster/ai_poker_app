import { expect, test } from "@playwright/test";

test.describe("Multiplayer entry", () => {
  test("opens the authenticated room gate", async ({ page }) => {
    await page.goto("http://localhost:3000");

    await page.getByRole("button", { name: "Multiplayer" }).click();
    await expect(page.locator("h1")).toHaveText("Multiplayer");
    await expect(
      page.getByRole("heading", { name: "Sign in to enter a room" }),
    ).toBeVisible();

    await page.locator(".multiplayer-signin").getByRole("button", {
      name: "Sign in",
    }).click();
    await expect(page.getByRole("dialog", { name: "Welcome back" })).toBeVisible();
  });

  test("prefills an invite without subscribing before membership", async ({
    page,
  }) => {
    await page.goto(
      "http://localhost:3000/?view=multiplayer&game=invite-room-id",
    );

    await expect(
      page.getByRole("heading", { name: "Sign in to enter a room" }),
    ).toBeVisible();
    await expect(page.getByText("You do not have access to this room.")).toHaveCount(0);
  });
});
