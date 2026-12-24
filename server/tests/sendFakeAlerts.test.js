const { main, postAlert } = require("../src/scripts/sendFakeAlerts");
const originalFetch = global.fetch;

describe("fake alert sender", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test("sends distinct samples and 50 concurrent alerts sharing one fingerprint", async () => {
    const fetch = jest.fn(async (_url, options) => {
      const { fingerprint } = JSON.parse(options.body);
      return {
        ok: true,
        status: 201,
        json: async () => ({ data: { incident: { _id: fingerprint } } })
      };
    });
    global.fetch = fetch;
    jest.spyOn(console, "log").mockImplementation(() => {});

    await main();

    expect(fetch).toHaveBeenCalledTimes(53);
    const parallelPayloads = fetch.mock.calls.slice(3).map(([, options]) => JSON.parse(options.body));
    expect(new Set(parallelPayloads.map((payload) => payload.fingerprint)).size).toBe(1);
    expect(parallelPayloads).toHaveLength(50);
  });

  test("reports HTTP errors instead of treating failed sends as success", async () => {
    global.fetch = jest.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: { message: "No level 1 on-call engineer is configured" } })
    }));

    await expect(postAlert({
      title: "Test", service: "test", severity: "low", fingerprint: "test"
    })).rejects.toThrow("No level 1 on-call engineer is configured");
  });
});
