const mongoose = require("mongoose");
const config = require("../config/env");
const User = require("../models/User");
const { connectDatabase } = require("../database");

async function seed() {
  await connectDatabase();
  const users = [
    { name: "Demo Admin", email: "admin@example.com", password: "Admin123!ChangeMe", role: "admin" },
    { name: "Demo Engineer", email: "engineer@example.com", password: "Engineer123!ChangeMe", role: "engineer", onCallLevel: 1 },
    { name: "Demo Engineer L2", email: "engineer2@example.com", password: "Engineer123!ChangeMe", role: "engineer", onCallLevel: 2 }
  ];

  for (const user of users) {
    await User.updateOne(
      { email: user.email },
      {
        $set: {
          name: user.name,
          passwordHash: await User.hashPassword(user.password),
          role: user.role,
          onCallLevel: user.onCallLevel || null
        }
      },
      { upsert: true }
    );
  }
  console.log("Seed users created or updated.");
}

seed()
  .catch((error) => {
    console.error("Unable to seed demo users:", error);
    process.exitCode = 1;
  })
  .finally(async () => mongoose.disconnect());
