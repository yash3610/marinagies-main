import { expect, test } from "@playwright/test";

const login = async (page) => {
  await page.goto("/login");
  await page.getByPlaceholder("Email Address*").fill("e2e-admin@marineaegis.test");
  await page.getByPlaceholder("Password*").fill("MarineE2E@2026");
  await page.locator("#login-terms").evaluate((checkbox) => {
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.locator("form.form-wrapper").evaluate((form) => form.requestSubmit());
  await expect(page).toHaveURL(/\/dashboard$/);
};

const payload = async (response, expected = 200) => {
  const body = await response.json();
  expect(response.status(), JSON.stringify(body)).toBe(expected);
  expect(body.success, JSON.stringify(body)).toBe(true);
  return body;
};

test("all security modules render and connect to their APIs", async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);
  const routes = [
    ["soc", "/alerts"], ["alerts", "/alerts"], ["incidents", "/incidents"],
    ["digital-twin", "/navigation-actions"], ["devices", "/devices"],
    ["network", "/network"], ["agentwatch", "/agentwatch"],
    ["fleet-risk", "/fleetchoke"], ["sarverify", "/sarverify"],
    ["rocshield", "/rocshield"], ["recovery", "/recoveryshield"],
  ];
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  for (const [route, endpoint] of routes) {
    await page.goto(`/dashboard/${route}`);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await payload(await page.request.get(`/api${endpoint}`));
  }
  expect(browserErrors).toEqual([]);
});

test("module simulations persist evidence and reach alerts and incidents", async ({ page }) => {
  test.setTimeout(180_000);
  await login(page);
  const vessels = await payload(await page.request.get("/api/vessels"));
  const vessel = vessels.vessels[0]._id;

  const registered = await payload(await page.request.post("/api/devices", { data: {
    vessel, deviceId: `E2E-EDGE-${Date.now()}`, name: "E2E simulated edge node",
    type: "ESP32_MPU6050", source: "SIMULATED", approvedFirmware: "1.0.0",
  } }), 201);
  const device = registered.device._id;
  const fault = await payload(await page.request.post(`/api/devices/${device}/simulate-fault`, { data: { fault: "HIGH_TEMPERATURE" } }));
  expect(fault.alert?.module).toBe("EDGEARMOR");
  await payload(await page.request.post(`/api/devices/${device}/quarantine`, { data: { reason: "E2E high temperature investigation" } }));
  await payload(await page.request.post(`/api/devices/${device}/release`, { data: {} }));

  const domain = `e2e-${Date.now()}.example.test`;
  await payload(await page.request.post("/api/network/domains/block", { data: { vessel, domain, reason: "E2E malicious-domain test" } }));
  const network = await payload(await page.request.post("/api/network/events/simulate", { data: { vessel, eventType: "DNS_QUERY", sourceSegment: "IT", domain } }), 201);
  expect(["BLOCKED", "SINKHOLED"]).toContain(network.event.verdict);
  expect(network.event.simulated).toBe(true);

  const attack = await payload(await page.request.post("/api/agentwatch/simulate", { data: { vessel } }), 201);
  expect(attack.sequence).toBeTruthy();
  const fleet = await payload(await page.request.post("/api/fleetchoke/bootstrap-demo", { data: {} }), 201);
  expect(fleet.success).toBe(true);
  const suppliers = await payload(await page.request.get("/api/fleetchoke"));
  expect(suppliers.suppliers.length).toBeGreaterThan(0);
  await payload(await page.request.post(`/api/fleetchoke/suppliers/${suppliers.suppliers[0]._id}/simulate`, { data: { compromiseSeverity: 90 } }), 201);

  await payload(await page.request.post("/api/sarverify/bootstrap-demo", { data: {} }), 201);
  const distress = await payload(await page.request.post("/api/sarverify/simulate", { data: { receivingVessel: vessel, scenario: "FAKE", claimedLocation: { latitude: 18.94, longitude: 72.84 } } }), 201);
  expect(distress.signal.simulated).toBe(true);
  const remote = await payload(await page.request.post("/api/rocshield/simulate", { data: { vessel, scenario: "FAKE" } }), 201);
  expect(remote.command.decision).toBe("BLOCK");

  const sample = {
    vessel, source: "SIMULATOR", speed: 12, heading: 285, latitude: 18.94, longitude: 72.835,
    gpsSignal: 95, deviceStatus: "ONLINE",
    sensorNode: { deviceId: `SIM-ESP32-${Date.now()}`, firmwareVersion: "simulator", linkQuality: 96 },
    motion: { accelerometer: { x: 0.05, y: 0.02, z: 1 }, gyroscope: { x: 0, y: 0, z: 0.4 }, temperature: 32, motionDetected: false },
    navigationReference: { aisLatitude: 18.94, aisLongitude: 72.835, gyroHeading: 285, simulatedSpeed: 12 },
  };
  for (const [index, latitude] of [18.94, 18.946].entries()) {
    await payload(await page.request.post("/api/telemetry/ingest", {
      headers: { "X-Telemetry-Key": "e2e-telemetry-key-with-at-least-32-characters" },
      data: { ...sample, latitude, eventId: `module-flow-${Date.now()}-${index}` },
    }), 201);
  }
  const navigation = await payload(await page.request.get("/api/navigation-actions"));
  expect(navigation.actions.length).toBeGreaterThan(0);
  const action = navigation.actions[0];
  const twin = await payload(await page.request.post(`/api/navigation-actions/${action._id}/simulate`, { data: {} }));
  expect(twin.action.digitalTwin.result).toBe("SAFE");
  const approved = await payload(await page.request.post(`/api/navigation-actions/${action._id}/approve`, { data: {} }));
  expect(approved.action.status).toBe("APPLIED");
  await payload(await page.request.post("/api/navigation-actions/safe-mode/exit", { data: { vessel } }));

  const snapshot = await payload(await page.request.post("/api/recoveryshield/snapshots", { data: { vessel, kind: "FULL" } }), 201);
  await payload(await page.request.post(`/api/recoveryshield/snapshots/${snapshot.snapshot._id}/verify`, { data: {} }));
  const ransomware = await payload(await page.request.post("/api/recoveryshield/simulate", { data: { vessel } }), 201);
  expect(ransomware.event.classification).toBe("RANSOMWARE_CONFIRMED");

  const recovery = await payload(await page.request.get("/api/recoveryshield"));
  const recoveryCase = recovery.cases[0];
  expect(recoveryCase.status).toBe("CONTAINED");
  const prematureRestore = await page.request.post(`/api/recoveryshield/cases/${recoveryCase._id}/restore`, { data: { snapshot: snapshot.snapshot._id } });
  expect(prematureRestore.status()).toBe(409);
  await payload(await page.request.post(`/api/recoveryshield/cases/${recoveryCase._id}/preview`, { data: { snapshot: snapshot.snapshot._id } }));
  const restored = await payload(await page.request.post(`/api/recoveryshield/cases/${recoveryCase._id}/restore`, { data: { snapshot: snapshot.snapshot._id } }));
  expect(restored.recoveryCase.status).toBe("RECOVERED");
  expect((await page.request.post(`/api/recoveryshield/cases/${recoveryCase._id}/preview`, { data: { snapshot: snapshot.snapshot._id } })).status()).toBe(409);
  await payload(await page.request.post(`/api/recoveryshield/cases/${recoveryCase._id}/shore-sync`, { data: {} }));

  const [alerts, incidents] = await Promise.all([
    payload(await page.request.get("/api/alerts")),
    payload(await page.request.get("/api/incidents")),
  ]);
  expect(alerts.alerts.length).toBeGreaterThan(0);
  expect(incidents.incidents.length).toBeGreaterThan(0);
  const alert = alerts.alerts.find((item) => item.module === "NETGUARD");
  expect(alert).toBeTruthy();
  await payload(await page.request.put(`/api/alerts/${alert._id}`, { data: { status: "ACKNOWLEDGED" } }));
  await payload(await page.request.post(`/api/alerts/${alert._id}/explanation-feedback`, { data: { helpful: true } }));
  const incident = incidents.incidents.find((item) => item.source === "AI_ENGINE" || item.source === "SYSTEM");
  expect(incident).toBeTruthy();
  await payload(await page.request.get(`/api/incidents/${incident._id}/replay`));
  const report = await page.request.get(`/api/incidents/${incident._id}/report.pdf`);
  expect(report.status()).toBe(200);
  expect(report.headers()["content-type"]).toContain("application/pdf");
});

test("NetGuard policy console runs through the operator simulation endpoint", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/network");
  await expect(page.getByRole("heading", { name: "NetGuard", exact: true })).toBeVisible();
  const button = page.getByRole("button", { name: "Run Request" });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByText(/Simulated network request (allowed|blocked|sinkholed)/i)).toBeVisible();
  const overview = await payload(await page.request.get("/api/network"));
  expect(overview.events.some((event) => event.simulated && event.sourceDevice === "MOCK-CREW-LAPTOP-01")).toBe(true);
});

test("EdgeArmor and FleetChoke registration forms persist new records", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard/devices");
  await expect(page.getByRole("heading", { name: "EdgeArmor", exact: true })).toBeVisible();
  const deviceId = `UI-EDGE-${Date.now()}`;
  await page.getByRole("textbox", { name: "Device ID" }).fill(deviceId);
  await page.getByRole("textbox", { name: "Device name" }).fill("UI test sensor");
  await page.getByRole("button", { name: "Add Device" }).click();
  await expect(page.getByText(deviceId)).toBeVisible();

  await page.goto("/dashboard/fleet-risk");
  await expect(page.getByRole("heading", { name: "FleetChoke", exact: true })).toBeVisible();
  const supplierName = `UI Supplier ${Date.now()}`;
  await page.getByRole("textbox", { name: "Supplier name" }).fill(supplierName);
  await page.getByRole("button", { name: "Add Supplier" }).click();
  await expect(page.getByText(supplierName).first()).toBeVisible();
  await page.getByRole("textbox", { name: "Asset name" }).fill("UI navigation controller");
  await page.getByRole("textbox", { name: "Asset model" }).fill("NAV-CTRL-1");
  await page.getByRole("textbox", { name: "Asset firmware" }).fill("1.0.0");
  await page.getByRole("button", { name: "Add Asset" }).click();
  await expect(page.getByText("Asset registered and supplier risk recalculated.")).toBeVisible();
  const fleet = await payload(await page.request.get("/api/fleetchoke"));
  expect(fleet.assets.some((item) => item.name === "UI navigation controller")).toBe(true);
});
