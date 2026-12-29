import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { parseRiverLabHistory } from "@/lib/tournament/history-parser";

const baseUrl = "http://localhost:3001";

async function signUp(page: Page, name: string, email: string) {
  await page.goto(`${baseUrl}/?view=multiplayer`);
  await page.locator(".multiplayer-signin").getByRole("button", {
    name: "Sign in",
  }).click();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Name").fill(name);
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill("riverlab-test-password");
  await page.getByRole("dialog").locator("form").getByRole("button", {
    name: "Create account",
  }).click();
  await expect(page.getByRole("heading", { name: "Create a room" })).toBeVisible();
}

test("two authenticated clients complete a private-card hand", async ({
  browser,
}) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  await signUp(host, "Host", `host-${suffix}@example.test`);
  await host.getByLabel("Display name").fill("Host");
  await host.getByRole("button", { name: "Create room" }).click();

  const roomId = await host.locator(".multiplayer-room-header strong").innerText();
  expect(roomId).toBeTruthy();

  await signUp(guest, "Guest", `guest-${suffix}@example.test`);
  await guest.getByLabel("Display name").fill("Guest");
  await guest.getByLabel("Game ID").fill(roomId);
  await guest.getByRole("button", { name: "Join room" }).click();

  await expect(host.locator(".multiplayer-players article")).toHaveCount(2);
  await host.getByRole("button", { name: "Deal hand" }).click();

  await expect(host.locator(".multiplayer-hole-cards .playing-card")).toHaveCount(2);
  await expect(guest.locator(".multiplayer-hole-cards .playing-card")).toHaveCount(2);
  await expect(host.getByRole("button", { name: /^call 50$/i })).toBeVisible();
  await host.getByRole("button", { name: /^call 50$/i }).click();
  await expect(guest.getByRole("button", { name: /^check$/i })).toBeVisible();
  await guest.getByRole("button", { name: /^check$/i }).click();

  await expect(host.locator(".multiplayer-board .playing-card")).toHaveCount(3);
  const foldButton = host.getByRole("button", { name: /^fold$/i });
  await expect(foldButton).toBeEnabled();
  await foldButton.click();

  await expect(host.locator(".status-pill--complete")).toBeVisible();
  await expect(guest.locator(".status-pill--complete")).toBeVisible();
  await expect(host.getByText("Hand complete.", { exact: false })).toBeVisible();
  await expect(guest.getByText("Hand complete.", { exact: false })).toBeVisible();

  const downloadPromise = host.waitForEvent("download");
  await host.getByRole("button", { name: "Export .txt" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(
    /^riverlab-multiplayer-1-.+\.txt$/,
  );
  const downloadPath = await download.path();
  expect(downloadPath).not.toBeNull();
  const text = await readFile(downloadPath!, "utf8");
  const parsed = parseRiverLabHistory(text);
  expect(parsed.errors).toEqual([]);
  expect(parsed.hands).toHaveLength(1);
  expect(parsed.hands[0].finalBoard).toHaveLength(3);
  expect(parsed.hands[0].winners).toHaveLength(1);
  expect(parsed.hands[0].winners[0].amountWon).toBe(200);

  await hostContext.close();
  await guestContext.close();
});
