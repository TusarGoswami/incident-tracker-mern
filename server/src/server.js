const app = require("./app");
const config = require("./config/env");
const { connectDatabase } = require("./database");
const incidentService = require("./services/incidentService");

async function start() {
  await connectDatabase();
  const escalationTimer = setInterval(() => {
    incidentService.processDueEscalations().catch((error) => {
      console.error("Unable to process incident escalations:", error);
    });
  }, 1000);
  escalationTimer.unref();
  app.listen(config.port, () => {
    console.log(`Incident Tracker API listening on port ${config.port}`);
  });
}

start().catch((error) => {
  console.error("Unable to start server:", error);
  process.exitCode = 1;
});
