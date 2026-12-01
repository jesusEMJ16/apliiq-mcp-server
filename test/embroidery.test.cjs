const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { ApliiqClient } = require("../dist/client.js");
const { run } = require("../scripts/embroidery.cjs");

test("private catalog lookup, checked embroidery and one save per receipt", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "apliiq-embroidery-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const requestPath = path.join(dir, "navy.json");
  const mockup = "https://example.invalid/finished-shirt.png";
  const artwork = { Id: 99, Service: "embroidery", PrintColors: "#AABBCC", Note: "Left chest, 45 mm tall" };
  const request = { ProductId: 3, ProductCode: "tee", Name: "Sample", ColorId: 4,
    Locations: [{ Id: 7, ImagePath: mockup, Artworks: [artwork] }] };
  const product = { Id: 3, Code: "tee", Name: "Tee", SKU: "5053", Colors: [{ Id: 4 }],
    Locations: [{ Id: 7 }], Services: [{ Alt_Name: "embroidery", AvailableColors: [{ HexColorCode: "#aabbcc" }] }] };
  const result = { Id: 22, Locations: [{ ImagePath: mockup }], Variants: [{ Name: "s", SKU: "APQ-TEST" }] };
  let saves = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const endpoint = new URL(url);
    assert.equal(endpoint.origin, "https://api.apliiq.com");
    assert.match(options.headers.Authorization, /^x-apliiq-auth /);
    if (options.method === "GET" && endpoint.pathname === "/v1/Products") {
      assert.equal(endpoint.searchParams.get("StyleCode"), "5053");
      return Response.json({ Products: [product] });
    }
    if (options.method === "GET" && endpoint.pathname === "/v1/Product/3") return Response.json(product);
    assert.equal(options.method, "POST");
    assert.equal(endpoint.pathname, "/v1/Design");
    const submitted = JSON.parse(options.body);
    assert.equal(submitted.Locations[0].Artworks[0].PrintColors, "#aabbcc");
    assert.equal(submitted.Locations[0].ImagePath, mockup);
    saves++;
    return Response.json(result);
  });
  const client = new ApliiqClient("test-id", "test-key");
  assert.equal((await run(client, "lookup", "5053"))[0].Id, 3);
  await fs.writeFile(requestPath, JSON.stringify(request));
  assert.equal((await run(client, "check", requestPath)).ProductCode, "tee");
  assert.equal(saves, 0);
  const attempts = await Promise.allSettled([run(client, "save", requestPath), run(client, "save", requestPath)]);
  assert.equal(attempts.filter(attempt => attempt.status === "fulfilled").length, 1);
  assert.equal(attempts.find(attempt => attempt.status === "rejected").reason.code, "EEXIST");
  assert.deepEqual(JSON.parse(await fs.readFile(requestPath + ".receipt", "utf8")), result);
  assert.equal(saves, 1);
  artwork.PrintColors = "#aaaaaa";
  await fs.writeFile(requestPath, JSON.stringify(request));
  await assert.rejects(run(client, "save", requestPath), /thread hex/);
  assert.equal(saves, 1);
});
