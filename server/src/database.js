const mongoose = require("mongoose");
const config = require("./config/env");

async function connectDatabase(uri = config.mongoUri) {
  if (config.nodeEnv === "test") {
    throw new Error("Application database connections are disabled in test mode");
  }
  await mongoose.connect(uri);
}

module.exports = { connectDatabase };
