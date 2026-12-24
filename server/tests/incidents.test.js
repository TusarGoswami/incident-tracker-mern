const request = require("supertest");
const jwt = require("jsonwebtoken");
const app = require("../src/app");
const config = require("../src/config/env");
const Incident = require("../src/models/Incident");
const User = require("../src/models/User");
const incidentService = require("../src/services/incidentService");

const alert = (fingerprint = "service:db-down") => ({
  title: "Database unavailable",
  service: "database",
  severity: "critical",
  fingerprint
});

async function addEngineer(name, email, onCallLevel) {
  const passwordHash = await User.hashPassword("a sufficiently long password");
  return User.create({ name, email, passwordHash, role: "engineer", onCallLevel });
}

async function authToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret);
}

describe("incident workflows", () => {
  let engineer;
  let token;

  beforeEach(async () => {
    engineer = await addEngineer("Level One", "one@example.com", 1);
    token = await authToken(engineer);
  });

  test("deduplicates 50 parallel alerts into one active incident without repeated timeline entries", async () => {
    const responses = await Promise.all(
      Array.from({ length: 50 }, () =>
        request(app).post("/api/alerts").set("x-api-key", config.alertApiKey).send(alert())
      )
    );

    expect(responses.every((response) => response.status === 200 || response.status === 201)).toBe(true);
    const incidents = await Incident.find({ fingerprint: "service:db-down", isActive: true });
    expect(incidents).toHaveLength(1);
    expect(incidents[0].alertCount).toBe(50);
    expect(incidents[0].timeline).toHaveLength(1);
    expect(String(incidents[0].assignee)).toBe(String(engineer._id));
    expect(incidents[0].nextEscalationAt).toBeInstanceOf(Date);
  });

  test("validates alert input and requires the API key", async () => {
    const unauthorized = await request(app).post("/api/alerts").send(alert());
    expect(unauthorized.status).toBe(401);
    const invalid = await request(app).post("/api/alerts")
      .set("x-api-key", config.alertApiKey).send({ ...alert(), severity: "urgent" });
    expect(invalid.status).toBe(400);
  });

  test("guards concurrent status changes and rejects transitions after resolution", async () => {
    const { incident } = await incidentService.createFromAlert(alert());
    const [first, second] = await Promise.all([
      request(app).post(`/api/incidents/${incident.id}/resolve`).set("authorization", `Bearer ${token}`),
      request(app).post(`/api/incidents/${incident.id}/resolve`).set("authorization", `Bearer ${token}`)
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);
    const current = await Incident.findById(incident.id);
    expect(current.status).toBe("resolved");
    expect(current.isActive).toBe(false);
    expect(current.timeline.filter((entry) => entry.action === "resolved")).toHaveLength(1);
    const repeatAck = await request(app).post(`/api/incidents/${incident.id}/acknowledge`)
      .set("authorization", `Bearer ${token}`);
    expect(repeatAck.status).toBe(409);
  });

  test("allows acknowledgement followed by resolution", async () => {
    const { incident } = await incidentService.createFromAlert(alert("ack-then-resolve"));
    const headers = { authorization: `Bearer ${token}` };
    const acknowledged = await request(app).post(`/api/incidents/${incident.id}/acknowledge`).set(headers);
    expect(acknowledged.status).toBe(200);
    const resolved = await request(app).post(`/api/incidents/${incident.id}/resolve`).set(headers);
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.incident.status).toBe("resolved");
  });

  test("new alerts after resolution create a new active incident for the fingerprint", async () => {
    const { incident } = await incidentService.createFromAlert(alert());
    const resolved = await request(app).post(`/api/incidents/${incident.id}/resolve`)
      .set("authorization", `Bearer ${token}`);
    expect(resolved.status).toBe(200);

    await Promise.all(Array.from({ length: 10 }, () =>
      request(app).post("/api/alerts").set("x-api-key", config.alertApiKey).send(alert())
    ));

    const all = await Incident.find({ fingerprint: "service:db-down" }).sort({ createdAt: 1 });
    expect(all).toHaveLength(2);
    expect(all[0].status).toBe("resolved");
    expect(all[0].isActive).toBe(false);
    expect(all[1].status).toBe("open");
    expect(all[1].isActive).toBe(true);
    expect(all[1].alertCount).toBe(10);
  });

  test("escalates once to the next engineer, stops at the last level, and cannot escalate after acknowledgement", async () => {
    const levelTwo = await addEngineer("Level Two", "two@example.com", 2);
    const { incident } = await incidentService.createFromAlert(alert("escalate-me"));
    await Incident.updateOne({ _id: incident._id }, { $set: { nextEscalationAt: new Date(0) } });

    const concurrentEscalations = await Promise.all([
      incidentService.processDueEscalations(),
      incidentService.processDueEscalations()
    ]);
    expect(concurrentEscalations.reduce((total, count) => total + count, 0)).toBe(1);
    let updated = await Incident.findById(incident.id);
    expect(updated.escalationLevel).toBe(2);
    expect(String(updated.assignee)).toBe(String(levelTwo._id));

    await Incident.updateOne({ _id: incident._id }, { $set: { nextEscalationAt: new Date(0) } });
    await incidentService.processDueEscalations();
    updated = await Incident.findById(incident.id);
    expect(updated.escalationExhausted).toBe(true);
    expect(updated.nextEscalationAt).toBeNull();
    expect(updated.assignee).toEqual(levelTwo._id);
    expect(updated.status).toBe("open");

    const { incident: acknowledgedIncident } =
      await incidentService.createFromAlert(alert("acknowledged"));
    await incidentService.changeStatus(acknowledgedIncident.id, "acknowledged", engineer.id);
    await Incident.updateOne(
      { _id: acknowledgedIncident._id },
      { $set: { nextEscalationAt: new Date(0) } }
    );
    await incidentService.processDueEscalations();
    const acknowledged = await Incident.findById(acknowledgedIncident.id);
    expect(acknowledged.escalationLevel).toBe(1);
    expect(acknowledged.status).toBe("acknowledged");
  });

  test("lists filtered incidents, returns detail and reports mean times", async () => {
    const { incident } = await incidentService.createFromAlert(alert("stats"));
    const headers = { authorization: `Bearer ${token}` };
    const list = await request(app).get("/api/incidents?severity=critical&page=1&limit=5").set(headers);
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.pagination.total).toBe(1);

    await incidentService.changeStatus(incident.id, "acknowledged", engineer.id);
    await incidentService.changeStatus(incident.id, "resolved", engineer.id);

    const detail = await request(app).get(`/api/incidents/${incident.id}`).set(headers);
    expect(detail.status).toBe(200);
    expect(detail.body.data.incident.timeline.map((entry) => entry.action))
      .toEqual(["created", "acknowledged", "resolved"]);

    const stats = await request(app).get("/api/incidents/stats").set(headers);
    expect(stats.status).toBe(200);
    expect(stats.body.data.meanTimeToAcknowledgeMs).toEqual(expect.any(Number));
    expect(stats.body.data.meanTimeToResolveMs).toEqual(expect.any(Number));
  });
});
