import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import type { TournamentSnapshot } from "../src/lib/tournament/engine";
import type { TournamentHandHistory } from "../src/lib/tournament/history";

test("exports completed hands after elimination without dealing out the tournament", async ({ page }) => {
  const tournament: TournamentSnapshot = {
    id: "bust-test",
    status: "running",
    fieldSize: 24,
    remainingPlayers: 12,
    chipsInPlay: 120_000,
    tableId: "table-1",
    secondaryTablePlayers: 11,
    heroSeat: -1,
    buttonSeat: 0,
    handNumber: 2,
    level: 1,
    levelSecondsRemaining: 120,
    smallBlind: 25,
    bigBlind: 50,
    ante: 0,
    board: [],
    pot: 0,
    players: [{
      seat: 0,
      name: "Bot 1",
      isHero: false,
      stack: 5_000,
      contribution: 0,
      active: true,
      folded: false,
      eliminated: false,
      cards: null,
    }],
    currentPlayerSeat: null,
    awaitingHero: false,
    legalActions: [],
    lastAction: "Bot 1 wins the pot",
    handComplete: true,
    handResult: null,
    handHistoryCount: 2,
  };
  const hands: TournamentHandHistory[] = [1, 2].map((handNumber) => ({
    id: `bust-test-${handNumber}`,
    tournamentId: "bust-test",
    tableId: "table-1",
    handNumber,
    level: 1,
    buttonSeat: 0,
    smallBlind: 25,
    bigBlind: 50,
    ante: 0,
    startedAt: "2026-12-30T12:00:00.000Z",
    players: [{
      seat: 0,
      name: "You",
      isHero: true,
      startingStack: 5_000,
      entryNumber: 1,
    }],
    actions: [],
    finalBoard: [],
    winners: [],
  }));
  let historyRequests = 0;
  let nextHandRequests = 0;
  await page.route("**/api/tournament**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      if (request.postDataJSON().action === "next-hand") nextHandRequests += 1;
      await route.fulfill({ json: { tournament } });
    } else if (new URL(request.url()).searchParams.has("history")) {
      historyRequests += 1;
      if (historyRequests === 2) {
        await route.fulfill({ status: 503, json: { error: "HISTORY_UNAVAILABLE" } });
      } else {
        await route.fulfill({ json: { history: historyRequests === 1 ? hands.slice(0, 1) : hands } });
      }
    } else {
      await route.fulfill({ json: { tournament } });
    }
  });

  await page.goto("http://127.0.0.1:3000/?view=tournament");
  await page.getByRole("button", { name: "Start tournament" }).click();
  await expect(page.getByText("You were eliminated · You can export your hands now.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Deal next hand" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export .txt" })).toBeVisible();

  const exportButton = page.getByRole("button", { name: "Export hands (.txt)" });
  await exportButton.click();
  await expect(page.getByRole("alert").filter({ hasText: "HISTORY_UNAVAILABLE" })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await exportButton.click();
  const download = await downloadPromise;
  const text = await readFile(await download.path(), "utf8");
  expect(text).toContain("RiverLab Hand #1-table-1");
  expect(text).toContain("RiverLab Hand #2-table-1");
  expect(nextHandRequests).toBe(0);
});
