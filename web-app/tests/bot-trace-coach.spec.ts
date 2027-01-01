import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { parseRiverLabHistory } from "../src/lib/tournament/history-parser";

const hand = parseRiverLabHistory(
  readFileSync("../examples/bot-trace-runs/heads-up-1-seed-101.txt", "utf8"),
).hands[1];
const sequences = hand.actions.filter((action) => action.botTrace).map((action) => action.sequence);

test("explains the selected saved bot decision and reports failures", async ({ page }) => {
  await page.addInitScript((savedHands: string) => {
    localStorage.setItem("riverlab:tournament-history:v1", savedHands);
  }, JSON.stringify([hand]));
  const requested: number[] = [];
  await page.route("**/api/bot-trace-coach", async (route) => {
    requested.push(route.request().postDataJSON().actionSequence);
    if (requested.length === 1) {
      await route.fulfill({ contentType: "text/plain", body: "Recorded trace explanation." });
    } else {
      await route.fulfill({ status: 429, json: { message: "Daily limit reached." } });
    }
  });
  await page.goto(`${process.env.BOT_COACH_TEST_URL ?? "http://127.0.0.1:3000"}/?view=history`);
  await page.locator("summary").filter({ hasText: `Hand ${hand.handNumber}` }).click();
  await page.getByRole("button", { name: "Explain this bot decision with AI" }).click();
  await expect(page.getByText("Recorded trace explanation.")).toBeVisible();
  expect(requested).toEqual([sequences[0]]);
  await page.getByRole("button", { name: "Next bot decision" }).click();
  await expect(page.getByText("Recorded trace explanation.")).not.toBeVisible();
  await page.getByRole("button", { name: "Explain this bot decision with AI" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Daily limit reached." })).toBeVisible();
  expect(requested).toEqual(sequences.slice(0, 2));
  await page.getByRole("button", { name: "Previous bot decision" }).click();
  await expect(page.getByText("Recorded trace explanation.")).toBeVisible();
});
