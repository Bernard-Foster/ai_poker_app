import { expect, test } from "@playwright/test";
import type { TournamentSnapshot } from "../src/lib/tournament/engine";

const activeHand: TournamentSnapshot = {
  id: "loading-test",
  status: "running",
  fieldSize: 2,
  remainingPlayers: 2,
  chipsInPlay: 10_000,
  tableId: "final-table",
  secondaryTablePlayers: 0,
  heroSeat: 0,
  buttonSeat: 0,
  handNumber: 1,
  level: 1,
  levelSecondsRemaining: 120,
  smallBlind: 25,
  bigBlind: 50,
  ante: 0,
  board: [],
  pot: 75,
  players: [
    { seat: 0, name: "You", isHero: true, stack: 4975, contribution: 25, active: true, folded: false, eliminated: false, cards: [] },
    { seat: 1, name: "Bot 1", isHero: false, stack: 4950, contribution: 50, active: true, folded: false, eliminated: false, cards: null },
  ],
  currentPlayerSeat: 0,
  awaitingHero: true,
  legalActions: [{ type: "fold" }],
  lastAction: null,
  handComplete: false,
  handResult: null,
};

test("shows the appropriate loading status while a move or deal is pending", async ({ page }) => {
  let releaseMove!: () => void;
  let releaseDeal!: () => void;
  const movePending = new Promise<void>((resolve) => { releaseMove = resolve; });
  const dealPending = new Promise<void>((resolve) => { releaseDeal = resolve; });
  const completedHand = { ...activeHand, awaitingHero: false, currentPlayerSeat: null, handComplete: true, legalActions: [] };
  await page.route("**/api/tournament**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ json: { tournament: activeHand } });
      return;
    }
    const action = route.request().postDataJSON().action;
    if (action === "act") await movePending;
    if (action === "next-hand") await dealPending;
    await route.fulfill({ json: { tournament: action === "act" ? completedHand : activeHand } });
  });
  await page.goto("http://127.0.0.1:3000/?view=tournament");
  await page.getByRole("button", { name: "Start tournament" }).click();
  await page.getByRole("button", { name: "fold", exact: true }).click();

  const status = page.getByRole("status");
  await expect(status).toHaveText("Processing move · bots thinking");
  await expect(page.locator(".live-table-status strong")).toHaveText("Processing move");
  await expect(status.locator(".tournament-loading-dots i")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "fold", exact: true })).toBeDisabled();
  await expect(status.locator("i").first()).toHaveCSS("animation-name", "tournament-dot-pulse");
  await page.setViewportSize({ width: 375, height: 812 });
  const statusBox = await status.boundingBox();
  const actionBox = await page.getByRole("button", { name: "fold", exact: true }).boundingBox();
  expect(statusBox).not.toBeNull();
  expect(actionBox).not.toBeNull();
  expect(statusBox!.y + statusBox!.height).toBeLessThanOrEqual(actionBox!.y);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(status.locator("i").first()).toHaveCSS("animation-name", "none");

  releaseMove();
  await expect(status).toHaveCount(0);
  await page.getByRole("button", { name: "Deal next hand" }).click();
  await expect(status).toHaveText("Dealing the next hand");
  await expect(page.locator(".live-table-status strong")).toHaveText("Dealing");
  await expect(page.getByRole("button", { name: "Deal next hand" })).toBeDisabled();
  releaseDeal();
  await expect(status).toHaveCount(0);
  await expect(page.getByRole("button", { name: "fold", exact: true })).toBeEnabled();
  await expect(page.locator(".live-table-status strong")).toHaveText("Your action");
});

test("clears the loading status when a move fails", async ({ page }) => {
  let releaseMove!: () => void;
  const movePending = new Promise<void>((resolve) => { releaseMove = resolve; });
  await page.route("**/api/tournament**", async (route) => {
    if (route.request().method() === "POST" && route.request().postDataJSON().action === "act") {
      await movePending;
      await route.fulfill({ status: 503, json: { message: "Move unavailable" } });
    } else {
      await route.fulfill({ json: { tournament: activeHand } });
    }
  });
  await page.goto("http://127.0.0.1:3000/?view=tournament");
  await page.getByRole("button", { name: "Start tournament" }).click();
  await page.getByRole("button", { name: "fold", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Processing move · bots thinking");
  releaseMove();
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByText("Move unavailable")).toBeVisible();
  await expect(page.getByRole("button", { name: "fold", exact: true })).toBeEnabled();
});
