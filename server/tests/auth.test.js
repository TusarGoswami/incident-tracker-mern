const request = require("supertest");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const User = require("../src/models/User");
const { connectDatabase } = require("../src/database");

describe("authentication", () => {
  test("logs in with a hashed password and returns a role-bearing token", async () => {
    const passwordHash = await bcrypt.hash("correct horse battery", 4);
    await User.create({
      name: "Test Engineer",
      email: "engineer@example.com",
      passwordHash,
      role: "engineer"
    });

    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: "ENGINEER@example.com", password: "correct horse battery" });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user.role).toBe("engineer");
    expect(response.body.data.token).toEqual(expect.any(String));
    expect(response.body.data.user.passwordHash).toBeUndefined();
  });

  test("rejects malformed login requests and incorrect credentials", async () => {
    const invalidRequest = await request(app).post("/api/auth/login").send({ email: "nope" });
    expect(invalidRequest.status).toBe(400);

    const invalidCredentials = await request(app)
      .post("/api/auth/login")
      .send({ email: "missing@example.com", password: "wrong" });
    expect(invalidCredentials.status).toBe(401);
    expect(invalidCredentials.body.success).toBe(false);
  });

  test("refuses application database connections in test mode", async () => {
    await expect(connectDatabase("mongodb://127.0.0.1:27017/real-database")).rejects.toThrow(
      "Application database connections are disabled in test mode"
    );
  });
});
