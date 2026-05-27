import crypto from "crypto";

/**
 * Generates the Apliiq HMAC authentication header.
 * Spec: https://help.apliiq.com/portal/en/kb/articles/authentication
 *
 * Header format: x-apliiq-auth RTS:SIG:APPID:STATE
 *
 * SIG = base64(HMACSHA256( APPID + RTS + STATE + base64(body), SHARED_SECRET ))
 */
export function buildAuthHeader(
  appId: string,
  sharedSecret: string,
  requestBody = ""
): string {
  const rts = Math.floor(Date.now() / 1000).toString();
  const state = crypto.randomBytes(16).toString("hex");

  // Base64-encode the request body (empty string if no body)
  const bodyBase64 = requestBody
    ? Buffer.from(requestBody, "utf8").toString("base64")
    : "";

  // String to sign: APPID + RTS + STATE + base64(body)
  const dataToSign = `${appId}${rts}${state}${bodyBase64}`;

  const sig = crypto
    .createHmac("sha256", sharedSecret)
    .update(dataToSign)
    .digest("base64");

  return `x-apliiq-auth ${rts}:${sig}:${appId}:${state}`;
}
