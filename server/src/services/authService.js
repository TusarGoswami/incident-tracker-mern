const jwt = require("jsonwebtoken");
const AppError = require("../errors/AppError");
const User = require("../models/User");
const config = require("../config/env");

async function login(email, password) {
  const user = await User.findOne({ email: email.toLowerCase() }).select("+passwordHash");
  if (!user || !(await user.verifyPassword(password))) {
    throw new AppError("Invalid email or password", 401);
  }

  const token = jwt.sign(
    { sub: user.id, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

  return {
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role }
  };
}

module.exports = { login };
