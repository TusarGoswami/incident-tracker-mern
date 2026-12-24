const AppError = require("../errors/AppError");

module.exports = (schema) => (req, res, next) => {
  const result = schema(req.body);
  if (!result.valid) {
    return next(new AppError(result.message || "Invalid request", 400));
  }
  req.validatedBody = result.value || req.body;
  return next();
};
