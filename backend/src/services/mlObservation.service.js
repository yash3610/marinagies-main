const MLObservation = require("../models/MLObservation");
const { CONFIG } = require("./mlTraining.service");

const normalizeFeatures = (module, input) => {
    const names = CONFIG[module]?.features;
    if (!names) throw new Error(`Unsupported ML module: ${module}`);
    return Object.fromEntries(names.map((name) => {
        const value = Number(input?.[name]);
        if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error(`${module}.${name} must be between 0 and 1`);
        return [name, Number(value.toFixed(6))];
    }));
};

const recordObservation = async ({ module, vessel, sourceModel, sourceId, source, simulated, features, evidence = {} }) => {
    const normalized = normalizeFeatures(module, features);
    return MLObservation.findOneAndUpdate(
        { module, sourceModel, sourceId },
        { $setOnInsert: { module, vessel, sourceModel, sourceId, source, simulated: Boolean(simulated), features: normalized, evidence } },
        { upsert: true, new: true, runValidators: true }
    );
};

module.exports = { normalizeFeatures, recordObservation };
