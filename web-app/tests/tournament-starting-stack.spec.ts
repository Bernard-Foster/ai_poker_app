import { expect, test } from "@playwright/test";

const tournamentUrl = "http://127.0.0.1:3000/api/tournament";
const startRequest = {
  action: "start",
  startingStackBb: 25,
  levelMinutes: 4,
  templateId: "loose-aggressive",
  presetId: "classic-24",
  seed: 42,
};

test("preset stack override applies to the whole field and preserves older requests", async ({ request }) => {
  const customized = await request.post(tournamentUrl, {
    data: { ...startRequest, startingStackBbOverride: 100 },
  });
  expect(customized.ok()).toBeTruthy();
  expect((await customized.json()).tournament.chipsInPlay).toBe(24 * 5_000);

  const legacy = await request.post(tournamentUrl, { data: startRequest });
  expect(legacy.ok()).toBeTruthy();
  expect((await legacy.json()).tournament.chipsInPlay).toBe(24 * 1_250);

  for (const invalid of [0, 1_001, 1.5]) {
    const response = await request.post(tournamentUrl, {
      data: { ...startRequest, startingStackBbOverride: invalid },
    });
    expect(response.status()).toBe(400);
  }
});

test("starting stack can be changed before starting a tournament", async ({ page }) => {
  await page.goto("http://127.0.0.1:3000/?view=tournament");
  const stack = page.getByLabel("Starting stack (BB)");
  await expect(stack).toHaveValue("100");
  await expect(page.getByText("5,000 chips per entry, including re-entries.")).toBeVisible();
  await page.getByRole("button", { name: /Heads-Up Drill/ }).click();
  await expect(stack).toHaveValue("100");
  await expect(page.getByText("10,000 chips per entry, including re-entries.")).toBeVisible();
  await page.getByRole("button", { name: /Classic 24-Player Lab/ }).click();

  await stack.fill("0");
  await expect(page.getByText("Enter a whole number from 1 to 1,000 BB.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start tournament" })).toBeDisabled();

  await stack.fill("40");
  await expect(page.getByText("2,000 chips per entry, including re-entries.")).toBeVisible();
  const responsePromise = page.waitForResponse((response) =>
    response.url() === tournamentUrl && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start tournament" }).click();
  const response = await responsePromise;
  expect(response.ok()).toBeTruthy();
  expect((await response.json()).tournament.chipsInPlay).toBe(24 * 2_000);
});
