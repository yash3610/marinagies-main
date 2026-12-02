const mongoose = require("mongoose");
const UnifiedThreatIndicator = require("../models/UnifiedThreatIndicator");
const FleetModel = require("../models/FleetModel");
const VesselModelDeployment = require("../models/VesselModelDeployment");
const ComplianceReport = require("../models/ComplianceReport");
const MLTrainingRun = require("../models/MLTrainingRun");
const MLObservation = require("../models/MLObservation");
const Vessel = require("../models/Vessel");
const { vesselScope, canAccessVessel, getAccessibleVesselIds } = require("../utils/dataScope");
const { publishIndicator, reconcileConfirmedEvidence, syncVesselIndicators } = require("../services/threatIntelligence.service");
const { buildCandidate, validateCandidate, activateModel, syncVesselModels, rollbackDeployment } = require("../services/fleetLearning.service");
const { TYPES, generateComplianceReport, compliancePdf } = require("../services/compliance.service");
const { CONFIG, trainModuleModel, predictProbability, registerPythonTrainingResult } = require("../services/mlTraining.service");
const { configured: pythonMlConfigured, trainPythonModel, predictPythonModel, pythonMlHealth } = require("../services/pythonMlClient.service");
const { writeAuditLog } = require("../services/audit.service");

const overview = async (req, res) => {
    try {
        const accessible = getAccessibleVesselIds(req);
        const indicatorFilter = accessible === null ? {} : { $or: [{ discoveryVessel: null }, { discoveryVessel: { $in: accessible } }, { fleetWide: true }] };
        const deploymentFilter = vesselScope(req);
        const reportFilter = accessible === null ? {} : { vessel: { $in: accessible } };
        const [indicators, models, deployments, reports, trainingRuns] = await Promise.all([
            UnifiedThreatIndicator.find(indicatorFilter).populate("discoveryVessel", "name vesselId").sort({ lastSeenAt: -1 }).limit(300).lean(),
            FleetModel.find().populate("createdBy activatedBy validation.validatedBy", "name email role").sort({ createdAt: -1 }).limit(100).lean(),
            VesselModelDeployment.find(deploymentFilter).populate("vessel", "name vesselId status").sort({ updatedAt: -1 }).limit(300).lean(),
            ComplianceReport.find(reportFilter).select("-content").populate("vessel", "name vesselId").populate("generatedBy", "name email role").sort({ createdAt: -1 }).limit(100).lean(),
            MLTrainingRun.find().populate("initiatedBy", "name email role").populate("fleetModel", "modelKey version status").sort({ createdAt: -1 }).limit(100).lean(),
        ]);
        res.json({ success: true, indicators, models, deployments, reports, trainingRuns, mlModules: Object.keys(CONFIG), mlEngines: { nodeBaseline: true, pythonSpecialized: pythonMlConfigured() }, reportTypes: TYPES, thresholds: { precision: 0.9, recall: 0.85 }, stats: { activeIndicators: indicators.filter((item) => item.status === "ACTIVE").length, pendingIndicatorSyncs: indicators.reduce((sum, item) => sum + item.distributions.filter((entry) => entry.status === "PENDING").length, 0), activeModels: models.filter((item) => item.status === "ACTIVE").length, pendingModelDeployments: deployments.filter((item) => item.status === "PENDING").length, lockedReports: reports.filter((item) => item.locked).length, trainingRuns: trainingRuns.length, passedTrainingRuns: trainingRuns.filter((item) => item.status === "PASSED").length } });
    } catch (error) { console.error("Intelligence overview error:", error); res.status(500).json({ success: false, message: "Failed to load intelligence center" }); }
};

const createIndicator = async (req, res) => {
    try {
        if (req.body.discoveryVessel && !canAccessVessel(req, req.body.discoveryVessel)) return res.status(403).json({ success: false, message: "You do not have access to this vessel" });
        const result = await publishIndicator({ ...req.body, extractedVector: {}, sourceModule: "OPERATOR", confirmedBy: req.user.userId }, req.app.get("io"));
        res.locals.auditVesselId = req.body.discoveryVessel || null; res.locals.auditResourceId = String(result.indicator._id);
        res.status(result.duplicate ? 200 : 201).json({ success: true, message: result.duplicate ? "Matching indicator occurrence updated" : "Indicator published fleet-wide", ...result });
    } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); }
};
const reconcile = async (req, res) => { try { const result = await reconcileConfirmedEvidence(req.app.get("io")); res.json({ success: true, message: `${result.created} new indicators extracted from confirmed module evidence`, ...result }); } catch (error) { res.status(400).json({ success: false, message: error.message }); } };
const syncVessel = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.vesselId) || !canAccessVessel(req, req.params.vesselId)) return res.status(403).json({ success: false, message: "You do not have access to this vessel" });
        const vessel = await Vessel.findById(req.params.vesselId).select("status isActive").lean();
        if (!vessel?.isActive) return res.status(404).json({ success: false, message: "Vessel not found" });
        if (vessel.status === "OFFLINE") return res.status(409).json({ success: false, message: "Vessel is offline; deployment remains queued until it reconnects" });
        const indicatorsApplied = await syncVesselIndicators(req.params.vesselId); const modelResult = await syncVesselModels(req.params.vesselId);
        res.locals.auditVesselId = req.params.vesselId; res.json({ success: true, message: "Vessel intelligence synchronized", indicatorsApplied, modelsApplied: modelResult.modifiedCount || 0 });
    } catch (error) { res.status(400).json({ success: false, message: error.message }); }
};
const createCandidate = async (req, res) => { try { const model = await buildCandidate({ ...req.body, actor: req.user.userId }); res.status(201).json({ success: true, message: "Fleet rule-pack candidate created from extracted vectors", model }); } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); } };
const validate = async (req, res) => { try { const existing = await FleetModel.findById(req.params.id); if (!existing) return res.status(404).json({ success: false, message: "Fleet model not found" }); const model = await validateCandidate({ model: existing, precision: req.body.precision, recall: req.body.recall, dataset: req.body.dataset, actor: req.user.userId }); res.json({ success: true, message: `Candidate ${model.status.toLowerCase()}`, model }); } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); } };
const activate = async (req, res) => { try { const existing = await FleetModel.findById(req.params.id); if (!existing) return res.status(404).json({ success: false, message: "Fleet model not found" }); if (existing.artifact?.engine === "PYTHON_SPECIALIZED") { const health = await pythonMlHealth(); if (!health.available) return res.status(503).json({ success: false, message: "Start the Python ML service before activating this model" }); await predictPythonModel({ module: existing.module, modelId: existing.artifact.pythonModelId, features: Object.fromEntries((existing.artifact.featureNames || []).map((name) => [name, 0])) }); } const model = await activateModel({ model: existing, actor: req.user.userId }); res.json({ success: true, message: "Validated fleet model activated and deployment status updated", model }); } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); } };
const rollback = async (req, res) => { try { const deployment = await VesselModelDeployment.findOne({ _id: req.params.id, ...vesselScope(req) }); if (!deployment) return res.status(404).json({ success: false, message: "Deployment not found" }); const result = await rollbackDeployment({ deployment, actor: req.user.userId }); res.locals.auditVesselId = String(result.vessel); res.json({ success: true, message: "Vessel model rolled back", deployment: result }); } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); } };
const listObservations = async (req, res) => {
    try {
        const module = String(req.query.module || "GHOSTTRACE").toUpperCase();
        if (!CONFIG[module]) return res.status(400).json({ success: false, message: "Unsupported ML module" });
        const filter = { module, ...vesselScope(req) };
        const accessible = getAccessibleVesselIds(req);
        const aggregateFilter = accessible === null ? { module } : { module, vessel: { $in: accessible.map((id) => new mongoose.Types.ObjectId(id)) } };
        const [observations, counts] = await Promise.all([
            MLObservation.find(filter).sort({ createdAt: -1 }).limit(100).populate("vessel", "name vesselId").populate("reviewedBy", "name").lean(),
            MLObservation.aggregate([{ $match: aggregateFilter }, { $group: { _id: "$label", count: { $sum: 1 } } }]),
        ]);
        res.json({ success: true, observations, counts: Object.fromEntries(counts.map((item) => [item._id || "UNREVIEWED", item.count])) });
    } catch (error) { res.status(500).json({ success: false, message: error.message }); }
};
const labelObservation = async (req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: "Invalid observation ID" });
        const label = String(req.body.label || "").toUpperCase();
        if (!["NORMAL", "ANOMALOUS"].includes(label)) return res.status(400).json({ success: false, message: "Label must be NORMAL or ANOMALOUS" });
        const observation = await MLObservation.findById(req.params.id);
        if (!observation) return res.status(404).json({ success: false, message: "Observation not found" });
        if (!canAccessVessel(req, observation.vessel)) return res.status(403).json({ success: false, message: "You do not have access to this vessel" });
        observation.label = label;
        observation.reviewedBy = req.user.userId;
        observation.reviewedAt = new Date();
        observation.reviewNote = String(req.body.note || "").slice(0, 500);
        await observation.save();
        await writeAuditLog({ user: req.user.userId, actorRole: req.user.role, vessel: observation.vessel, action: "ML_OBSERVATION_LABELLED", resource: "ML_OBSERVATION", resourceId: String(observation._id), description: `${observation.module} observation reviewed as ${label}`, metadata: { sourceModel: observation.sourceModel, sourceId: String(observation.sourceId), simulated: observation.simulated } });
        res.locals.auditVesselId = String(observation.vessel);
        res.json({ success: true, message: "Observation reviewed", observation });
    } catch (error) { res.status(400).json({ success: false, message: error.message }); }
};
const trainModel = async (req, res) => {
    try {
        const engine = String(req.body.engine || "NODE").toUpperCase();
        const module = String(req.body.module || "").toUpperCase();
        const datasetSource = String(req.body.datasetSource || "SIMULATED").toUpperCase();
        const sampleCount = Number(req.body.sampleCount ?? 800);
        const seed = Number(req.body.seed ?? 1701);
        if (!CONFIG[module]) return res.status(400).json({ success: false, message: "Unsupported ML module" });
        if (!["SIMULATED", "REVIEWED"].includes(datasetSource)) return res.status(400).json({ success: false, message: "Unsupported dataset source" });
        if (!Number.isInteger(sampleCount) || sampleCount < 100 || sampleCount > 5000) return res.status(400).json({ success: false, message: "Samples must be an integer from 100 to 5000" });
        if (!Number.isSafeInteger(seed)) return res.status(400).json({ success: false, message: "Seed must be an integer" });
        if (datasetSource === "REVIEWED" && engine !== "PYTHON") return res.status(400).json({ success: false, message: "Reviewed observations require the Python engine" });
        if (datasetSource === "REVIEWED" && !req.user.allVessels) return res.status(403).json({ success: false, message: "Fleet-wide reviewed training requires all-vessel access" });
        let samples;
        if (datasetSource === "REVIEWED") {
            const observations = await MLObservation.find({ module, label: { $in: ["NORMAL", "ANOMALOUS"] } }).sort({ createdAt: -1 }).limit(sampleCount).lean();
            const positive = observations.filter((item) => item.label === "ANOMALOUS").length;
            if (observations.length < 100 || positive < 20 || observations.length - positive < 20) {
                return res.status(409).json({ success: false, message: "Reviewed training needs at least 100 labelled observations, including 20 NORMAL and 20 ANOMALOUS" });
            }
            samples = observations.reverse().map((item) => ({ features: item.features, label: item.label === "ANOMALOUS" ? 1 : 0, simulated: item.simulated, vessel: String(item.vessel) }));
        }
        let result;
        if (engine === "PYTHON") {
            const trained = await trainPythonModel({ module, sampleCount, seed, samples });
            result = await registerPythonTrainingResult({ result: trained, actor: req.user.userId });
        } else if (engine === "NODE") result = await trainModuleModel({ module, sampleCount, seed, actor: req.user.userId });
        else return res.status(400).json({ success: false, message: "engine must be NODE or PYTHON" });
        res.locals.auditResourceId = String(result.run._id);
        res.status(201).json({ success: true, message: result.run.status === "PASSED" ? `${engine} model trained and passed held-out evaluation` : `${engine} model trained but failed deployment thresholds`, ...result });
    } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); }
};
const previewInference = async (req, res) => { try { const model = await FleetModel.findById(req.params.id).lean(); if (!model?.artifact) return res.status(404).json({ success: false, message: "Trained model artifact not found" }); if (model.artifact.engine === "PYTHON_SPECIALIZED") { const prediction = await predictPythonModel({ module: model.module, modelId: model.artifact.pythonModelId, features: req.body.features || {}, sequence: req.body.sequence }); return res.json({ success: true, modelKey: model.modelKey, version: model.version, ...prediction }); } const probability = predictProbability(model.artifact, req.body.features || {}); res.json({ success: true, module: model.module, modelKey: model.modelKey, version: model.version, probability, classification: probability >= model.artifact.threshold ? "ANOMALOUS" : "NORMAL", threshold: model.artifact.threshold }); } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); } };
const mlHealth = async (req, res) => res.json({ success: true, ...(await pythonMlHealth()) });

const generateReport = async (req, res) => {
    try {
        const vessel = req.body.vessel || null;
        if (vessel && (!mongoose.isValidObjectId(vessel) || !canAccessVessel(req, vessel))) return res.status(403).json({ success: false, message: "You do not have access to this vessel" });
        if (!vessel && !req.user.allVessels) return res.status(403).json({ success: false, message: "Fleet-wide reports require all-vessel access" });
        const to = req.body.to ? new Date(req.body.to) : new Date(); const from = req.body.from ? new Date(req.body.from) : new Date(to.getTime() - 30 * 86400000);
        if (Number.isNaN(from.valueOf()) || Number.isNaN(to.valueOf()) || from > to) return res.status(400).json({ success: false, message: "A valid date range is required" });
        const report = await generateComplianceReport({ type: String(req.body.type || "").toUpperCase(), vessel, from, to, actor: req.user.userId });
        res.locals.auditVesselId = vessel; res.locals.auditResourceId = String(report._id); res.status(201).json({ success: true, message: "Immutable compliance evidence report generated", report });
    } catch (error) { res.status(error.status || 400).json({ success: false, message: error.message }); }
};
const downloadReport = async (req, res) => {
    try {
        const accessible = getAccessibleVesselIds(req); const scope = accessible === null ? {} : { vessel: { $in: accessible } };
        const report = await ComplianceReport.findOne({ _id: req.params.id, ...scope }).lean(); if (!report) return res.status(404).json({ success: false, message: "Compliance report not found" });
        const format = String(req.params.format || "json").toLowerCase();
        if (format === "json") { res.setHeader("Content-Type", "application/json"); res.setHeader("Content-Disposition", `attachment; filename=${report.reportId}.json`); return res.send(JSON.stringify(report, null, 2)); }
        if (format !== "pdf") return res.status(400).json({ success: false, message: "Format must be json or pdf" });
        res.setHeader("Content-Type", "application/pdf"); res.setHeader("Content-Disposition", `attachment; filename=${report.reportId}.pdf`); return res.send(compliancePdf(report));
    } catch (error) { res.status(400).json({ success: false, message: error.message }); }
};

module.exports = { overview, createIndicator, reconcile, syncVessel, createCandidate, validate, activate, rollback, listObservations, labelObservation, trainModel, previewInference, mlHealth, generateReport, downloadReport };
