import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const hand = {
  id: "saved-tournament-1",
  tournamentId: "saved-tournament",
  tableId: "table-1",
  handNumber: 1,
  level: 1,
  buttonSeat: 0,
  smallBlind: 25,
  bigBlind: 50,
  ante: 0,
  startedAt: "2026-12-30T12:00:00.000Z",
  players: [{ seat: 0, name: "You", isHero: true, startingStack: 5000, entryNumber: 1 }],
  actions: [],
  finalBoard: [],
  winners: [],
};

test("exports saved hands when the tournament server is unavailable", async ({ page }) => {
  await page.addInitScript((savedHand) => {
    localStorage.setItem("riverlab:tournament-history:v1", JSON.stringify([savedHand]));
  }, hand);
  await page.route("**/api/tournament**", (route) => route.abort());
  await page.goto("http://127.0.0.1:3000/?view=history");
  const exportButton = page.getByRole("button", { name: "Export saved hands (.txt)" });
  await expect(exportButton).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await exportButton.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("riverlab-saved-hands.txt");
  expect(await readFile(await download.path(), "utf8")).toContain("RiverLab Hand #1-table-1");
});
