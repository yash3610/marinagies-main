import { expect, test } from "@playwright/test";
import process from "node:process";

test("public website loads and protected dashboard redirects to login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/MarineAegis/i);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Login", exact: true })).toBeVisible();
});

test("administrator can sign in and run the GPS spoofing demonstration", async ({ page }) => {
  await page.goto("/login");
  await page.getByPlaceholder("Email Address*").fill("e2e-admin@marineaegis.test");
  await page.getByPlaceholder("Password*").fill("MarineE2E@2026");
  await page.locator("#login-terms").evaluate((checkbox) => {
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.locator("form.form-wrapper").evaluate((form) => form.requestSubmit());

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Fleet Overview", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Attack Simulation", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Attack Simulation", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "MV E2E Guardian", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Start Voyage", exact: true }).click();
  await expect(page.getByText("Voyage simulation started", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Inject GPS Spoofing", exact: true }).click();
  await expect(page.getByText("GPS spoofing injected", { exact: false })).toBeVisible();
  await expect(page.getByText("GPS SPOOFING", { exact: true })).toBeVisible();
});

test("administrator can train, preview and activate a supervised model", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/login");
  await page.getByPlaceholder("Email Address*").fill("e2e-admin@marineaegis.test");
  await page.getByPlaceholder("Password*").fill("MarineE2E@2026");
  await page.locator("#login-terms").evaluate((checkbox) => {
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.locator("form.form-wrapper").evaluate((form) => form.requestSubmit());
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/dashboard/ml-lab");
  await expect(page.getByRole("heading", { name: "ML Training Lab", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Train + evaluate" }).click();
  await expect(page.getByText("model trained and passed held-out evaluation", { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("GHOSTTRACE_SUPERVISED_MODEL v1", { exact: true })).toBeVisible();

  await page.getByLabel("deadReckoning", { exact: true }).fill("0.9");
  await page.getByLabel("impossibleSpeed", { exact: true }).fill("0.9");
  await page.getByRole("button", { name: "Run preview" }).click();
  await expect(page.getByText(/ANOMALOUS|NORMAL/)).toBeVisible();

  await page.getByRole("button", { name: "Activate fleet-wide" }).click();
  await expect(page.getByText("MV E2E Guardian")).toBeVisible();
  await expect(page.getByText("APPLIED")).toBeVisible();
});

test("administrator can train and activate a Python GhostTrace model", async ({ page }) => {
  test.skip(!process.env.E2E_ML_SERVICE_KEY, "Requires a running local Python ML service");
  test.setTimeout(90_000);
  await page.goto("/login");
  await page.getByPlaceholder("Email Address*").fill("e2e-admin@marineaegis.test");
  await page.getByPlaceholder("Password*").fill("MarineE2E@2026");
  await page.locator("#login-terms").evaluate((checkbox) => {
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.locator("form.form-wrapper").evaluate((form) => form.requestSubmit());
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/dashboard/ml-lab");
  await expect(page.getByText("Python specialized: online")).toBeVisible();
  await page.getByRole("button", { name: "Training engine" }).click();
  await page.getByRole("option", { name: "Python specialized" }).click();
  await page.getByRole("button", { name: "Train + evaluate" }).click();
  await expect(page.getByText("PYTHON model trained and passed held-out evaluation")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("GHOSTTRACE_SPECIALIZED_MODEL v1", { exact: true })).toBeVisible();
  await page.getByLabel("deadReckoning", { exact: true }).fill("0.9");
  await page.getByRole("button", { name: "Run preview" }).click();
  await expect(page.getByText(/ANOMALOUS|NORMAL/)).toBeVisible();
  await page.getByRole("button", { name: "Activate fleet-wide" }).click();
  await expect(page.getByText("MV E2E Guardian")).toBeVisible();
  await expect(page.getByText("APPLIED")).toBeVisible();
});
