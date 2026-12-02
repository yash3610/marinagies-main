const crypto = require("node:crypto");
const EdgeDevice = require("../models/EdgeDevice");
const Alert = require("../models/Alert");
const { emitVesselEvent } = require("./realtime.service");
const { writeAuditLog } = require("./audit.service");
const { publishIndicator } = require("./threatIntelligence.service");
const { syncEdgeDeviceAsset } = require("./fleetChoke.service");
const { inferActiveModel } = require("./mlRuntime.service");
const { recordObservation } = require("./mlObservation.service");
const { runtimeFeatures } = require("./mlTraining.service");
const { observeOperation } = require("./observability.service");

const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const riskLevelFor = (score) => score >= 80 ? "CRITICAL" : score >= 50 ? "HIGH" : score >= 20 ? "MEDIUM" : "LOW";

const applyMlDeviceRisk = (analysis, mlInference) => {
    if (!mlInference) return analysis;
    analysis.mlInference = mlInference;
    const corroboratedRisk = analysis.anomalyCodes.length ? Math.round(mlInference.probability * 100) : 0;
    analysis.riskScore = Math.max(analysis.riskScore, analysis.riskScore >= 50 ? corroboratedRisk : Math.min(corroboratedRisk, 49));
    analysis.healthScore = 100 - analysis.riskScore;
    analysis.riskLevel = riskLevelFor(analysis.riskScore);
    analysis.effectiveStatus = analysis.riskScore >= 50 ? "OFFLINE" : analysis.riskScore >= 20 ? "WARNING" : "ONLINE";
    analysis.reasons.push(`${mlInference.modelKey} v${mlInference.version} estimated ${(mlInference.probability * 100).toFixed(1)}% compromise probability.`);
    return analysis;
};

const evaluateDeviceHealth = ({
    deviceStatus = "ONLINE",
    signalStrength = null,
    temperature = null,
    reportedFirmware = "unknown",
    approvedFirmware = "unknown",
    identityMismatch = false,
    heartbeatAgeSeconds = 0,
}) => {
    let riskScore = 0;
    const reasons = [];
    const anomalyCodes = [];
    const add = (points, code, reason) => {
        riskScore += points;
        anomalyCodes.push(code);
        reasons.push(reason);
    };
    if (identityMismatch) add(90, "DEVICE_ID_VESSEL_MISMATCH", "The device identifier was used by a different vessel.");
    if (deviceStatus === "OFFLINE" || heartbeatAgeSeconds > 120) add(55, "HEARTBEAT_MISSING", "No valid device heartbeat was received within 120 seconds.");
    else if (deviceStatus === "WARNING") add(25, "DEVICE_REPORTED_WARNING", "The edge node reported a warning state.");
    if (signalStrength != null && Number(signalStrength) < 20) add(20, "SIGNAL_CRITICAL", "Device link quality is below 20%.");
    else if (signalStrength != null && Number(signalStrength) < 45) add(10, "SIGNAL_WEAK", "Device link quality is below 45%.");
    if (Number.isFinite(Number(temperature)) && Number(temperature) > 70) add(35, "TEMPERATURE_CRITICAL", "Sensor temperature is above 70 C.");
    else if (Number.isFinite(Number(temperature)) && Number(temperature) > 55) add(15, "TEMPERATURE_HIGH", "Sensor temperature is above 55 C.");
    if (approvedFirmware !== "unknown" && reportedFirmware !== "unknown" && approvedFirmware !== reportedFirmware) {
        add(30, "FIRMWARE_MISMATCH", "Reported firmware does not match the approved version.");
    }
    riskScore = clamp(riskScore);
    return {
        riskScore,
        healthScore: 100 - riskScore,
        riskLevel: riskLevelFor(riskScore),
        reasons: reasons.length ? reasons : ["Heartbeat, firmware, signal and temperature checks passed."],
        anomalyCodes,
        effectiveStatus: riskScore >= 50 ? "OFFLINE" : riskScore >= 20 ? "WARNING" : "ONLINE",
    };
};

const createDeviceAlert = async ({ device, analysis, io }) => {
    const now = new Date();
    if (device.lastAlertAt && now - new Date(device.lastAlertAt) < 2 * 60 * 1000) return null;
    const severity = analysis.riskScore >= 80 ? "CRITICAL" : analysis.riskScore >= 50 ? "HIGH" : "MEDIUM";
    const alert = await Alert.create({
        alertId: `EA-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
        vessel: device.vessel,
        type: "DEVICE_FAILURE",
        severity,
        title: `EdgeArmor: ${device.name} requires attention`,
        message: analysis.reasons.join(" "),
        source: "EDGE_AGENT",
        confidence: Math.max(60, analysis.riskScore),
        confidenceLevel: analysis.riskScore >= 70 ? "HIGH" : "MEDIUM",
        module: "EDGEARMOR",
        explanation: {
            whatHappened: `EdgeArmor detected ${analysis.anomalyCodes.length} device health anomaly signal(s).`,
            whyItMatters: "An unhealthy or tampered edge node can corrupt vessel telemetry and security decisions.",
            whatCausedIt: analysis.reasons.join(" "),
            recommendedAction: "Verify the physical node and firmware. Quarantine it if the anomaly cannot be explained.",
        },
        evidence: { device: device._id, deviceId: device.deviceId, anomalyCodes: analysis.anomalyCodes, riskScore: analysis.riskScore, mlInference: analysis.mlInference || null },
    });
    device.lastAlertAt = now;
    await device.save();
    emitVesselEvent(io, "alert:new", alert, device.vessel);
    writeAuditLog({
        actorRole: "EDGEARMOR_ENGINE",
        vessel: device.vessel,
        action: "EDGE_DEVICE_ANOMALY_DETECTED",
        resource: "EDGE_DEVICE",
        resourceId: String(device._id),
        description: analysis.reasons.join(" "),
        metadata: { riskScore: analysis.riskScore, anomalyCodes: analysis.anomalyCodes, alertId: alert.alertId },
    }).catch((error) => console.error("EdgeArmor audit error:", error.message));
    if (analysis.riskScore >= 50) publishIndicator({ type: "DEVICE_COMPROMISE", value: `${device.deviceId}:${analysis.anomalyCodes.join(",")}`, sourceModule: "EDGEARMOR", sourceRef: { model: "EdgeDevice", id: String(device._id) }, discoveryVessel: device.vessel, severity, confidence: analysis.riskScore, reason: analysis.reasons.join(" "), extractedVector: { type: device.type, anomalyCodes: analysis.anomalyCodes, firmwareMismatch: device.reportedFirmware !== device.approvedFirmware } }, io).catch((error) => console.error("EdgeArmor intelligence publish error:", error.message));
    return alert;
};

const processEdgeArmorTelemetry = async ({ telemetry, vessel, io }) => {
    const operationStartedAt = performance.now();
    const rawDeviceId = telemetry.sensorNode?.deviceId;
    if (!rawDeviceId) return null;
    const deviceId = String(rawDeviceId).trim().toUpperCase();
    const existing = await EdgeDevice.findOne({ deviceId });
    const identityMismatch = Boolean(existing && String(existing.vessel) !== String(vessel._id));
    const activeFault = existing?.mockFault?.expiresAt > new Date() ? existing.mockFault.type : null;
    const actualFirmware = telemetry.sensorNode?.firmwareVersion || existing?.reportedFirmware || "unknown";
    const reportedFirmware = activeFault === "FIRMWARE_TAMPER" ? "unapproved-demo-build" : actualFirmware;
    const approvedFirmware = existing?.approvedFirmware || reportedFirmware;
    const healthInput = {
        deviceStatus: activeFault === "HEARTBEAT_LOSS" ? "OFFLINE" : activeFault ? "WARNING" : telemetry.deviceStatus,
        signalStrength: activeFault === "LOW_SIGNAL" || activeFault === "HEARTBEAT_LOSS" ? (activeFault === "LOW_SIGNAL" ? 8 : 0) : telemetry.sensorNode?.linkQuality ?? null,
        temperature: activeFault === "HIGH_TEMPERATURE" ? 82 : telemetry.motion?.temperature,
        reportedFirmware,
        approvedFirmware,
        identityMismatch,
        heartbeatAgeSeconds: activeFault === "HEARTBEAT_LOSS" ? 180 : 0,
        connectionDeviation: existing?.heartbeatCount > 0 && telemetry.sensorNode?.linkQuality != null && existing.health?.signalStrength != null
            ? Math.min(1, Math.abs(telemetry.sensorNode.linkQuality - existing.health.signalStrength) / 50) : 0,
    };
    const analysis = evaluateDeviceHealth(healthInput);
    const modelFeatures = runtimeFeatures.EDGEARMOR(healthInput);
    const mlInference = await inferActiveModel("EDGEARMOR", modelFeatures, existing?.vessel || vessel._id);
    applyMlDeviceRisk(analysis, mlInference);
    const targetVessel = existing?.vessel || vessel._id;
    const device = await EdgeDevice.findOneAndUpdate(
        { deviceId },
        {
            $set: {
                vessel: targetVessel,
                name: existing?.name || `Marine Edge Node ${deviceId}`,
                source: telemetry.source === "SIMULATOR" ? "SIMULATED" : "PHYSICAL",
                status: analysis.effectiveStatus,
                reportedFirmware,
                approvedFirmware,
                lastTelemetry: telemetry._id,
                lastHeartbeatAt: telemetry.timestamp,
                "health.score": analysis.healthScore,
                "health.riskScore": analysis.riskScore,
                "health.riskLevel": analysis.riskLevel,
                "health.reasons": analysis.reasons,
                "health.anomalyCodes": analysis.anomalyCodes,
                "health.signalStrength": healthInput.signalStrength,
                "health.temperature": activeFault === "HIGH_TEMPERATURE" ? 82 : telemetry.motion?.temperature ?? null,
                "health.evaluatedAt": new Date(),
                "health.mlInference": analysis.mlInference || null,
                ...(activeFault ? {} : { "mockFault.type": null, "mockFault.injectedAt": null, "mockFault.expiresAt": null }),
            },
            $inc: { heartbeatCount: 1 },
            $setOnInsert: { type: "ESP32_MPU6050", criticality: "OPERATIONAL", containmentState: "ACTIVE" },
        },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await recordObservation({ module: "EDGEARMOR", vessel: targetVessel, sourceModel: "Telemetry", sourceId: telemetry._id, source: telemetry.source || "API", simulated: telemetry.source === "SIMULATOR", features: modelFeatures, evidence: { anomalyCodes: analysis.anomalyCodes, linkQuality: healthInput.signalStrength, temperature: healthInput.temperature, reportedFirmware: healthInput.reportedFirmware, approvedFirmware: healthInput.approvedFirmware } }).catch((error) => console.error("EdgeArmor ML observation error:", error.message));
    const populated = await EdgeDevice.findById(device._id).populate("vessel", "name vesselId status").lean();
    emitVesselEvent(io, "edge-device:update", populated, targetVessel);
    await syncEdgeDeviceAsset(device, io);
    const alert = analysis.riskScore >= 20 ? await createDeviceAlert({ device, analysis, io }) : null;
    observeOperation("edgearmor_detection", performance.now() - operationStartedAt, { confidence: analysis.riskScore / 100 });
    return { device, analysis, alert };
};

const applyMockFault = async ({ device, fault, io }) => {
    const inputs = {
        HIGH_TEMPERATURE: { deviceStatus: "WARNING", signalStrength: 80, temperature: 82, reportedFirmware: device.reportedFirmware, approvedFirmware: device.approvedFirmware },
        LOW_SIGNAL: { deviceStatus: "WARNING", signalStrength: 8, temperature: device.health.temperature, reportedFirmware: device.reportedFirmware, approvedFirmware: device.approvedFirmware },
        FIRMWARE_TAMPER: { deviceStatus: "WARNING", signalStrength: 80, temperature: device.health.temperature, reportedFirmware: "unapproved-demo-build", approvedFirmware: device.approvedFirmware },
        HEARTBEAT_LOSS: { deviceStatus: "OFFLINE", signalStrength: 0, temperature: device.health.temperature, reportedFirmware: device.reportedFirmware, approvedFirmware: device.approvedFirmware, heartbeatAgeSeconds: 180 },
    };
    if (!inputs[fault]) throw Object.assign(new Error("Unsupported mock fault"), { status: 400 });
    const analysis = evaluateDeviceHealth(inputs[fault]);
    device.status = analysis.effectiveStatus;
    if (fault === "FIRMWARE_TAMPER") device.reportedFirmware = inputs[fault].reportedFirmware;
    device.mockFault = { type: fault, injectedAt: new Date(), expiresAt: new Date(Date.now() + 2 * 60 * 1000) };
    device.health = {
        ...device.health.toObject(), score: analysis.healthScore, riskScore: analysis.riskScore,
        riskLevel: analysis.riskLevel, reasons: analysis.reasons, anomalyCodes: analysis.anomalyCodes,
        signalStrength: inputs[fault].signalStrength, temperature: inputs[fault].temperature, evaluatedAt: new Date(),
    };
    await device.save();
    await syncEdgeDeviceAsset(device, io);
    const alert = await createDeviceAlert({ device, analysis, io });
    return { device, analysis, alert };
};

const checkStaleDevices = async (io, now = new Date()) => {
    const cutoff = new Date(now.getTime() - 120 * 1000);
    const devices = await EdgeDevice.find({ containmentState: "ACTIVE", lastHeartbeatAt: { $lt: cutoff }, status: { $ne: "OFFLINE" } });
    for (const device of devices) {
        const analysis = evaluateDeviceHealth({ deviceStatus: "OFFLINE", heartbeatAgeSeconds: 121 });
        device.status = "OFFLINE";
        device.health.score = analysis.healthScore;
        device.health.riskScore = analysis.riskScore;
        device.health.riskLevel = analysis.riskLevel;
        device.health.reasons = analysis.reasons;
        device.health.anomalyCodes = analysis.anomalyCodes;
        device.health.evaluatedAt = now;
        await device.save();
        await syncEdgeDeviceAsset(device, io);
        await createDeviceAlert({ device, analysis, io });
        emitVesselEvent(io, "edge-device:update", device, device.vessel);
    }
    return devices.length;
};

const startEdgeArmorMonitor = (io) => {
    const timer = setInterval(() => checkStaleDevices(io).catch((error) => console.error("EdgeArmor monitor error:", error.message)), 30000);
    timer.unref?.();
    return timer;
};

module.exports = { evaluateDeviceHealth, applyMlDeviceRisk, processEdgeArmorTelemetry, applyMockFault, checkStaleDevices, startEdgeArmorMonitor };
