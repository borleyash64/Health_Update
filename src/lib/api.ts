import { auth } from '../firebase';

export const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

/**
 * Explicit allowlist of stateless, general educational AI endpoints that guests
 * may call without signing in. Personal-data AI endpoints (`/api/report-analyze`
 * and `/api/insights`) remain strictly restricted to signed-in, verified users.
 */
export const PUBLIC_GUEST_ENDPOINTS = new Set([
  '/api/symptoms',
  '/api/medicine',
  '/api/chat',
  '/api/nearby',
]);

const DEFAULT_REQUEST_TIMEOUT_MS = 50_000;
const REPORT_REQUEST_TIMEOUT_MS = 75_000;
const WARMUP_TIMEOUT_MS = 15_000;

let backendWarmUpStarted = false;

/**
 * Fires a single lightweight, non-blocking GET /api/health request on app load
 * to wake a sleeping backend (e.g. Render free tier) before the user triggers AI.
 */
export function warmUpBackend(): void {
  if (backendWarmUpStarted) return;
  if (typeof window === 'undefined') return;
  if (import.meta.env.PROD && !API_BASE_URL) return;

  backendWarmUpStarted = true;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), WARMUP_TIMEOUT_MS);

  fetch(buildApiUrl('/api/health'), {
    method: 'GET',
    signal: controller.signal,
  })
    .catch(() => {
      // Non-blocking warm-up: silently ignore network/wake-up errors.
    })
    .finally(() => {
      window.clearTimeout(timer);
    });
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

function normalizeEndpointPath(path: string): string {
  const withSlash = path.startsWith('/') ? path : `/${path}`;
  return withSlash.split('?')[0].replace(/\/+$/, '') || '/';
}

function getTimeoutForPath(normalizedPath: string): number {
  return normalizedPath === '/api/report-analyze'
    ? REPORT_REQUEST_TIMEOUT_MS
    : DEFAULT_REQUEST_TIMEOUT_MS;
}

/**
 * Calls a backend API route.
 * - Protected endpoints require a signed-in, email-verified user and always send a Firebase ID token.
 * - Approved public endpoints allow guest access; when signed in with a verified email, the
 *   Firebase ID token is attached so the backend can grant higher authenticated quotas.
 * - Enforces request timeouts, rejects unexpected HTML responses, and distinguishes
 *   network/CORS/outage errors from authentication failures.
 */
export async function apiPostJson<T = any>(path: string, body: unknown): Promise<T> {
  const normalizedPath = normalizeEndpointPath(path);
  const isPublicEndpoint = PUBLIC_GUEST_ENDPOINTS.has(normalizedPath);

  if (import.meta.env.PROD && !API_BASE_URL) {
    throw new ApiError(
      'Backend API URL is not configured for this deployment. Please set VITE_API_BASE_URL.',
      0
    );
  }

  const currentUser = auth.currentUser;
  let attachToken = false;

  if (!isPublicEndpoint) {
    if (!currentUser) {
      throw new ApiError(
        'Please sign in and verify your email address to use this feature.',
        401
      );
    }
    if (!currentUser.emailVerified) {
      throw new ApiError(
        'Please verify your email address before using this feature.',
        403
      );
    }
    attachToken = true;
  } else if (currentUser && currentUser.emailVerified) {
    attachToken = true;
  }

  let idToken: string | null = null;
  if (attachToken && currentUser) {
    try {
      idToken = await currentUser.getIdToken();
    } catch {
      if (!isPublicEndpoint) {
        throw new ApiError('Your session has expired. Please sign in again.', 401);
      }
      // On public endpoints, fall back gracefully to guest mode if token fetch fails.
      idToken = null;
    }
  }

  const timeoutMs = getTimeoutForPath(normalizedPath);

  const doRequest = async (token: string | null): Promise<Response> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      return await fetch(buildApiUrl(normalizedPath), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await doRequest(idToken);
    // Retry once ONLY on 401 with a refreshed token (never blindly retry expensive AI errors).
    if (res.status === 401 && idToken && currentUser) {
      const refreshed = await currentUser.getIdToken(true).catch(() => null);
      if (refreshed && refreshed !== idToken) {
        res = await doRequest(refreshed);
      }
    }
  } catch (err: unknown) {
    const isAbort =
      (err instanceof DOMException && err.name === 'AbortError') ||
      (err instanceof Error && err.name === 'AbortError');
    if (isAbort) {
      throw new ApiError(
        'The request timed out. The server may be waking up or busy—please try again in a moment.',
        504
      );
    }
    throw new ApiError(
      'Unable to reach the server. Please check your connection, backend availability, or CORS settings and try again.',
      0
    );
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const serverMsg =
      typeof data?.error === 'string' && data.error.trim()
        ? data.error.trim()
        : null;

    if (serverMsg) {
      throw new ApiError(serverMsg, res.status);
    }

    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new ApiError(
        'The AI backend service is temporarily unavailable. Please try again shortly.',
        res.status
      );
    }
    if (res.status === 429) {
      throw new ApiError(
        'Too many requests. Please wait a moment and try again.',
        429
      );
    }
    if (res.status === 401) {
      throw new ApiError('Authentication failed. Please sign in again to continue.', 401);
    }
    if (res.status === 403) {
      // Distinguish non-JSON / CORS blocks from explicit email-verification responses.
      throw new ApiError(
        'Access to the backend API was denied (HTTP 403). Please check CORS configuration or account verification.',
        403
      );
    }
    throw new ApiError(`Request failed (HTTP ${res.status}). Please try again.`, res.status);
  }

  if (!isJson || data === null) {
    throw new ApiError(
      'Received an unexpected non-JSON response from the server. Please verify VITE_API_BASE_URL points to the backend API.',
      res.status
    );
  }

  return data as T;
}

export function getUserFriendlyError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (!msg) return fallback;
  if (msg.startsWith('{')) {
    try {
      const parsed = JSON.parse(msg);
      const raw = String(parsed?.error || '');
      if (raw.includes('PERMISSION_DENIED') || raw.toLowerCase().includes('missing or insufficient permissions')) {
        return 'You do not have permission to save this record. Please verify your email and sign in again.';
      }
      if (raw.includes('unavailable') || raw.includes('offline')) {
        return 'Database is temporarily unavailable. Check your connection and try again.';
      }
      return fallback;
    } catch {
      return fallback;
    }
  }
  return msg;
}
