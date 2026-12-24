const express = require("express");
const controller = require("../controllers/incidentController");
const requireAuth = require("../middleware/requireAuth");
const requireAlertApiKey = require("../middleware/requireAlertApiKey");

const router = express.Router();

router.post("/alerts", requireAlertApiKey, controller.createAlert);
router.use("/incidents", requireAuth);
router.get("/incidents", controller.list);
router.get("/incidents/stats", controller.stats);
router.get("/incidents/:id", controller.detail);
router.post("/incidents/:id/acknowledge", controller.acknowledge);
router.post("/incidents/:id/resolve", controller.resolve);

module.exports = router;
