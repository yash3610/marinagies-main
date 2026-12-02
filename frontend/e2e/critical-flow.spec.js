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
  test.setTimeout(120_000);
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
  for (const module of ["EDGEARMOR", "AGENTWATCH", "ROCSHIELD"]) {
    const trainedResponse = await page.request.post("/api/intelligence/ml/train", { data: { engine: "PYTHON", module, sampleCount: 800, seed: 1701 } });
    expect(trainedResponse.ok()).toBeTruthy();
    const trained = await trainedResponse.json();
    expect(trained.run.status).toBe("PASSED");
    const activation = await page.request.post(`/api/intelligence/learning/${trained.model._id}/activate`);
    expect(activation.ok()).toBeTruthy();
  }
  const vesselResponse = await page.request.get("/api/vessels");
  expect(vesselResponse.ok()).toBeTruthy();
  const vessel = (await vesselResponse.json()).vessels.find((item) => item.vesselId === "E2E-001");
  const sample = {
    vessel: vessel._id,
    source: "SIMULATOR",
    speed: 12,
    heading: 285,
    latitude: 18.94,
    longitude: 72.835,
    gpsSignal: 95,
    deviceStatus: "ONLINE",
    sensorNode: { deviceId: "SIM-ESP32-E2E-001", firmwareVersion: "simulator", linkQuality: 96 },
    motion: { accelerometer: { x: 0.05, y: 0.02, z: 1 }, gyroscope: { x: 0, y: 0, z: 0.4 }, temperature: 32, motionDetected: true },
    navigationReference: { aisLatitude: 18.94, aisLongitude: 72.835, gyroHeading: 285, simulatedSpeed: 12 },
  };
  for (const [index, latitude] of [18.94, 18.946].entries()) {
    const response = await page.request.post("/api/telemetry/ingest", {
      headers: { "X-Telemetry-Key": "e2e-telemetry-key-with-at-least-32-characters" },
      data: { ...sample, eventId: `e2e-python-ml-${index}`, latitude },
    });
    expect(response.ok()).toBeTruthy();
  }
  const eventsResponse = await page.request.get("/api/ghosttrace");
  expect(eventsResponse.ok()).toBeTruthy();
  expect((await eventsResponse.json()).events[0].signalsEvaluated.mlInference.engine).toBe("PYTHON_SPECIALIZED");
  const devicesResponse = await page.request.get("/api/devices");
  expect(devicesResponse.ok()).toBeTruthy();
  expect((await devicesResponse.json()).devices[0].health.mlInference.engine).toBe("PYTHON_SPECIALIZED");
  const agentResponse = await page.request.post("/api/agentwatch/simulate", { data: { vessel: vessel._id } });
  expect(agentResponse.ok()).toBeTruthy();
  const agentOverview = await page.request.get("/api/agentwatch");
  expect((await agentOverview.json()).sequences[0].mlInference.engine).toBe("PYTHON_SPECIALIZED");
  const rocResponse = await page.request.post("/api/rocshield/simulate", { data: { vessel: vessel._id, scenario: "FAKE" } });
  expect(rocResponse.ok()).toBeTruthy();
  expect((await rocResponse.json()).command.contextSnapshot.mlInference.engine).toBe("PYTHON_SPECIALIZED");
  const observationsResponse = await page.request.get("/api/intelligence/ml/observations?module=GHOSTTRACE");
  expect(observationsResponse.ok()).toBeTruthy();
  const observations = (await observationsResponse.json()).observations;
  expect(observations.length).toBeGreaterThanOrEqual(2);
  const reviewResponse = await page.request.patch(`/api/intelligence/ml/observations/${observations[0]._id}/label`, { data: { label: "ANOMALOUS" } });
  expect(reviewResponse.ok()).toBeTruthy();
  expect((await reviewResponse.json()).observation.label).toBe("ANOMALOUS");
  for (const module of ["EDGEARMOR", "AGENTWATCH", "ROCSHIELD"]) {
    const response = await page.request.get(`/api/intelligence/ml/observations?module=${module}`);
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).observations.length).toBeGreaterThan(0);
  }
});
