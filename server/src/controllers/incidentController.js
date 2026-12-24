const asyncHandler = require("../middleware/asyncHandler");
const incidentService = require("../services/incidentService");

exports.createAlert = asyncHandler(async (req, res) => {
  const result = await incidentService.createFromAlert(req.body);
  res.status(result.deduplicated ? 200 : 201).json({
    success: true,
    data: { incident: result.incident, deduplicated: result.deduplicated }
  });
});

exports.list = asyncHandler(async (req, res) => {
  const result = await incidentService.listIncidents(req.query);
  res.json({ success: true, data: result });
});

exports.detail = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { incident: await incidentService.getIncident(req.params.id) } });
});

exports.acknowledge = asyncHandler(async (req, res) => {
  const incident = await incidentService.changeStatus(req.params.id, "acknowledged", req.user.sub);
  res.json({ success: true, data: { incident } });
});

exports.resolve = asyncHandler(async (req, res) => {
  const incident = await incidentService.changeStatus(req.params.id, "resolved", req.user.sub);
  res.json({ success: true, data: { incident } });
});

exports.stats = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await incidentService.getStats() });
});
