import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const baseUrl = "http://localhost:3157";
const historyFile = "../examples/bot-trace-runs/heads-up-1-seed-101.txt";

test.beforeEach(() => {
  test.skip(process.env.REVIEW_TEST_URL !== baseUrl, "Requires the isolated Firebase Auth emulator.");
});

test("guests can review and are prompted to sign in without a coach request", async ({ page }) => {
  let coachRequests = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/coach")) coachRequests++;
  });
  await page.goto(`${baseUrl}/?view=review`);
  await expect(page.getByLabel("Replay progress")).toBeVisible();
  await page.getByRole("button", { name: "Sign in to analyze" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(coachRequests).toBe(0);
});

test("imported hands retain honest analysis and a calculator sign-in prompt", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/?view=review`);
  await page.locator('input[type="file"]').setInputFiles(historyFile);
  await expect(page.getByText("Imported review", { exact: true })).toBeVisible();
  const analysis = page.getByLabel("Hand review analysis");
  await expect(analysis.getByText("Coach note")).toBeVisible();
  await expect(analysis.getByText("Analysis not yet available")).toBeVisible();
  await expect(analysis.getByText(/even after signing in/)).toBeVisible();
  await expect(analysis.getByText("Villain range")).toBeVisible();
  await expect(analysis.getByText("Not calculated")).toBeVisible();
  await expect(analysis.getByLabel("Opponent range matrix")).toHaveCount(0);
  await expect(analysis.getByText("Review streak")).toHaveCount(0);
  await expect(analysis.getByText("Decision score")).toHaveCount(0);
  await expect(page.getByText("Hero equity vs range:")).toHaveCount(0);

  const tableBox = await page.locator(".content-column").boundingBox();
  const analysisBox = await analysis.boundingBox();
  expect(tableBox && analysisBox && analysisBox.x >= tableBox.x + tableBox.width).toBeTruthy();

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileTableBox = await page.locator(".content-column").boundingBox();
  const mobileAnalysisBox = await analysis.boundingBox();
  expect(mobileTableBox && mobileAnalysisBox && mobileAnalysisBox.y >= mobileTableBox.y + mobileTableBox.height).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 900 });

  await analysis.getByRole("button", { name: "Open equity calculator" }).click();
  await expect(page.getByRole("heading", { name: "Equity Calculator" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in to calculate" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close account dialog" }).click();
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "Hand Review" }).click();
  await expect(page.getByText("Imported review", { exact: true })).toBeVisible();
});

test("registered users can request demo coaching but not imported-hand coaching", async ({ page }) => {
  let coachRequests = 0;
  await page.route("**/api/equity", (route) =>
    route.fulfill({ json: { equities: [0.5, 0.5], iterations: 100 } }),
  );
  await page.route("**/api/coach", (route) => {
    coachRequests++;
    expect(route.request().headers().authorization).toMatch(/^Bearer /);
    return route.fulfill({ contentType: "text/plain", body: "Test coach explanation." });
  });
  await page.goto(`${baseUrl}/?view=review`);
  await page.getByRole("button", { name: "Sign in to analyze" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Create account" }).first().click();
  await dialog.getByLabel("Email").fill(`review-${randomUUID()}@example.test`);
  await dialog.getByLabel("Password").fill("example-password");
  await dialog.getByRole("button", { name: "Create account" }).last().click();
  await expect(dialog).not.toBeVisible();
  await page.getByRole("button", { name: "Open full explanation" }).click();
  await expect(page.getByText("Test coach explanation.")).toBeVisible();
  expect(coachRequests).toBe(1);

  await page.locator('input[type="file"]').setInputFiles(historyFile);
  const analysis = page.getByLabel("Hand review analysis");
  await expect(analysis.getByText("Analysis not yet available")).toBeVisible();
  await expect(analysis.getByRole("button", { name: "Open full explanation" })).toHaveCount(0);
  expect(coachRequests).toBe(1);
  await analysis.getByRole("button", { name: "Open equity calculator" }).click();
  await page.getByRole("button", { name: "Run equity" }).click();
  await expect(page.getByText("50.00%").first()).toBeVisible();
});

test("anonymous users can open the account sign-in form", async ({ page, request }) => {
  const apiKey = "AIzaSyC_7FJWE7BN1APwSR7AgLzqV_oV0DqJCu8";
  const response = await request.post(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
    data: { returnSecureToken: true },
  });
  expect(response.ok()).toBeTruthy();
  const account = await response.json();
  await page.addInitScript(({ apiKey, account }) => {
    localStorage.setItem(`firebase:authUser:${apiKey}:[DEFAULT]`, JSON.stringify({
      uid: account.localId,
      emailVerified: false,
      isAnonymous: true,
      providerData: [],
      stsTokenManager: {
        refreshToken: account.refreshToken,
        accessToken: account.idToken,
        expirationTime: Date.now() + Number(account.expiresIn) * 1000,
      },
      apiKey,
      appName: "[DEFAULT]",
    }));
  }, { apiKey, account });
  await page.goto(`${baseUrl}/?view=review`);
  await expect(page.getByRole("button", { name: "Open account" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in to analyze" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Welcome back" })).toBeVisible();
});
