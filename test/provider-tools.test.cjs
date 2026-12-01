const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { ApliiqClient } = require("../dist/client.js");
const { registerProductTools } = require("../dist/tools/products.js");
const { registerArtworkTools } = require("../dist/tools/artwork.js");
const { registerDesignTools } = require("../dist/tools/designs.js");

function makeTools(client) {
  const entries = new Map();
  const sink = { registerTool(name, definition, handler) {
    entries.set(name, args => handler(definition.inputSchema.parse(args)));
  }};
  registerProductTools(sink, client);
  registerArtworkTools(sink, client);
  registerDesignTools(sink, client);
  return (name, args) => entries.get("apliiq_" + name)(args);
}

test("catalog, artwork and saved embroidery follow the supplier API", async t => {
  const folder = await mkdtemp(join(tmpdir(), "apliiq-provider-test-"));
  const previous = process.env.APLIIQ_RECEIPT_DIR;
  process.env.APLIIQ_RECEIPT_DIR = folder;
  t.after(async () => {
    if (previous === undefined) delete process.env.APLIIQ_RECEIPT_DIR;
    else process.env.APLIIQ_RECEIPT_DIR = previous;
    await rm(folder, { recursive: true, force: true });
  });
  const product = {
    Id: 18, Code: "ringer-tee", SKU: "5053", Name: "Ringer Tee",
    Sizes: [{ Id: 4, Name: "xl" }], Colors: [{ Id: 3, Name: "white/black" }],
    Services: [{ Id: 40, Alt_Name: "embroidery", AvailableColors: [
      { HexColorCode: "#e2d3ac", EmbroideryColorCode: "Sandy (2281)" }] }],
    Locations: [{ Id: 11, Name: "Front" }]
  };
  const artworkUrl = "https://assets.example.test/design.png";
  const mockupUrl = "https://assets.example.test/tee.png";
  let designCalls = 0;
  let artworkCalls = 0;
  let partial = false;
  const request = { product_id: 18, product_code: "ringer-tee", color_id: 3, location_id: 11,
    name: "Key", mockup_url: mockupUrl, artwork_id: 87, production_note: "Wearer's left chest, 45 mm high", thread_colors: ["#E2D3AC"] };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    url = new URL(url);
    assert.equal(url.origin, "https://api.apliiq.com");
    assert.equal(init.redirect, "error");
    assert.match(init.headers.Authorization, /^x-apliiq-auth /);
    switch (url.pathname) {
      case "/v1/Products":
        assert.equal(init.method, "GET");
        if (url.searchParams.has("StyleCode")) {
          assert.equal(url.searchParams.get("StyleCode"), "5053");
          return Response.json({ Products: [product] });
        }
        assert.equal(url.searchParams.get("PageSize"), "8");
        assert.equal(url.searchParams.get("PageNumber"), "2");
        return Response.json([]);
      case "/v1/Product/18": return Response.json(product);
      case "/v1/Artwork":
        artworkCalls++;
        assert.equal(init.method, "POST");
        assert.deepEqual(JSON.parse(init.body), { Name: "CM key", ImagePath: artworkUrl });
        return Response.json({ Id: 87, Name: "CM key", WtoHRatio: 0.85 });
      case "/v1/Design": {
        designCalls++;
        assert.equal(init.method, "POST");
        const payload = JSON.parse(init.body);
        assert.equal(payload.Locations[0].ImagePath, mockupUrl);
        assert.deepEqual(payload.Locations[0].Artworks, [{ Id: 87, Service: "embroidery",
          PrintColors: "#e2d3ac", Note: request.production_note }]);
        if (partial) return Response.json({ Id: 21, Variants: [], Locations: [] });
        return Response.json({ Id: 20, Variants: [{ Name: "xl", SKU: "APQ-test" }], Locations: [{ ImagePath: mockupUrl }] });
      }
      default: assert.fail("Unexpected provider request: " + url.pathname);
    }
  });
  const client = new ApliiqClient("dummy", "dummy");
  const call = makeTools(client);
  assert.equal((await call("list_products", { page: 2, page_size: 8 })).structuredContent.total, 0);
  assert.equal((await call("list_products", { style_code: "5053" })).structuredContent.products[0].id, 18);
  assert.equal((await call("get_product", { product_id: 18 })).structuredContent.print_services[0].threads[0].hex, "#e2d3ac");
  assert.throws(() => call("upload_artwork", { name: "key", file_base64: "sample" }));
  assert.throws(() => call("upload_artwork", { name: "key", file_url: "http://example.test/key.png" }));
  assert.equal((await call("upload_artwork", { name: "CM key", file_url: artworkUrl })).structuredContent.Id, 87);
  assert.equal(artworkCalls, 1);
  assert.equal((await call("create_design", { ...request, color_id: 999 })).isError, true);
  assert.equal((await call("create_design", { ...request, validate_only: true })).structuredContent.status, "validated");
  assert.equal(designCalls, 0);
  const simultaneous = await Promise.all([call("create_design", request), call("create_design", request)]);
  assert.ok(simultaneous.some(x => x.structuredContent?.status === "saved"));
  const retry = await makeTools(client)("create_design", request);
  assert.equal(retry.structuredContent.variants[0].SKU, "APQ-test");
  assert.equal(designCalls, 1);
  partial = true;
  const alternate = { ...request, name: "another legitimate design" };
  assert.equal((await call("create_design", alternate)).structuredContent.id, 21);
  assert.equal((await call("create_design", alternate)).isError, true);
  assert.equal(designCalls, 2);
});
