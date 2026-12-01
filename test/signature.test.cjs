const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { buildAuthHeader } = require("../dist/auth.js");

test("HMAC matches independent fixtures for a GET and a UTF-8 JSON body", t => {
  const nonce = "00112233445566778899aabbccddeeff";
  t.mock.method(crypto, "randomBytes", () => Buffer.from(nonce, "hex"));
  t.mock.method(Date, "now", () => 1700000000000);
  const fixtures = [
    ["", "XOKEZq8sfgRNa71XM38hiV0XEG9nbPfUBEGAXXdi0r4="],
    ['{"name":"café"}', "olGST2jrSfRfvt2cT5CU7qDOEPgMehpXEdYPxlrA52I="],
  ];
  for (const [body, signature] of fixtures) {
    assert.equal(buildAuthHeader("fixture-app", "fixture-placeholder", body),
      `x-apliiq-auth 1700000000:${signature}:fixture-app:${nonce}`);
  }
});
