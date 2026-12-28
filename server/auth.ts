import { applicationDefault, cert, getApps, initializeApp, App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { NextFunction, Request, Response } from "express";

export const DEFAULT_FIREBASE_PROJECT_ID = "horizontal-abacus-p3zd3";

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedUser;
}

let adminApp: App | null = null;
let adminInitAttempted = false;
let adminInitError: string | null = null;

function getExpectedProjectId(): string {
  return process.env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_FIREBASE_PROJECT_ID;
}

/**
 * Initializes Firebase Admin SDK using server-only credentials.
 * Never reads or accepts credentials from the frontend.
 */
export function initFirebaseAdmin(): boolean {
  if (adminApp) return true;
  if (adminInitAttempted) return false;
  adminInitAttempted = true;

  const projectId = getExpectedProjectId();

  try {
    const existing = getApps();
    if (existing.length > 0) {
      adminApp = existing[0];
      return true;
    }

    const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (rawServiceAccount) {
      const parsed = JSON.parse(rawServiceAccount) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };

      if (!parsed.client_email || !parsed.private_key) {
        adminInitError = "FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.";
        console.error("[auth]", adminInitError);
        return false;
      }

      if (parsed.project_id && parsed.project_id !== projectId) {
        adminInitError = `Service account project_id (${parsed.project_id}) does not match FIREBASE_PROJECT_ID (${projectId}).`;
        console.error("[auth]", adminInitError);
        return false;
      }

      adminApp = initializeApp({
        credential: cert({
          projectId,
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key.replace(/\\n/g, "\n"),
        }),
        projectId,
      });
      return true;
    }

    // Fallback: Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS or GCP runtime)
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
      adminApp = initializeApp({
        credential: applicationDefault(),
        projectId,
      });
      return true;
    }

    adminInitError =
      "Firebase Admin credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS on the backend.";
    console.error("[auth]", adminInitError);
    return false;
  } catch (err) {
    adminInitError = "Failed to initialize Firebase Admin SDK. Check backend service account configuration.";
    console.error("[auth]", adminInitError, err instanceof Error ? err.message : err);
    return false;
  }
}

export function isFirebaseAdminConfigured(): boolean {
  if (!adminInitAttempted) {
    initFirebaseAdmin();
  }
  return Boolean(adminApp);
}

/**
 * Verifies the Firebase ID token from Authorization: Bearer <token>, checks revocation,
 * and requires email_verified === true. Never trusts any UID supplied in request body/query/params.
 */
export async function requireVerifiedUser(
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
  if (!idToken || idToken.length > 8192) {
    return res.status(401).json({
      error: "Invalid authentication token. Please sign in again.",
    });
  }

  if (!initFirebaseAdmin() || !adminApp) {
    return res.status(503).json({
      error: "Authentication service is not configured on the server.",
    });
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(idToken, true);

    if (decoded.email_verified !== true) {
      return res.status(403).json({
        error: "Email verification required. Please verify your email address to use AI features.",
      });
    }

    req.auth = {
      uid: decoded.uid,
      email: typeof decoded.email === "string" ? decoded.email : "",
      emailVerified: true,
    };
    return next();
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || "";
    if (code === "auth/id-token-expired") {
      return res.status(401).json({
        error: "Your session has expired. Please sign in again.",
      });
    }
    if (code === "auth/id-token-revoked") {
      return res.status(401).json({
        error: "Your session is no longer valid. Please sign in again.",
      });
    }
    console.warn("[auth] Token verification rejected:", code || "invalid-token");
    return res.status(401).json({
      error: "Invalid authentication token. Please sign in again.",
    });
  }
}
