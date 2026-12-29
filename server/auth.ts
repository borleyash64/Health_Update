import { importJWK, jwtVerify, type JWK } from "jose";
import type { NextFunction, Request, Response } from "express";

export const DEFAULT_FIREBASE_PROJECT_ID = "horizontal-abacus-p3zd3";
export const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

const PROJECT_ID_RE = /^[a-z][a-z0-9-]{4,29}$/;
const BASE64URL_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;
const CONTROL_OR_WS_RE = /[\u0000-\u001F\u007F\s]/;

const REQUIRED_ALGORITHM = "RS256";
const MAX_ID_TOKEN_LENGTH = 8192;
const MAX_HEADER_SEGMENT_LENGTH = 4096;
const MAX_SUBJECT_LENGTH = 128;
const MAX_KID_LENGTH = 256;
const MAX_JWKS_BYTES = 64 * 1024;

const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour fallback
const MIN_CACHE_TTL_MS = 60 * 1000; // 1 minute floor
const MAX_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hour ceiling
const DEFAULT_REFRESH_COOLDOWN_MS = 30 * 1000; // 30s cooldown on forced refresh
const DEFAULT_FETCH_TIMEOUT_MS = 5 * 1000; // 5s upstream timeout
const DEFAULT_CLOCK_SKEW_SEC = 5; // Small drift allowance for iat / auth_time / nbf

type ImportedPublicKey = Awaited<ReturnType<typeof importJWK>>;

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedUser;
}

export interface AuthConfigStatus {
  configured: boolean;
  mode: "firebase-jwks";
  projectId: string;
  jwksCachedKeys: number;
  jwksCacheValid: boolean;
}

export interface FirebaseTokenVerifierOptions {
  projectId?: string;
  jwksUrl?: string;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  refreshCooldownMs?: number;
  fetchTimeoutMs?: number;
  clockSkewSec?: number;
  allowInsecureJwksUrl?: boolean;
}

export interface FirebaseTokenVerifier {
  verifyIdToken: (idToken: string) => Promise<AuthenticatedUser>;
  warmUp: () => Promise<boolean>;
  getStatus: () => AuthConfigStatus;
}

export class AuthVerificationError extends Error {
  readonly status: number;
  readonly code: string;
  readonly publicMessage: string;

  constructor(status: number, code: string, publicMessage: string, internalMessage?: string) {
    super(internalMessage || publicMessage);
    this.name = "AuthVerificationError";
    this.status = status;
    this.code = code;
    this.publicMessage = publicMessage;
  }
}

interface JwksCacheState {
  keys: Map<string, ImportedPublicKey>;
  expiresAt: number;
  fetchedAt: number;
}

interface ParsedProtectedHeader {
  alg: string;
  kid: string;
}

function getExpectedProjectId(): string {
  return process.env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_FIREBASE_PROJECT_ID;
}

function isValidProjectId(projectId: string): boolean {
  return PROJECT_ID_RE.test(projectId);
}

function isAllowedJwksUrl(urlString: string, allowInsecure: boolean): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol === "https:") return true;
    return allowInsecure && parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function parseCacheControlMaxAgeMs(headerValue: string | null): number {
  if (!headerValue) return DEFAULT_CACHE_TTL_MS;
  const lower = headerValue.toLowerCase();
  if (lower.includes("no-store") || lower.includes("no-cache")) {
    return MIN_CACHE_TTL_MS;
  }
  const match = lower.match(/(?:^|,|\s)max-age\s*=\s*"?(\d+)"?/);
  if (!match) return DEFAULT_CACHE_TTL_MS;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds < 0) return DEFAULT_CACHE_TTL_MS;
  return Math.min(MAX_CACHE_TTL_MS, Math.max(MIN_CACHE_TTL_MS, seconds * 1000));
}

function decodeProtectedHeaderStrict(idToken: string): ParsedProtectedHeader {
  if (typeof idToken !== "string" || !idToken || idToken.length > MAX_ID_TOKEN_LENGTH) {
    throw new AuthVerificationError(
      401,
      "auth/invalid-token",
      "Invalid authentication token. Please sign in again."
    );
  }

  const parts = idToken.split(".");
  if (parts.length !== 3 || parts.some((p) => !p || !BASE64URL_SEGMENT_RE.test(p))) {
    throw new AuthVerificationError(
      401,
      "auth/invalid-token",
      "Invalid authentication token. Please sign in again."
    );
  }

  const headerSegment = parts[0];
  if (headerSegment.length > MAX_HEADER_SEGMENT_LENGTH) {
    throw new AuthVerificationError(
      401,
      "auth/invalid-token",
      "Invalid authentication token. Please sign in again."
    );
  }

  let parsed: unknown;
  try {
    const json = Buffer.from(headerSegment, "base64url").toString("utf8");
    parsed = JSON.parse(json);
  } catch {
    throw new AuthVerificationError(
      401,
      "auth/invalid-token",
      "Invalid authentication token. Please sign in again."
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AuthVerificationError(
      401,
      "auth/invalid-token",
      "Invalid authentication token. Please sign in again."
    );
  }

  const header = parsed as Record<string, unknown>;

  if (header.alg !== REQUIRED_ALGORITHM) {
    throw new AuthVerificationError(
      401,
      "auth/invalid-algorithm",
      "Invalid authentication token. Please sign in again."
    );
  }

  if (
    typeof header.kid !== "string" ||
    header.kid.length === 0 ||
    header.kid.length > MAX_KID_LENGTH ||
    header.kid !== header.kid.trim() ||
    CONTROL_OR_WS_RE.test(header.kid)
  ) {
    throw new AuthVerificationError(
      401,
      "auth/missing-kid",
      "Invalid authentication token. Please sign in again."
    );
  }

  return {
    alg: REQUIRED_ALGORITHM,
    kid: header.kid,
  };
}

function isValidPublicRsaJwk(entry: unknown): entry is JWK & { kid: string; kty: "RSA"; n: string; e: string } {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  const obj = entry as Record<string, unknown>;

  // Refuse private key material if ever encountered
  if ("d" in obj || "p" in obj || "q" in obj || "dp" in obj || "dq" in obj || "qi" in obj) {
    return false;
  }
  if (obj.kty !== "RSA") return false;
  if (
    typeof obj.kid !== "string" ||
    obj.kid.length === 0 ||
    obj.kid.length > MAX_KID_LENGTH ||
    obj.kid !== obj.kid.trim()
  ) {
    return false;
  }
  if (obj.use !== undefined && obj.use !== "sig") return false;
  if (obj.alg !== undefined && obj.alg !== REQUIRED_ALGORITHM) return false;
  if (typeof obj.n !== "string" || obj.n.length === 0) return false;
  if (typeof obj.e !== "string" || obj.e.length === 0) return false;

  return true;
}

function isValidNumericTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Creates a stateless Firebase ID token verifier backed by Google's official
 * public JWKS endpoint and the `jose` library (no service account required).
 *
 * Trade-off note: Without Firebase Admin SDK / service account credentials,
 * token verification cannot query Firebase Auth's revocation endpoint
 * (`tokensValidAfterTime`). Firebase ID tokens expire after 1 hour.
 */
export function createFirebaseTokenVerifier(
  options: FirebaseTokenVerifierOptions = {}
): FirebaseTokenVerifier {
  const projectId = (options.projectId ?? getExpectedProjectId()).trim();
  const jwksUrl = (options.jwksUrl ?? FIREBASE_JWKS_URL).trim();
  const fetchImpl = options.fetchImpl ?? fetch;
  const nowMs = options.nowMs ?? Date.now;
  const refreshCooldownMs = options.refreshCooldownMs ?? DEFAULT_REFRESH_COOLDOWN_MS;
  const fetchTimeoutMs = options.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const clockSkewSec = options.clockSkewSec ?? DEFAULT_CLOCK_SKEW_SEC;
  const allowInsecureJwksUrl = options.allowInsecureJwksUrl ?? false;

  const configured =
    isValidProjectId(projectId) && isAllowedJwksUrl(jwksUrl, allowInsecureJwksUrl);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const expectedAudience = projectId;

  let cache: JwksCacheState | null = null;
  let lastAttemptAt = 0;
  let inFlightRefresh: Promise<JwksCacheState> | null = null;

  function isCacheValid(now: number): boolean {
    return Boolean(cache && cache.keys.size > 0 && now < cache.expiresAt);
  }

  async function refreshJwks(): Promise<JwksCacheState> {
    if (inFlightRefresh) {
      return inFlightRefresh;
    }

    lastAttemptAt = nowMs();

    const task = (async (): Promise<JwksCacheState> => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), fetchTimeoutMs);

      try {
        const response = await fetchImpl(jwksUrl, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`JWKS HTTP ${response.status}`);
        }

        const contentLengthHeader = response.headers.get("content-length");
        if (contentLengthHeader) {
          const declaredLen = Number(contentLengthHeader);
          if (Number.isFinite(declaredLen) && declaredLen > MAX_JWKS_BYTES) {
            throw new Error("JWKS payload exceeded maximum allowed size.");
          }
        }

        const rawText = await response.text();
        if (Buffer.byteLength(rawText, "utf8") > MAX_JWKS_BYTES) {
          throw new Error("JWKS payload exceeded maximum allowed size.");
        }

        const parsed = JSON.parse(rawText) as { keys?: unknown };
        if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.keys)) {
          throw new Error("JWKS response is missing a valid keys array.");
        }

        const importedKeys = new Map<string, ImportedPublicKey>();
        for (const entry of parsed.keys) {
          if (!isValidPublicRsaJwk(entry)) continue;
          const publicKey = await importJWK(
            { kty: "RSA", n: entry.n, e: entry.e, kid: entry.kid, alg: REQUIRED_ALGORITHM, use: "sig" },
            REQUIRED_ALGORITHM
          );
          importedKeys.set(entry.kid, publicKey);
        }

        if (importedKeys.size === 0) {
          throw new Error("JWKS response contained no usable RS256 signing keys.");
        }

        const fetchedAt = nowMs();
        const ttlMs = parseCacheControlMaxAgeMs(response.headers.get("cache-control"));
        const nextState: JwksCacheState = {
          keys: importedKeys,
          fetchedAt,
          expiresAt: fetchedAt + ttlMs,
        };
        cache = nextState;
        return nextState;
      } catch (err) {
        const detail = err instanceof Error ? err.message : "unknown-error";
        throw new AuthVerificationError(
          503,
          "auth/keys-unavailable",
          "Authentication service is temporarily unavailable. Please try again shortly.",
          `Failed to fetch Firebase signing keys: ${detail}`
        );
      } finally {
        clearTimeout(timeoutId);
      }
    })();

    inFlightRefresh = task.finally(() => {
      inFlightRefresh = null;
    });

    return inFlightRefresh;
  }

  async function resolvePublicKey(kid: string): Promise<ImportedPublicKey> {
    const now = nowMs();

    // 1. Ensure we have a valid (unexpired) JWKS cache
    if (!isCacheValid(now)) {
      if (inFlightRefresh) {
        await inFlightRefresh;
      } else {
        const canAttempt = lastAttemptAt === 0 || now - lastAttemptAt >= refreshCooldownMs;
        if (!canAttempt) {
          throw new AuthVerificationError(
            503,
            "auth/keys-unavailable",
            "Authentication service is temporarily unavailable. Please try again shortly.",
            "JWKS cache unavailable and refresh cooldown active."
          );
        }
        await refreshJwks();
      }
    }

    const activeCache = cache;
    if (!activeCache || activeCache.keys.size === 0) {
      throw new AuthVerificationError(
        503,
        "auth/keys-unavailable",
        "Authentication service is temporarily unavailable. Please try again shortly."
      );
    }

    const cachedKey = activeCache.keys.get(kid);
    if (cachedKey) {
      return cachedKey;
    }

    // 2. Unknown kid: join any in-flight refresh, or trigger a controlled, cooldown-gated refresh
    // to support key rotation without allowing attackers to spam Google's JWKS endpoint.
    if (inFlightRefresh) {
      const refreshed = await inFlightRefresh;
      const rotatedKey = refreshed.keys.get(kid);
      if (rotatedKey) {
        return rotatedKey;
      }
    } else if (nowMs() - lastAttemptAt >= refreshCooldownMs) {
      const refreshed = await refreshJwks();
      const rotatedKey = refreshed.keys.get(kid);
      if (rotatedKey) {
        return rotatedKey;
      }
    }

    throw new AuthVerificationError(
      401,
      "auth/unknown-kid",
      "Invalid authentication token. Please sign in again."
    );
  }

  async function verifyIdToken(idToken: string): Promise<AuthenticatedUser> {
    if (!configured) {
      throw new AuthVerificationError(
        503,
        "auth/not-configured",
        "Authentication service is not configured on the server."
      );
    }

    // Strict header validation (RS256 + non-empty kid) before any key lookup or crypto
    const header = decodeProtectedHeaderStrict(idToken);
    const publicKey = await resolvePublicKey(header.kid);

    const verificationTimeMs = nowMs();
    const nowSec = Math.floor(verificationTimeMs / 1000);

    let verifiedPayload: Record<string, unknown>;
    let verifiedHeader: Record<string, unknown>;

    try {
      const result = await jwtVerify(idToken, publicKey, {
        algorithms: [REQUIRED_ALGORITHM],
        issuer: expectedIssuer,
        audience: expectedAudience,
        currentDate: new Date(verificationTimeMs),
        // Enforce strict exp/nbf checks here; small drift allowance is applied below to iat/auth_time.
        clockTolerance: 0,
      });
      verifiedPayload = result.payload as Record<string, unknown>;
      verifiedHeader = result.protectedHeader as unknown as Record<string, unknown>;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || "";
      if (code === "ERR_JWT_EXPIRED") {
        throw new AuthVerificationError(
          401,
          "auth/id-token-expired",
          "Your session has expired. Please sign in again."
        );
      }
      throw new AuthVerificationError(
        401,
        "auth/invalid-token",
        "Invalid authentication token. Please sign in again.",
        code || "jwt-verify-failed"
      );
    }

    // Defense-in-depth header re-validation
    if (verifiedHeader.alg !== REQUIRED_ALGORITHM || verifiedHeader.kid !== header.kid) {
      throw new AuthVerificationError(
        401,
        "auth/invalid-token",
        "Invalid authentication token. Please sign in again."
      );
    }

    // Strict exact issuer & string audience checks (prevents array audience spoofing)
    if (verifiedPayload.iss !== expectedIssuer) {
      throw new AuthVerificationError(
        401,
        "auth/invalid-issuer",
        "Invalid authentication token. Please sign in again."
      );
    }

    if (verifiedPayload.aud !== expectedAudience) {
      throw new AuthVerificationError(
        401,
        "auth/invalid-audience",
        "Invalid authentication token. Please sign in again."
      );
    }

    // Strict expiration check (must be present, positive finite number, strictly in the future)
    if (!isValidNumericTimestamp(verifiedPayload.exp) || verifiedPayload.exp <= nowSec) {
      throw new AuthVerificationError(
        401,
        "auth/id-token-expired",
        "Your session has expired. Please sign in again."
      );
    }

    // Strict issued-at (iat) check (must be present, positive finite number, in the past)
    if (
      !isValidNumericTimestamp(verifiedPayload.iat) ||
      verifiedPayload.iat > nowSec + clockSkewSec ||
      verifiedPayload.iat > verifiedPayload.exp
    ) {
      throw new AuthVerificationError(
        401,
        "auth/invalid-iat",
        "Invalid authentication token. Please sign in again."
      );
    }

    // Strict authentication time (auth_time) check (must be present, positive finite number, in the past)
    if (
      !isValidNumericTimestamp(verifiedPayload.auth_time) ||
      verifiedPayload.auth_time > nowSec + clockSkewSec ||
      verifiedPayload.auth_time > verifiedPayload.exp
    ) {
      throw new AuthVerificationError(
        401,
        "auth/invalid-auth-time",
        "Invalid authentication token. Please sign in again."
      );
    }

    // Optional nbf validation if present
    if (verifiedPayload.nbf !== undefined) {
      if (
        !isValidNumericTimestamp(verifiedPayload.nbf) ||
        verifiedPayload.nbf > nowSec + clockSkewSec
      ) {
        throw new AuthVerificationError(
          401,
          "auth/invalid-nbf",
          "Invalid authentication token. Please sign in again."
        );
      }
    }

    // Strict subject / UID check
    const sub = verifiedPayload.sub;
    if (
      typeof sub !== "string" ||
      sub.length === 0 ||
      sub.length > MAX_SUBJECT_LENGTH ||
      sub !== sub.trim() ||
      CONTROL_OR_WS_RE.test(sub)
    ) {
      throw new AuthVerificationError(
        401,
        "auth/invalid-subject",
        "Invalid authentication token. Please sign in again."
      );
    }

    if (verifiedPayload.user_id !== undefined && verifiedPayload.user_id !== sub) {
      throw new AuthVerificationError(
        401,
        "auth/invalid-subject",
        "Invalid authentication token. Please sign in again."
      );
    }

    // Strict boolean email verification check
    if (verifiedPayload.email_verified !== true) {
      throw new AuthVerificationError(
        403,
        "auth/email-not-verified",
        "Email verification required. Please verify your email address to use AI features."
      );
    }

    return {
      uid: sub,
      email: typeof verifiedPayload.email === "string" ? verifiedPayload.email : "",
      emailVerified: true,
    };
  }

  async function warmUp(): Promise<boolean> {
    if (!configured) return false;
    try {
      await refreshJwks();
      return true;
    } catch (err) {
      console.warn(
        "[auth] Initial JWKS warm-up failed; requests will retry when needed:",
        err instanceof Error ? err.message : "unknown-error"
      );
      return false;
    }
  }

  function getStatus(): AuthConfigStatus {
    const valid = isCacheValid(nowMs());
    return {
      configured,
      mode: "firebase-jwks",
      projectId,
      jwksCachedKeys: valid && cache ? cache.keys.size : 0,
      jwksCacheValid: valid,
    };
  }

  return {
    verifyIdToken,
    warmUp,
    getStatus,
  };
}

let defaultVerifier: FirebaseTokenVerifier | null = null;

function getDefaultVerifier(): FirebaseTokenVerifier {
  if (!defaultVerifier) {
    defaultVerifier = createFirebaseTokenVerifier();
  }
  return defaultVerifier;
}

export function getAuthConfigStatus(): AuthConfigStatus {
  return getDefaultVerifier().getStatus();
}

export function isAuthConfigured(): boolean {
  return getDefaultVerifier().getStatus().configured;
}

export async function warmUpAuthKeys(): Promise<boolean> {
  return getDefaultVerifier().warmUp();
}

/**
 * Verifies the Firebase ID token from Authorization: Bearer <token> using
 * Google's official public RS256 signing keys (JWKS) and requires
 * `email_verified === true`. Never trusts any UID supplied in request body/query/params.
 */
export function createRequireVerifiedUser(verifier: FirebaseTokenVerifier) {
  return async function requireVerifiedUserMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        error: "Authentication required. Please sign in to use AI features.",
      });
    }

    const idToken = authHeader.slice("Bearer ".length).trim();
    if (!idToken || idToken.length > MAX_ID_TOKEN_LENGTH) {
      return res.status(401).json({
        error: "Invalid authentication token. Please sign in again.",
      });
    }

    try {
      req.auth = await verifier.verifyIdToken(idToken);
      return next();
    } catch (err: unknown) {
      if (err instanceof AuthVerificationError) {
        if (err.status >= 500) {
          console.error("[auth]", err.code, err.message);
        } else if (err.code !== "auth/email-not-verified") {
          console.warn("[auth] Token verification rejected:", err.code);
        }
        return res.status(err.status).json({ error: err.publicMessage });
      }
      console.error("[auth] Unexpected token verification failure.");
      return res.status(401).json({
        error: "Invalid authentication token. Please sign in again.",
      });
    }
  };
}

export async function requireVerifiedUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  return createRequireVerifiedUser(getDefaultVerifier())(req, res, next);
}

/**
 * Optional auth middleware for approved public AI endpoints.
 * - If no Authorization header is sent, allows the request as a guest (`req.auth` remains undefined).
 * - If an Authorization header IS sent, strictly verifies it as a verified Firebase ID token
 *   so invalid/expired/unverified tokens are never silently accepted.
 */
export function createOptionalVerifiedUser(verifier: FirebaseTokenVerifier) {
  const strict = createRequireVerifiedUser(verifier);
  return async function optionalVerifiedUserMiddleware(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.trim()) {
      req.auth = undefined;
      return next();
    }
    return strict(req, res, next);
  };
}

export async function optionalVerifiedUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  return createOptionalVerifiedUser(getDefaultVerifier())(req, res, next);
}
