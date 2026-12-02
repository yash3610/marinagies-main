const mongoose = require("mongoose");

const mlObservationSchema = new mongoose.Schema({
    module: { type: String, required: true, enum: ["GHOSTTRACE", "EDGEARMOR", "AGENTWATCH", "ROCSHIELD"], index: true },
    vessel: { type: mongoose.Schema.Types.ObjectId, ref: "Vessel", required: true, index: true },
    sourceModel: { type: String, required: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, required: true },
    source: { type: String, required: true },
    simulated: { type: Boolean, default: false },
    features: { type: mongoose.Schema.Types.Mixed, required: true },
    evidence: { type: mongoose.Schema.Types.Mixed, default: {} },
    label: { type: String, enum: ["NORMAL", "ANOMALOUS", null], default: null, index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, maxlength: 500, default: "" },
}, { timestamps: true });

mlObservationSchema.index({ module: 1, sourceModel: 1, sourceId: 1 }, { unique: true });
mlObservationSchema.index({ module: 1, label: 1, createdAt: -1 });

module.exports = mongoose.model("MLObservation", mlObservationSchema);
