const app = require("./app");
const config = require("./config/env");
const { connectDatabase } = require("./database");

async function start() {
  await connectDatabase();
  app.listen(config.port, () => {
    console.log(`Incident Tracker API listening on port ${config.port}`);
  });
}

start().catch((error) => {
  console.error("Unable to start server:", error);
  process.exitCode = 1;
});
