const crypto = require("crypto");
const AppError = require("../errors/AppError");
const config = require("../config/env");

module.exports = (req, res, next) => {
  const provided = req.get("x-api-key") || "";
  const expected = config.alertApiKey;
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  const matches = providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer);

  if (!matches) {
    return next(new AppError("Invalid API key", 401));
  }
  return next();
};
