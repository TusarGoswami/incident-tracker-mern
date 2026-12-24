const dotenv = require("dotenv");

dotenv.config();

const required = ["JWT_SECRET", "ALERT_API_KEY", "MONGODB_URI"];
const missing = required.filter((key) => !process.env[key]);

if (missing.length) {
  throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
}

if (process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long");
}

const port = Number(process.env.PORT || 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

const escalationDelayMinutes = Number(process.env.ESCALATION_DELAY_MINUTES || 5);
if (!Number.isFinite(escalationDelayMinutes) || escalationDelayMinutes <= 0) {
  throw new Error("ESCALATION_DELAY_MINUTES must be a positive number");
}

module.exports = Object.freeze({
  alertApiKey: process.env.ALERT_API_KEY,
  escalationDelayMinutes,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1d",
  jwtSecret: process.env.JWT_SECRET,
  mongoUri: process.env.MONGODB_URI,
  nodeEnv: process.env.NODE_ENV || "development",
  port
});
