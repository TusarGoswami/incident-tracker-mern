require("dotenv").config();

const apiKey = process.env.ALERT_API_KEY;
const apiBaseUrl = (process.env.API_BASE_URL || "http://127.0.0.1:5000/api").replace(/\/+$/, "");

if (!apiKey) {
  throw new Error("ALERT_API_KEY must be configured before sending fake alerts");
}

const samples = [
  { title: "Elevated API latency", service: "api", severity: "high", fingerprint: "demo:api-latency" },
  { title: "Worker queue backlog", service: "worker", severity: "medium", fingerprint: "demo:worker-backlog" },
  { title: "Database connection errors", service: "database", severity: "critical", fingerprint: "demo:database-errors" }
];

async function postAlert(alert) {
  const response = await fetch(`${apiBaseUrl}/alerts`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey },
    body: JSON.stringify(alert)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body?.error?.message || `Alert request failed with HTTP ${response.status}`;
    throw new Error(message);
  }
  return body;
}

async function main() {
  for (const sample of samples) {
    await postAlert(sample);
  }
  console.log(`Sent ${samples.length} distinct demo alerts.`);

  const duplicate = {
    title: "Concurrent duplicate test alert",
    service: "demo",
    severity: "high",
    fingerprint: `demo:parallel-${Date.now()}`
  };
  const results = await Promise.all(Array.from({ length: 50 }, () => postAlert(duplicate)));
  const ids = new Set(results.map((result) => result?.data?.incident?._id));
  if (ids.size !== 1 || ids.has(undefined)) {
    throw new Error("The 50-alert batch did not return one shared incident");
  }
  console.log(`Sent 50 concurrent identical alerts; all returned incident ${[...ids][0]}.`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Fake alert run failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { main, postAlert };
