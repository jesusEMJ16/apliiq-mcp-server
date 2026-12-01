const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const test = require("node:test");
const { createConnectorApp } = require("../dist/index.js");

const testConfig = {
  APLIIQ_APP_ID: "fixture-app",
  APLIIQ_SHARED_SECRET: randomBytes(32).toString("hex"),
  MCP_ACCESS_TOKEN: randomBytes(32).toString("hex"),
};

async function start(t, config) {
  const server = createConnectorApp(config).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function rpc(base, method, id, params, headers = {}) {
  return fetch(base + "/mcp", {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      Authorization: "Bearer " + testConfig.MCP_ACCESS_TOKEN,
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
}

test("startup requires provider credentials and an independent caller secret", () => {
  for (const changes of [
    { APLIIQ_APP_ID: "" },
    { APLIIQ_SHARED_SECRET: "" },
    { MCP_ACCESS_TOKEN: "" },
    { MCP_ACCESS_TOKEN: "short" },
    { MCP_ACCESS_TOKEN: testConfig.APLIIQ_SHARED_SECRET },
    { APLIIQ_APP_ID: testConfig.MCP_ACCESS_TOKEN },
  ]) {
    assert.throws(() => createConnectorApp({ ...testConfig, ...changes }));
  }
});

test("health is public; the private API requires a bearer credential before parsing", async (t) => {
  const base = await start(t, testConfig);
  assert.deepEqual(await (await fetch(base + "/health")).json(), { status: "ok" });
  for (const authorization of [undefined, "Bearer " + randomBytes(32).toString("hex")]) {
    const headers = { "Content-Type": "application/json" };
    if (authorization) headers.Authorization = authorization;
    const response = await fetch(base + "/mcp", { method: "POST", headers, body: "invalid" });
    assert.equal(response.status, 401);
    assert.match(response.headers.get("www-authenticate"), /^Bearer /);
  }
  const browser = await rpc(base, "tools/list", 1, {}, { Origin: "https://example.invalid" });
  assert.equal(browser.status, 403);
  const malformed = await fetch(base + "/mcp", {
    method: "POST",
    headers: { Authorization: "Bearer " + testConfig.MCP_ACCESS_TOKEN, "Content-Type": "application/json" },
    body: "invalid",
  });
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { error: "Invalid request body" });
});

test("independent stateless requests can initialize and list tools concurrently", async (t) => {
  const base = await start(t, testConfig);
  const init = await rpc(base, "initialize", 1, {
    protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" },
  });
  assert.equal(init.status, 200);
  assert.equal((await init.json()).result.serverInfo.name, "apliiq-mcp-server");
  await Promise.all([2, 3, 4].map(async (id) => {
    const response = await rpc(base, "tools/list", id, {});
    assert.equal(response.status, 200);
    const reply = await response.json();
    assert.equal(reply.id, id);
    const names = reply.result.tools.map((tool) => tool.name);
    assert.ok(names.includes("apliiq_list_orders"));
    assert.ok(!names.includes("apliiq_create_order"));
  }));
});

test("chargeable orders are advertised only when explicitly enabled", async (t) => {
  const base = await start(t, { ...testConfig, APLIIQ_ENABLE_ORDER_CREATION: "true" });
  const response = await rpc(base, "tools/list", 5, {});
  assert.equal(response.status, 200);
  const reply = await response.json();
  assert.ok(reply.result.tools.some((tool) => tool.name === "apliiq_create_order"));
});
