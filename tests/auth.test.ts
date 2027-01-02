import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import http from "node:http";
import { SignJWT, exportJWK, generateKeyPair, type JWK } from "jose";
import type { AddressInfo } from "node:net";
import {
  AuthVerificationError,
  DEFAULT_FIREBASE_PROJECT_ID,
  createFirebaseTokenVerifier,
  createOptionalVerifiedUser,
  createRequireVerifiedUser,
  type AuthenticatedRequest,
} from "../server/auth.ts";
import { createApp, extractNearbyPlacesFromResponse } from "../server.ts";

const PROJECT_ID = DEFAULT_FIREBASE_PROJECT_ID;
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const TEST_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

interface TestKeyPair {
  kid: string;
  privateKey: CryptoKey;
  publicJwk: JWK;
}

async function createRsaTestKey(kid: string): Promise<TestKeyPair> {
  const { publicKey, privateKey } = await generateKeyPair("RS256", {
    extractable: true,
    modulusLength: 2048,
  });
  const exported = await exportJWK(publicKey);
  const publicJwk: JWK = {
    ...exported,
    kid,
    use: "sig",
    alg: "RS256",
  };
  return { kid, privateKey, publicJwk };
}

function makeJwksResponse(
  keys: JWK[],
  options: { status?: number; cacheControl?: string } = {}
): Response {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (options.cacheControl !== undefined) {
    headers["cache-control"] = options.cacheControl;
  } else {
    headers["cache-control"] = "public, max-age=3600";
  }
  return new Response(JSON.stringify({ keys }), {
    status: options.status ?? 200,
    headers,
  });
}

async function signToken(
  keyPair: TestKeyPair,
  payloadOverrides: Record<string, unknown> = {},
  headerOverrides: Record<string, unknown> = {},
  nowSec = Math.floor(Date.now() / 1000)
): Promise<string> {
  const basePayload: Record<string, unknown> = {
    iss: ISSUER,
    aud: PROJECT_ID,
    sub: "user_12345abc",
    user_id: "user_12345abc",
    email: "verified@example.com",
    email_verified: true,
    iat: nowSec - 60,
    auth_time: nowSec - 120,
    exp: nowSec + 3600,
    ...payloadOverrides,
  };

  for (const key of Object.keys(basePayload)) {
    if (basePayload[key] === undefined) {
      delete basePayload[key];
    }
  }

  const header: Record<string, unknown> = {
    alg: "RS256",
    kid: keyPair.kid,
    ...headerOverrides,
  };

  for (const key of Object.keys(header)) {
    if (header[key] === undefined) {
      delete header[key];
    }
  }

  return new SignJWT(basePayload)
    .setProtectedHeader(header as { alg: string; kid?: string })
    .sign(keyPair.privateKey);
}

function makeUnsignedNoneToken(payload: Record<string, unknown>): string {
  const h = Buffer.from(JSON.stringify({ alg: "none", kid: "key-1" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${h}.${p}.`;
}

async function assertAuthError(
  promise: Promise<unknown>,
  expectedStatus: number,
  expectedCode?: string
) {
  await assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof AuthVerificationError, `Expected AuthVerificationError, got ${err}`);
    assert.equal(err.status, expectedStatus, `Expected status ${expectedStatus}, got ${err.status} (${err.code})`);
    if (expectedCode) {
      assert.equal(err.code, expectedCode, `Expected code ${expectedCode}, got ${err.code}`);
    }
    return true;
  });
}

describe("Firebase JWKS ID Token Verifier (jose)", () => {
  let primaryKey: TestKeyPair;
  let rotatedKey: TestKeyPair;
  let attackerKey: TestKeyPair;

  before(async () => {
    primaryKey = await createRsaTestKey("key-primary-1");
    rotatedKey = await createRsaTestKey("key-rotated-2");
    attackerKey = await createRsaTestKey("key-primary-1"); // same kid, different private key
  });

  it("accepts a valid RS256 Firebase ID token and returns verified user", async () => {
    let fetchCount = 0;
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      jwksUrl: TEST_JWKS_URL,
      nowMs: () => now,
      fetchImpl: async () => {
        fetchCount += 1;
        return makeJwksResponse([primaryKey.publicJwk]);
      },
    });

    const token = await signToken(primaryKey, {}, {}, nowSec);
    const user = await verifier.verifyIdToken(token);

    assert.deepEqual(user, {
      uid: "user_12345abc",
      email: "verified@example.com",
      emailVerified: true,
    });
    assert.equal(fetchCount, 1);

    const status = verifier.getStatus();
    assert.equal(status.configured, true);
    assert.equal(status.mode, "firebase-jwks");
    assert.equal(status.jwksCacheValid, true);
    assert.equal(status.jwksCachedKeys, 1);
  });

  it("rejects expired tokens", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });

    const justExpired = await signToken(
      primaryKey,
      { iat: nowSec - 3600, auth_time: nowSec - 3600, exp: nowSec - 1 },
      {},
      nowSec
    );
    const longExpired = await signToken(
      primaryKey,
      { iat: nowSec - 7200, auth_time: nowSec - 7200, exp: nowSec - 300 },
      {},
      nowSec
    );

    await assertAuthError(verifier.verifyIdToken(justExpired), 401, "auth/id-token-expired");
    await assertAuthError(verifier.verifyIdToken(longExpired), 401, "auth/id-token-expired");
  });

  it("rejects tokens with invalid RS256 signatures", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });

    const forged = await signToken(attackerKey, {}, {}, nowSec);
    await assertAuthError(verifier.verifyIdToken(forged), 401, "auth/invalid-token");
  });

  it("rejects non-RS256 algorithms (HS256 and none) without fetching JWKS", async () => {
    let fetchCount = 0;
    const nowSec = Math.floor(Date.now() / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      fetchImpl: async () => {
        fetchCount += 1;
        return makeJwksResponse([primaryKey.publicJwk]);
      },
    });

    const secret = new TextEncoder().encode("super-secret-symmetric-key-for-test-only");
    const hs256Token = await new SignJWT({
      iss: ISSUER,
      aud: PROJECT_ID,
      sub: "user_12345abc",
      email_verified: true,
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      exp: nowSec + 3600,
    })
      .setProtectedHeader({ alg: "HS256", kid: primaryKey.kid })
      .sign(secret);

    const noneEmptySigToken = makeUnsignedNoneToken({
      iss: ISSUER,
      aud: PROJECT_ID,
      sub: "user_12345abc",
      email_verified: true,
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      exp: nowSec + 3600,
    });
    const noneNonEmptySigToken = `${noneEmptySigToken}fakeSig`;

    await assertAuthError(verifier.verifyIdToken(hs256Token), 401, "auth/invalid-algorithm");
    await assertAuthError(verifier.verifyIdToken(noneEmptySigToken), 401, "auth/invalid-token");
    await assertAuthError(verifier.verifyIdToken(noneNonEmptySigToken), 401, "auth/invalid-algorithm");
    assert.equal(fetchCount, 0);
  });

  it("rejects tokens missing kid header without fetching JWKS", async () => {
    let fetchCount = 0;
    const nowSec = Math.floor(Date.now() / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      fetchImpl: async () => {
        fetchCount += 1;
        return makeJwksResponse([primaryKey.publicJwk]);
      },
    });

    const missingKid = await signToken(primaryKey, {}, { kid: undefined }, nowSec);
    await assertAuthError(verifier.verifyIdToken(missingKid), 401, "auth/missing-kid");
    assert.equal(fetchCount, 0);
  });

  it("rejects wrong project audience and array audience spoofing", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });

    const wrongAud = await signToken(primaryKey, { aud: "wrong-project-99999" }, {}, nowSec);
    const arrayAud = await signToken(primaryKey, { aud: ["other-project", PROJECT_ID] }, {}, nowSec);

    await assertAuthError(verifier.verifyIdToken(wrongAud), 401);
    await assertAuthError(verifier.verifyIdToken(arrayAud), 401, "auth/invalid-audience");
  });

  it("rejects wrong issuer", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });

    const wrongIss = await signToken(
      primaryKey,
      { iss: "https://securetoken.google.com/wrong-project-99999" },
      {},
      nowSec
    );
    await assertAuthError(verifier.verifyIdToken(wrongIss), 401);
  });

  it("rejects future iat and missing or future auth_time", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });

    const futureIat = await signToken(primaryKey, { iat: nowSec + 60 }, {}, nowSec);
    const missingAuthTime = await signToken(primaryKey, { auth_time: undefined }, {}, nowSec);
    const futureAuthTime = await signToken(primaryKey, { auth_time: nowSec + 60 }, {}, nowSec);
    const stringAuthTime = await signToken(primaryKey, { auth_time: String(nowSec - 10) }, {}, nowSec);

    await assertAuthError(verifier.verifyIdToken(futureIat), 401, "auth/invalid-iat");
    await assertAuthError(verifier.verifyIdToken(missingAuthTime), 401, "auth/invalid-auth-time");
    await assertAuthError(verifier.verifyIdToken(futureAuthTime), 401, "auth/invalid-auth-time");
    await assertAuthError(verifier.verifyIdToken(stringAuthTime), 401, "auth/invalid-auth-time");
  });

  it("rejects missing, empty, oversized, or mismatched subject/UID", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });

    const missingSub = await signToken(primaryKey, { sub: undefined, user_id: undefined }, {}, nowSec);
    const emptySub = await signToken(primaryKey, { sub: "", user_id: "" }, {}, nowSec);
    const tooLongSub = await signToken(primaryKey, { sub: "a".repeat(129), user_id: undefined }, {}, nowSec);
    const mismatchedUserId = await signToken(primaryKey, { sub: "alice", user_id: "bob" }, {}, nowSec);

    await assertAuthError(verifier.verifyIdToken(missingSub), 401, "auth/invalid-subject");
    await assertAuthError(verifier.verifyIdToken(emptySub), 401, "auth/invalid-subject");
    await assertAuthError(verifier.verifyIdToken(tooLongSub), 401, "auth/invalid-subject");
    await assertAuthError(verifier.verifyIdToken(mismatchedUserId), 401, "auth/invalid-subject");
  });

  it("rejects unverified email accounts with 403", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });

    const falseVerified = await signToken(primaryKey, { email_verified: false }, {}, nowSec);
    const missingVerified = await signToken(primaryKey, { email_verified: undefined }, {}, nowSec);
    const stringTrueVerified = await signToken(primaryKey, { email_verified: "true" }, {}, nowSec);

    await assertAuthError(verifier.verifyIdToken(falseVerified), 403, "auth/email-not-verified");
    await assertAuthError(verifier.verifyIdToken(missingVerified), 403, "auth/email-not-verified");
    await assertAuthError(verifier.verifyIdToken(stringTrueVerified), 403, "auth/email-not-verified");
  });

  it("caches JWKS, deduplicates concurrent fetches, and throttles unknown-kid refreshes", async () => {
    let now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);
    let fetchCount = 0;
    let activeKeys: JWK[] = [primaryKey.publicJwk];

    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      refreshCooldownMs: 30_000,
      fetchImpl: async () => {
        fetchCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return makeJwksResponse(activeKeys, { cacheControl: "public, max-age=120" });
      },
    });

    const validToken = await signToken(primaryKey, {}, {}, nowSec);
    const unknownToken = await signToken(rotatedKey, {}, {}, nowSec);

    // Concurrent cold-start calls share a single JWKS fetch
    const [u1, u2] = await Promise.all([
      verifier.verifyIdToken(validToken),
      verifier.verifyIdToken(validToken),
    ]);
    assert.equal(u1.uid, "user_12345abc");
    assert.equal(u2.uid, "user_12345abc");
    assert.equal(fetchCount, 1);

    // Unknown kid within cooldown does NOT trigger a refresh
    now += 5_000;
    await assertAuthError(verifier.verifyIdToken(unknownToken), 401, "auth/unknown-kid");
    assert.equal(fetchCount, 1);

    // Unknown kid after cooldown triggers one refresh; still absent -> 401
    now += 30_000;
    await assertAuthError(verifier.verifyIdToken(unknownToken), 401, "auth/unknown-kid");
    assert.equal(fetchCount, 2);

    // Key rotation: after cooldown elapses, new key is fetched and accepted
    activeKeys = [primaryKey.publicJwk, rotatedKey.publicJwk];
    now += 35_000;
    const rotatedUser = await verifier.verifyIdToken(unknownToken);
    assert.equal(rotatedUser.uid, "user_12345abc");
    assert.equal(fetchCount, 3);

    // Subsequent call within cache TTL reuses cache without refetching
    now += 10_000;
    await verifier.verifyIdToken(unknownToken);
    assert.equal(fetchCount, 3);

    // After max-age (120s) expires, cache refreshes on next request
    now += 130_000;
    await verifier.verifyIdToken(validToken);
    assert.equal(fetchCount, 4);
  });

  it("fails securely (503) when signing keys are missing or unavailable", async () => {
    let now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);
    const token = await signToken(primaryKey, {}, {}, nowSec);

    // Network error
    const networkFail = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => {
        throw new Error("ECONNRESET");
      },
    });
    await assertAuthError(networkFail.verifyIdToken(token), 503, "auth/keys-unavailable");

    // Non-200 HTTP response
    const httpFail = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => new Response("Unavailable", { status: 500 }),
    });
    await assertAuthError(httpFail.verifyIdToken(token), 503, "auth/keys-unavailable");

    // Empty JWKS array
    const emptyKeys = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([]),
    });
    await assertAuthError(emptyKeys.verifyIdToken(token), 503, "auth/keys-unavailable");

    // Malformed JSON
    const badJson = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => new Response("{not-json", { status: 200 }),
    });
    await assertAuthError(badJson.verifyIdToken(token), 503, "auth/keys-unavailable");

    // JWK containing private key component must be refused
    const privateKeyLeak = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () =>
        makeJwksResponse([{ ...primaryKey.publicJwk, d: "should-never-be-present" }]),
    });
    await assertAuthError(privateKeyLeak.verifyIdToken(token), 503, "auth/keys-unavailable");

    // Expired cache with upstream outage fails closed (never accepts expired cache)
    let failUpstream = false;
    const expiringCache = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      refreshCooldownMs: 30_000,
      fetchImpl: async () => {
        if (failUpstream) throw new Error("upstream down");
        return makeJwksResponse([primaryKey.publicJwk], { cacheControl: "public, max-age=60" });
      },
    });
    const okUser = await expiringCache.verifyIdToken(token);
    assert.equal(okUser.uid, "user_12345abc");
    failUpstream = true;
    now += 120_000;
    await assertAuthError(expiringCache.verifyIdToken(token), 503, "auth/keys-unavailable");
  });

  it("middleware sets req.auth for valid token and blocks missing/invalid/unverified requests", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);
    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });
    const middleware = createRequireVerifiedUser(verifier);

    const runMiddleware = (authHeader?: string) =>
      new Promise<{ status: number; body: any; calledNext: boolean; auth?: any }>((resolve) => {
        let statusCode = 200;
        let calledNext = false;
        const req = { headers: authHeader ? { authorization: authHeader } : {} } as AuthenticatedRequest;
        const res = {
          status(code: number) {
            statusCode = code;
            return this;
          },
          json(payload: any) {
            resolve({ status: statusCode, body: payload, calledNext, auth: req.auth });
            return this;
          },
        } as any;
        middleware(req, res, () => {
          calledNext = true;
          resolve({ status: statusCode, body: null, calledNext, auth: req.auth });
        });
      });

    const missing = await runMiddleware();
    assert.equal(missing.status, 401);
    assert.equal(missing.calledNext, false);

    const unverifiedToken = await signToken(primaryKey, { email_verified: false }, {}, nowSec);
    const unverified = await runMiddleware(`Bearer ${unverifiedToken}`);
    assert.equal(unverified.status, 403);
    assert.equal(unverified.calledNext, false);

    const validToken = await signToken(primaryKey, {}, {}, nowSec);
    const valid = await runMiddleware(`Bearer ${validToken}`);
    assert.equal(valid.calledNext, true);
    assert.equal(valid.auth.uid, "user_12345abc");
    assert.equal(valid.auth.emailVerified, true);
  });

  it("optionalVerifiedUser allows guests without Authorization and validates tokens when sent", async () => {
    const now = 1_700_000_000_000;
    const nowSec = Math.floor(now / 1000);
    const verifier = createFirebaseTokenVerifier({
      projectId: PROJECT_ID,
      nowMs: () => now,
      fetchImpl: async () => makeJwksResponse([primaryKey.publicJwk]),
    });
    const middleware = createOptionalVerifiedUser(verifier);

    const runMiddleware = (authHeader?: string) =>
      new Promise<{ status: number; body: any; calledNext: boolean; auth?: any }>((resolve) => {
        let statusCode = 200;
        let calledNext = false;
        const req = { headers: authHeader ? { authorization: authHeader } : {} } as AuthenticatedRequest;
        const res = {
          status(code: number) {
            statusCode = code;
            return this;
          },
          json(payload: any) {
            resolve({ status: statusCode, body: payload, calledNext, auth: req.auth });
            return this;
          },
        } as any;
        middleware(req, res, () => {
          calledNext = true;
          resolve({ status: statusCode, body: null, calledNext, auth: req.auth });
        });
      });

    // Guest with no header is allowed through with req.auth undefined
    const guest = await runMiddleware();
    assert.equal(guest.calledNext, true);
    assert.equal(guest.auth, undefined);

    // Invalid token is still rejected
    const invalid = await runMiddleware("Bearer not.a.valid.token");
    assert.equal(invalid.status, 401);
    assert.equal(invalid.calledNext, false);

    // Unverified token is still rejected
    const unverifiedToken = await signToken(primaryKey, { email_verified: false }, {}, nowSec);
    const unverified = await runMiddleware(`Bearer ${unverifiedToken}`);
    assert.equal(unverified.status, 403);
    assert.equal(unverified.calledNext, false);

    // Valid verified token attaches req.auth
    const validToken = await signToken(primaryKey, {}, {}, nowSec);
    const valid = await runMiddleware(`Bearer ${validToken}`);
    assert.equal(valid.calledNext, true);
    assert.equal(valid.auth.uid, "user_12345abc");
    assert.equal(valid.auth.emailVerified, true);
  });
});

describe("Server health and protected AI endpoints", () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  });

  it("GET /api/health reports firebase-jwks auth mode without exposing secrets", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.authConfigured, true);
    assert.equal(data.authMode, "firebase-jwks");
    assert.equal(typeof data.aiConfigured, "boolean");
    assert.equal(typeof data.jwksCacheValid, "boolean");
    assert.equal(typeof data.jwksCachedKeys, "number");
  });

  it("protected personal-data AI endpoints reject unauthenticated requests with 401", async () => {
    const protectedEndpoints = ["/api/report-analyze", "/api/insights"];

    for (const ep of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 401, `Expected 401 on ${ep}, got ${res.status}`);
    }
  });

  it("public educational AI endpoints allow guest access with input validation and size caps", async () => {
    const publicEndpoints = [
      "/api/symptoms",
      "/api/medicine",
      "/api/chat",
      "/api/nearby",
    ];

    for (const ep of publicEndpoints) {
      const res = await fetch(`${baseUrl}${ep}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      // Must pass auth as guest and hit Zod validation (400), never 401/403
      assert.equal(res.status, 400, `Expected 400 validation error for guest on ${ep}, got ${res.status}`);
    }

    // Oversized body (>64kb) on public endpoint is rejected with 413
    const oversized = await fetch(`${baseUrl}/api/symptoms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ symptoms: "a".repeat(70_000) }),
    });
    assert.equal(oversized.status, 413);

    // Invalid Bearer token on public endpoint is still rejected with 401
    const badTokenRes = await fetch(`${baseUrl}/api/symptoms`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer invalid-token",
      },
      body: JSON.stringify({ symptoms: "mild headache" }),
    });
    assert.equal(badTokenRes.status, 401);

    // Guest submitting non-null profileContext on /api/symptoms is rejected with 400
    const guestSymptomProfile = await fetch(`${baseUrl}/api/symptoms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        symptoms: "mild headache",
        profileContext: { age: 30, conditions: "asthma" },
      }),
    });
    assert.equal(guestSymptomProfile.status, 400);

    // Guest submitting non-null profileContext on /api/chat is rejected with 400
    const guestChatProfile = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "hello" }] }],
        profileContext: { age: 30, allergies: "penicillin" },
      }),
    });
    assert.equal(guestChatProfile.status, 400);
  });

  it("unknown /api/* routes return 404 without consuming AI rate-limit quotas", async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("ratelimit-limit"), null);
    assert.equal(res.headers.get("ratelimit-remaining"), null);
  });

  it("protected routes decrement rate-limit quota only once per request", async () => {
    const first = await fetch(`${baseUrl}/api/report-analyze`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(first.status, 401);
    const remainingAfterFirst = Number(first.headers.get("ratelimit-remaining"));

    const second = await fetch(`${baseUrl}/api/insights`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(second.status, 401);
    const remainingAfterSecond = Number(second.headers.get("ratelimit-remaining"));

    assert.equal(remainingAfterFirst - remainingAfterSecond, 1);
  });

  it("temporary /api/internal/gemini-diagnostic rejects missing, unset, or wrong tokens with 401", async () => {
    const prevToken = process.env.GEMINI_DIAGNOSTIC_TOKEN;
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_DIAGNOSTIC_TOKEN;
    delete process.env.GEMINI_API_KEY;

    try {
      // Unset GEMINI_DIAGNOSTIC_TOKEN -> 401
      const unsetRes = await fetch(`${baseUrl}/api/internal/gemini-diagnostic`, {
        method: "POST",
      });
      assert.equal(unsetRes.status, 401);

      // Configured token, missing header -> 401
      process.env.GEMINI_DIAGNOSTIC_TOKEN = "test-diagnostic-token-123456";
      const missingRes = await fetch(`${baseUrl}/api/internal/gemini-diagnostic`, {
        method: "POST",
      });
      assert.equal(missingRes.status, 401);

      // Configured token, wrong token -> 401
      const wrongRes = await fetch(`${baseUrl}/api/internal/gemini-diagnostic`, {
        method: "POST",
        headers: { authorization: "Bearer wrong-token-123456" },
      });
      assert.equal(wrongRes.status, 401);

      // Configured valid token without GEMINI_API_KEY -> 503 (proves auth gate passed)
      const validNoKeyRes = await fetch(`${baseUrl}/api/internal/gemini-diagnostic`, {
        method: "POST",
        headers: { authorization: "Bearer test-diagnostic-token-123456" },
      });
      assert.equal(validNoKeyRes.status, 503);
    } finally {
      if (prevToken !== undefined) {
        process.env.GEMINI_DIAGNOSTIC_TOKEN = prevToken;
      } else {
        delete process.env.GEMINI_DIAGNOSTIC_TOKEN;
      }
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });

  it("public AI endpoints return 503 safely when GEMINI_API_KEY is not configured", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const cases = [
        { path: "/api/symptoms", body: { symptoms: "mild headache" } },
        { path: "/api/medicine", body: { medicineName: "paracetamol" } },
        { path: "/api/chat", body: { contents: [{ role: "user", parts: [{ text: "hello" }] }] } },
        { path: "/api/nearby", body: { serviceType: "hospitals", latitude: 19.076, longitude: 72.8777 } },
      ];

      for (const c of cases) {
        const res = await fetch(`${baseUrl}${c.path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(c.body),
        });
        assert.equal(res.status, 503, `Expected 503 on ${c.path} without key, got ${res.status}`);
        const data = await res.json();
        assert.equal(typeof data.error, "string");
      }
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });

  it("extractNearbyPlacesFromResponse parses Google Maps and web grounding chunks safely", () => {
    const mockResponse = {
      candidates: [
        {
          groundingMetadata: {
            groundingChunks: [
              {
                maps: {
                  title: "City Care Hospital",
                  uri: "https://maps.google.com/?cid=123",
                  placeAnswerSources: {
                    reviewSnippets: [
                      { title: "Fast emergency triage" },
                      { review: "Clean rooms and helpful staff" },
                    ],
                  },
                },
              },
              {
                maps: {
                  title: "Duplicate Hospital",
                  uri: "https://maps.google.com/?cid=123",
                },
              },
              {
                maps: {
                  title: "Unsafe Link Clinic",
                  uri: "javascript:alert(1)",
                },
              },
              {
                web: {
                  title: "Community Health Directory",
                  uri: "https://example.org/clinic",
                },
              },
            ],
          },
        },
      ],
    } as any;

    const places = extractNearbyPlacesFromResponse(mockResponse);
    assert.deepEqual(places, [
      {
        uri: "https://maps.google.com/?cid=123",
        title: "City Care Hospital",
        reviewSnippets: ["Fast emergency triage", "Clean rooms and helpful staff"],
      },
      {
        uri: "https://example.org/clinic",
        title: "Community Health Directory",
        reviewSnippets: [],
      },
    ]);
  });
});
