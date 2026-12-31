import { expect, test } from "@playwright/test";

test("dealer chip stays on the button player's profile as the button moves", async ({ page }) => {
  await page.goto("http://127.0.0.1:3000/?view=tournament");
  const startResponse = page.waitForResponse((response) =>
    response.url().endsWith("/api/tournament") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start tournament" }).click();
  const response = await startResponse;
  expect(response.ok()).toBeTruthy();
  const { tournament } = await response.json();

  const chip = page.getByLabel("Dealer button");
  const players = page.locator(".live-player");
  const originalIndex = tournament.players.findIndex(
    (player: { seat: number }) => player.seat === tournament.buttonSeat,
  );
  expect(originalIndex).toBeGreaterThanOrEqual(0);
  await expect(chip).toHaveCount(1);
  await expect(players.nth(originalIndex).getByLabel("Dealer button")).toBeVisible();
  await expect(chip).toHaveCSS("position", "static");
  const chipBox = await chip.boundingBox();
  const playerBox = await players.nth(originalIndex).boundingBox();
  expect(chipBox).not.toBeNull();
  expect(playerBox).not.toBeNull();
  expect(chipBox!.width).toBeGreaterThanOrEqual(24);
  expect(chipBox!.x).toBeGreaterThanOrEqual(playerBox!.x);
  expect(chipBox!.x + chipBox!.width).toBeLessThanOrEqual(playerBox!.x + playerBox!.width);
  expect(chipBox!.y).toBeGreaterThanOrEqual(playerBox!.y);
  expect(chipBox!.y + chipBox!.height).toBeLessThanOrEqual(playerBox!.y + playerBox!.height);

  const nextIndex = tournament.players.findIndex(
    (player: { seat: number; eliminated: boolean }) =>
      player.seat !== tournament.buttonSeat && !player.eliminated,
  );
  expect(nextIndex).toBeGreaterThanOrEqual(0);
  await page.route("**/api/tournament?*", (route) => route.fulfill({
    json: {
      tournament: { ...tournament, buttonSeat: tournament.players[nextIndex].seat },
    },
  }));
  await expect(players.nth(nextIndex).getByLabel("Dealer button")).toBeVisible({ timeout: 15_000 });
  await expect(chip).toHaveCount(1);
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(players.nth(nextIndex).getByLabel("Dealer button")).toBeVisible();
  const mobileChip = await chip.boundingBox();
  const mobilePlayer = await players.nth(nextIndex).boundingBox();
  expect(mobileChip).not.toBeNull();
  expect(mobilePlayer).not.toBeNull();
  expect(mobileChip!.x).toBeGreaterThanOrEqual(mobilePlayer!.x);
  expect(mobileChip!.x + mobileChip!.width).toBeLessThanOrEqual(mobilePlayer!.x + mobilePlayer!.width);
});
