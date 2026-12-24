const mongoose = require("mongoose");
const AppError = require("../errors/AppError");
const Incident = require("../models/Incident");
const User = require("../models/User");
const config = require("../config/env");

const allowedSeverities = new Set(["low", "medium", "high", "critical"]);
const escalationDelayMs = config.escalationDelayMinutes * 60 * 1000;

function isDuplicateKey(error) {
  return error && error.code === 11000;
}

async function getLevelOneEngineer() {
  const engineer = await User.findOne({ role: "engineer", onCallLevel: 1 }).sort({ createdAt: 1 });
  if (!engineer) {
    throw new AppError("No level 1 on-call engineer is configured", 503);
  }
  return engineer;
}

function validateAlert(input) {
  if (
    !input ||
    typeof input.title !== "string" || !input.title.trim() ||
    typeof input.service !== "string" || !input.service.trim() ||
    !allowedSeverities.has(input.severity) ||
    typeof input.fingerprint !== "string" || !input.fingerprint.trim()
  ) {
    throw new AppError("title, service, valid severity, and fingerprint are required", 400);
  }
}

async function createFromAlert(input) {
  validateAlert(input);
  const levelOne = await getLevelOneEngineer();
  const now = new Date();
  const firstTimelineEntry = {
    action: "created",
    actorId: null,
    details: "Incident created from monitoring alert",
    createdAt: now
  };
  const filter = { fingerprint: input.fingerprint.trim(), isActive: true };
  const update = [{
    $set: {
      title: { $literal: input.title.trim() },
      service: { $literal: input.service.trim() },
      severity: { $literal: input.severity },
      fingerprint: { $ifNull: ["$fingerprint", { $literal: input.fingerprint.trim() }] },
      status: { $ifNull: ["$status", "open"] },
      isActive: { $ifNull: ["$isActive", true] },
      alertCount: { $add: [{ $ifNull: ["$alertCount", 0] }, 1] },
      assignee: { $ifNull: ["$assignee", { $literal: levelOne._id }] },
      escalationLevel: { $ifNull: ["$escalationLevel", 1] },
      escalationExhausted: { $ifNull: ["$escalationExhausted", false] },
      nextEscalationAt: {
        $cond: [
          { $eq: [{ $type: "$status" }, "missing"] },
          { $literal: new Date(now.getTime() + escalationDelayMs) },
          "$nextEscalationAt"
        ]
      },
      acknowledgedAt: { $ifNull: ["$acknowledgedAt", null] },
      resolvedAt: { $ifNull: ["$resolvedAt", null] },
      timeline: { $ifNull: ["$timeline", { $literal: [firstTimelineEntry] }] },
      createdAt: { $ifNull: ["$createdAt", { $literal: now }] },
      updatedAt: { $literal: now }
    }
  }];

  try {
    const incident = await Incident.findOneAndUpdate(filter, update, {
      upsert: true,
      returnDocument: "after",
      timestamps: false,
      updatePipeline: true
    });
    return { incident, deduplicated: incident.alertCount > 1 };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const incident = await Incident.findOneAndUpdate(filter, {
      $inc: { alertCount: 1 },
      $set: { title: input.title.trim(), service: input.service.trim(), severity: input.severity }
    }, { returnDocument: "after", runValidators: true });
    if (!incident) {
      return createFromAlert(input);
    }
    return { incident, deduplicated: true };
  }
}

async function changeStatus(id, targetStatus, actorId) {
  if (!mongoose.isValidObjectId(id)) throw new AppError("Incident not found", 404);
  const now = new Date();
  let filter;
  const update = {
    $set: { status: targetStatus },
    $push: { timeline: { action: targetStatus, actorId, createdAt: now } }
  };

  if (targetStatus === "acknowledged") {
    filter = { _id: id, isActive: true, status: "open" };
    update.$set.acknowledgedAt = now;
    update.$set.nextEscalationAt = null;
  } else {
    filter = { _id: id, isActive: true, status: { $in: ["open", "acknowledged"] } };
    update.$set.isActive = false;
    update.$set.resolvedAt = now;
    update.$set.nextEscalationAt = null;
  }

  const incident = await Incident.findOneAndUpdate(filter, update, {
    returnDocument: "after",
    runValidators: true
  });
  if (incident) return incident;

  const existing = await Incident.findById(id);
  if (!existing) throw new AppError("Incident not found", 404);
  throw new AppError(`Cannot change incident from ${existing.status} to ${targetStatus}`, 409);
}

async function processDueEscalations() {
  let escalated = 0;
  while (true) {
    const candidate = await Incident.findOne({
      isActive: true,
      status: "open",
      escalationExhausted: false,
      nextEscalationAt: { $lte: new Date() }
    }).select("_id escalationLevel");
    if (!candidate) break;

    const nextLevel = candidate.escalationLevel + 1;
    const nextEngineer = await User.findOne({ role: "engineer", onCallLevel: nextLevel });
    const now = new Date();
    const filter = {
      _id: candidate._id,
      isActive: true,
      status: "open",
      escalationExhausted: false,
      escalationLevel: candidate.escalationLevel,
      nextEscalationAt: { $lte: now }
    };
    const set = nextEngineer
      ? {
          escalationLevel: nextLevel,
          assignee: nextEngineer._id,
          nextEscalationAt: new Date(now.getTime() + escalationDelayMs)
        }
      : { escalationExhausted: true, nextEscalationAt: null };
    const updated = await Incident.findOneAndUpdate(filter, {
      $set: set,
      $push: {
        timeline: {
          action: nextEngineer ? "escalated" : "escalation_exhausted",
          actorId: null,
          details: nextEngineer
            ? `Assigned to on-call level ${nextLevel}`
            : "No higher on-call level is configured; escalation stopped",
          createdAt: now
        }
      }
    }, { returnDocument: "after" });

    if (updated && nextEngineer) escalated += 1;
  }
  return escalated;
}

async function listIncidents({ status, severity, service, page = 1, limit = 20 }) {
  const numericPage = Math.max(1, Number(page) || 1);
  const numericLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const filter = { isActive: true };
  if (status) filter.status = status;
  if (severity) filter.severity = severity;
  if (service) filter.service = service;
  const [items, total] = await Promise.all([
    Incident.find(filter).populate("assignee", "name email role onCallLevel")
      .sort({ createdAt: -1 }).skip((numericPage - 1) * numericLimit).limit(numericLimit),
    Incident.countDocuments(filter)
  ]);
  return { items, pagination: { page: numericPage, limit: numericLimit, total, pages: Math.ceil(total / numericLimit) } };
}

async function getIncident(id) {
  if (!mongoose.isValidObjectId(id)) throw new AppError("Incident not found", 404);
  const incident = await Incident.findById(id).populate("assignee", "name email role onCallLevel");
  if (!incident) throw new AppError("Incident not found", 404);
  return incident;
}

async function getStats() {
  const [acknowledgements, resolutions] = await Promise.all([
    Incident.aggregate([
      { $match: { acknowledgedAt: { $ne: null } } },
      { $group: { _id: null, meanMs: { $avg: { $subtract: ["$acknowledgedAt", "$createdAt"] } } } }
    ]),
    Incident.aggregate([
      { $match: { resolvedAt: { $ne: null } } },
      { $group: { _id: null, meanMs: { $avg: { $subtract: ["$resolvedAt", "$createdAt"] } } } }
    ])
  ]);
  return {
    meanTimeToAcknowledgeMs: acknowledgements[0]?.meanMs ?? null,
    meanTimeToResolveMs: resolutions[0]?.meanMs ?? null
  };
}

module.exports = {
  changeStatus,
  createFromAlert,
  getIncident,
  getStats,
  listIncidents,
  processDueEscalations
};
