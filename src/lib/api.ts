import { auth } from '../firebase';

export const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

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

/**
 * Calls a protected backend API route with the signed-in, email-verified user's
 * Firebase ID token in the Authorization header. Never sends client-supplied UIDs.
 */
export async function apiPostJson<T = any>(path: string, body: unknown): Promise<T> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new ApiError(
      'Please sign in and verify your email address to use AI features.',
      401
    );
  }
  if (!currentUser.emailVerified) {
    throw new ApiError(
      'Please verify your email address before using AI features.',
      403
    );
  }

  let idToken: string;
  try {
    idToken = await currentUser.getIdToken();
  } catch {
    throw new ApiError('Your session has expired. Please sign in again.', 401);
  }

  const doRequest = (token: string) =>
    fetch(buildApiUrl(path), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

  let res: Response;
  try {
    res = await doRequest(idToken);
    // Retry once with a force-refreshed token if the server reports an expired token.
    if (res.status === 401) {
      const refreshed = await currentUser.getIdToken(true).catch(() => null);
      if (refreshed && refreshed !== idToken) {
        res = await doRequest(refreshed);
      }
    }
  } catch {
    throw new ApiError(
      'Unable to reach the server. Please check your internet connection and try again.',
      0
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => null)
    : null;

  if (!res.ok) {
    const serverMsg =
      typeof data?.error === 'string' && data.error.trim()
        ? data.error.trim()
        : res.status === 401
          ? 'Please sign in again to continue.'
          : res.status === 403
            ? 'Please verify your email address to use AI features.'
            : res.status === 429
              ? 'Too many requests. Please wait a moment and try again.'
              : 'Request failed. Please try again.';
    throw new ApiError(serverMsg, res.status);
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
