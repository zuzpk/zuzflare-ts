import {
  FLARE_APP_ID,
  FLARE_INTERNAL_SERVER_URL,
  FLARE_SERVER_API_KEY,
} from "@/app/api/flare-server-config";
import { AUTH_USER_HEADER, SESS_NAME } from "@/config";
import { AuthUser, User } from "@/types";
import { AuthConfigResponse, FlareAuthSession } from "@zuzjs/flare";
import { cookies, headers } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

type CookieSourceRequest = Pick<NextRequest, "headers"> & { url?: string };
type UserSession = { session: FlareAuthSession; refreshed: string[] } | null;
type AuthOptions = { allowRefresh?: boolean };

// Deduplicate concurrent server-side refresh calls sharing the same refresh token
// so parallel requests (e.g. page + API + prefetch) never trigger Flare token-reuse revocation.
const inFlightRefreshes = new Map<string, Promise<FlareAuthSession | null>>();
const recentRefreshes = new Map<string, { session: FlareAuthSession; expiresAt: number }>();
const REFRESH_CACHE_TTL_MS = 5_000;

type VerifiedMe = {
  uid: string;
  email: string | null;
  emailVerified?: boolean;
  provider?: string;
};

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseCookieHeader(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const pair of header.split(";")) {
    const part = pair.trim();
    if (!part) continue;
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = safeDecodeURIComponent(part.slice(0, idx).trim());
    const value = safeDecodeURIComponent(part.slice(idx + 1).trim());
    out[key] = value;
  }
  return out;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = String(token || "").split(".");
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, "=");
    const payload = Buffer.from(padded, "base64").toString("utf8");
    return JSON.parse(payload) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isSecureRequest(request?: CookieSourceRequest): boolean {
  if (request?.url) {
    try {
      const parsed = new URL(request.url);
      const isLocal =
        parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "[::1]";
      return parsed.protocol === "https:" && !isLocal;
    } catch {
      // Fall through to environment heuristic.
    }
  }
  return process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL_URL);
}

function buildRefreshedCookies(
  cooko: { accessTokenName: string; refreshTokenName: string },
  refreshed: FlareAuthSession,
  request?: CookieSourceRequest
): string[] {
  const secureAttr = isSecureRequest(request) ? "; Secure" : "";
  const list = [
    `${cooko.accessTokenName}=${encodeURIComponent(refreshed.accessToken)}; Max-Age=86400; Path=/; HttpOnly; SameSite=Lax${secureAttr}`,
  ];
  // Flare rotates the refresh token on every refresh — re-issue the
  // rotated RT cookie or the browser's RT cookie goes stale and the
  // next refresh revokes the session (token-reuse detection).
  if (refreshed.refreshToken) {
    list.push(
      `${cooko.refreshTokenName}=${encodeURIComponent(refreshed.refreshToken)}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax${secureAttr}`
    );
  }
  return list;
}

async function verifyAccessTokenServer(accessToken: string): Promise<VerifiedMe | null> {
  const url = new URL("/auth/me", FLARE_INTERNAL_SERVER_URL);
  url.searchParams.set("appId", FLARE_APP_ID);
  if (FLARE_SERVER_API_KEY) {
    url.searchParams.set("apiKey", FLARE_SERVER_API_KEY);
  }

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(FLARE_SERVER_API_KEY ? { "x-flare-api-key": FLARE_SERVER_API_KEY } : {}),
      },
      cache: "no-store",
    });
  } catch {
    return null;
  }

  if (!res.ok) {
    return null;
  }

  const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!payload) return null;

  const rawUid = payload.id ?? payload.uid;
  const uid = typeof rawUid === "string" && rawUid.length > 0 && rawUid !== "-" ? rawUid : null;
  if (!uid) return null;

  const decoded = decodeJwtPayload(accessToken) || {};
  return {
    uid,
    email: typeof payload.email === "string" ? payload.email : null,
    emailVerified:
      typeof payload.email_verified === "boolean"
        ? payload.email_verified
        : typeof payload.emailVerified === "boolean"
          ? payload.emailVerified
          : undefined,
    provider:
      typeof payload.provider === "string"
        ? payload.provider
        : typeof decoded.provider === "string"
          ? decoded.provider
          : undefined,
  };
}

async function refreshAuthSessionServer(
  refreshToken: string,
  bfp?: string | null
): Promise<FlareAuthSession | null> {
  const now = Date.now();
  const cached = recentRefreshes.get(refreshToken);
  if (cached && cached.expiresAt > now) {
    return cached.session;
  }
  if (cached) {
    recentRefreshes.delete(refreshToken);
  }

  const existing = inFlightRefreshes.get(refreshToken);
  if (existing) {
    return existing;
  }

  // Keep server auth refresh request-scoped. Calling the shared browser/client
  // singleton here can retain auth state in process memory across requests.
  const task = (async (): Promise<FlareAuthSession | null> => {
    const url = new URL("/auth/refresh", FLARE_INTERNAL_SERVER_URL);
    url.searchParams.set("appId", FLARE_APP_ID);
    if (FLARE_SERVER_API_KEY) {
      url.searchParams.set("apiKey", FLARE_SERVER_API_KEY);
    }

    let res: Response;
    try {
      res = await fetch(url.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(FLARE_SERVER_API_KEY ? { "x-flare-api-key": FLARE_SERVER_API_KEY } : {}),
        },
        body: JSON.stringify({
          appId: FLARE_APP_ID,
          refresh_token: refreshToken,
          ...(bfp ? { bfp } : {}),
        }),
        cache: "no-store",
      });
    } catch {
      return null;
    }

    if (!res.ok) {
      return null;
    }

    const payload = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const accessToken = typeof payload?.access_token === "string" ? payload.access_token : null;
    if (!accessToken) {
      return null;
    }

    const decoded = decodeJwtPayload(accessToken) || {};
    const uid =
      (typeof decoded.uid === "string" && decoded.uid && decoded.uid !== "-" && decoded.uid) ||
      (typeof decoded.sub === "string" && decoded.sub && decoded.sub !== "-" && decoded.sub) ||
      null;

    if (!uid) {
      return null;
    }

    const session = {
      uid,
      accessToken,
      refreshToken: (typeof payload?.refresh_token === "string" && payload.refresh_token) || refreshToken,
      provider: typeof decoded.provider === "string" ? decoded.provider : undefined,
      email: typeof decoded.email === "string" ? decoded.email : null,
      emailVerified: typeof decoded.emailVerified === "boolean" ? decoded.emailVerified : undefined,
    } as FlareAuthSession;

    recentRefreshes.set(refreshToken, {
      session,
      expiresAt: Date.now() + REFRESH_CACHE_TTL_MS,
    });

    if (recentRefreshes.size > 100) {
      const cutoff = Date.now();
      for (const [k, v] of recentRefreshes.entries()) {
        if (v.expiresAt <= cutoff) recentRefreshes.delete(k);
      }
    }

    return session;
  })();

  inFlightRefreshes.set(refreshToken, task);
  try {
    return await task;
  } finally {
    inFlightRefreshes.delete(refreshToken);
  }
}

export async function getCookies(request?: CookieSourceRequest): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
  csrfToken: string | null;
  bfp: string | null;
  accessTokenName: string;
  refreshTokenName: string;
  csrfTokenName: string;
  bfpCookieName: string;
}> {
  const reqCookies = request
    ? parseCookieHeader(request.headers.get("cookie") ?? "")
    : null;
  const cooko = request ? null : await cookies();
  const confValue = reqCookies ? reqCookies[SESS_NAME] : cooko?.get(SESS_NAME)?.value;

  let accessTokenName = `__flare_at_${FLARE_APP_ID}`;
  let refreshTokenName = `__flare_rt_${FLARE_APP_ID}`;
  let csrfTokenName = `__flare_csrf_${FLARE_APP_ID}`;
  const bfpCookieName = `__flare_bfp_${FLARE_APP_ID}`;

  if (confValue) {
    try {
      const co = JSON.parse(confValue) as Record<string, unknown>;
      if (typeof co?.accessTokenName === "string" && co.accessTokenName) {
        accessTokenName = co.accessTokenName;
      }
      if (typeof co?.refreshTokenName === "string" && co.refreshTokenName) {
        refreshTokenName = co.refreshTokenName;
      }
      if (typeof co?.csrfTokenName === "string" && co.csrfTokenName) {
        csrfTokenName = co.csrfTokenName;
      }
    } catch {
      // Keep defaults when session cookie payload is malformed.
    }
  }

  const readCookie = (name: string): string | null =>
    reqCookies ? (reqCookies[name] ?? null) : (cooko?.get(name)?.value || null);

  return {
    accessToken: readCookie(accessTokenName) ?? readCookie(`__flare_access_${FLARE_APP_ID}`),
    refreshToken: readCookie(refreshTokenName) ?? readCookie(`__flare_refresh_${FLARE_APP_ID}`),
    csrfToken: readCookie(csrfTokenName),
    bfp: readCookie(bfpCookieName),
    accessTokenName,
    refreshTokenName,
    csrfTokenName,
    bfpCookieName,
  };
}

export async function getCurrentUser(
  request?: CookieSourceRequest,
  options?: AuthOptions
): Promise<UserSession> {
  const cooko = await getCookies(request);
  const allowRefresh = options?.allowRefresh !== false;

  if (!cooko.refreshToken) {
    return null;
  }

  if (cooko.accessToken) {
    const decoded = decodeJwtPayload(cooko.accessToken);
    const expSec = Number(decoded?.exp);
    const nowSec = Math.floor(Date.now() / 1000);
    const isLocallyExpired = !Number.isFinite(expSec) || expSec <= nowSec;

    if (!isLocallyExpired) {
      const verified = await verifyAccessTokenServer(cooko.accessToken);
      if (verified) {
        return {
          refreshed: [],
          session: {
            uid: verified.uid,
            accessToken: cooko.accessToken,
            refreshToken: cooko.refreshToken,
            provider: verified.provider,
            email: verified.email,
            emailVerified: verified.emailVerified,
          },
        };
      }
    }
  }

  if (!allowRefresh) {
    return null;
  }

  // Missing, expired, or rejected access token — attempt server-side refresh.
  const refreshed = await refreshAuthSessionServer(cooko.refreshToken, cooko.bfp);
  if (refreshed?.uid && refreshed?.accessToken) {
    return {
      session: refreshed,
      refreshed: buildRefreshedCookies(cooko, refreshed, request),
    };
  }

  // Never fall back to an unverified or expired access token.
  return null;
}

export async function requireUser(
  request?: CookieSourceRequest,
  options?: AuthOptions
): Promise<{ hasSession: true; user: NonNullable<UserSession> } | { hasSession: false; response: NextResponse }> {
  const user = await getCurrentUser(request, options);

  if (!user?.session.uid || !user?.session.accessToken) {
    return {
      hasSession: false,
      response: NextResponse.json(
        { error: "oauth", message: "That was nice. But you need to Sign in" },
        { status: 401 }
      ),
    };
  }
  return { hasSession: true, user };
}

export const fetchCurrentUser = async (): Promise<AuthUser> => {
  const headerStore = await headers();
  const authUserHeader = headerStore.get(AUTH_USER_HEADER);

  if (!authUserHeader) {
    return {
      loading: false,
      id: null,
      name: undefined,
      email: undefined,
      provider: undefined,
    };
  }

  try {
    const authUser = JSON.parse(decodeURIComponent(authUserHeader)) as Partial<User> & {
      uid?: string | null;
      provider?: string;
    };
    const uid = authUser.uid ?? authUser.id ?? null;

    return {
      loading: false,
      uid,
      id: uid,
      name: authUser.name,
      email: authUser.email,
      emailVerified: authUser.emailVerified,
      picture: authUser.picture,
      color: authUser.color,
      provider: authUser.provider,
      ticket: authUser.ticket,
    };
  } catch {
    return {
      loading: false,
      id: null,
      name: undefined,
      email: undefined,
      provider: undefined,
    };
  }
};

export const fetchAuthConfig = async (): Promise<Omit<AuthConfigResponse, "csrfToken">> => {
  const headerStore = await headers();
  const authConfigHeader = headerStore.get("x-flare-auth-config");

  if (!authConfigHeader) {
    return {} as Omit<AuthConfigResponse, "csrfToken">;
  }

  try {
    const authConfig = JSON.parse(decodeURIComponent(authConfigHeader)) as Partial<AuthConfigResponse>;
    const { csrfToken: _csrf, ...safeConfig } = authConfig;
    void _csrf;
    return safeConfig as Omit<AuthConfigResponse, "csrfToken">;
  } catch {
    return {} as Omit<AuthConfigResponse, "csrfToken">;
  }
};
