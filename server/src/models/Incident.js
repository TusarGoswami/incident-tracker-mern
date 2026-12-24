const mongoose = require("mongoose");

const timelineSchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    details: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const incidentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    service: { type: String, required: true, trim: true },
    severity: { type: String, enum: ["low", "medium", "high", "critical"], required: true },
    fingerprint: { type: String, required: true, trim: true },
    status: { type: String, enum: ["open", "acknowledged", "resolved"], default: "open" },
    isActive: { type: Boolean, default: true },
    alertCount: { type: Number, default: 1, min: 1 },
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    escalationLevel: { type: Number, default: 1, min: 1 },
    escalationExhausted: { type: Boolean, default: false },
    nextEscalationAt: { type: Date, default: null },
    acknowledgedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    timeline: { type: [timelineSchema], default: [] }
  },
  { timestamps: true }
);

incidentSchema.index(
  { fingerprint: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
incidentSchema.index({ status: 1, createdAt: -1 });
incidentSchema.index({ nextEscalationAt: 1 }, { sparse: true });

module.exports = mongoose.models.Incident || mongoose.model("Incident", incidentSchema);
