const asyncHandler = require("../middleware/asyncHandler");
const authService = require("../services/authService");

exports.login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.validatedBody.email, req.validatedBody.password);
  res.json({ success: true, data: result });
});
