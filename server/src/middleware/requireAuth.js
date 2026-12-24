const jwt = require("jsonwebtoken");
const AppError = require("../errors/AppError");
const config = require("../config/env");

module.exports = (req, res, next) => {
  const authorization = req.get("authorization") || "";
  const [scheme, token] = authorization.split(" ");
  if (scheme !== "Bearer" || !token) {
    return next(new AppError("Authentication required", 401));
  }

  try {
    req.user = jwt.verify(token, config.jwtSecret);
    return next();
  } catch (error) {
    return next(new AppError("Invalid or expired token", 401));
  }
};
