const express = require("express");
const authController = require("../controllers/authController");
const validate = require("../middleware/validate");

const router = express.Router();

router.post("/login", validate((body) => {
  if (
    !body ||
    typeof body.email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) ||
    typeof body.password !== "string" ||
    body.password.length < 1
  ) {
    return { valid: false, message: "A valid email and password are required" };
  }
  return { valid: true, value: { email: body.email.trim(), password: body.password } };
}), authController.login);

module.exports = router;
