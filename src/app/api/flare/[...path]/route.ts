/**
 * Catch-all proxy: routes FlareClient HTTP calls through Next.js
 * so CSRF is handled server-side.
 *
 * Static routes (/api/flare/csrf, /api/flare/ticket) take priority over this catch-all.
 */

import {
    FLARE_APP_ID,
    FLARE_INTERNAL_SERVER_URL,
    FLARE_SERVER_API_KEY,
} from "@/app/api/flare-server-config";
import { extractCsrfFromRequest } from "@zuzjs/flare";
import { NextRequest, NextResponse } from "next/server";
import { getCookies, getCurrentUser } from "../../auth";

// The HttpOnly cookie Flare sets on its own domain for double-submit validation.
const FLARE_CSRF_COOKIE_NAME = `__flare_csrf_${FLARE_APP_ID}`;
const FLARE_BFP_COOKIE_NAME = `__flare_bfp_${FLARE_APP_ID}`;

const ALLOWED_TOP_LEVEL_PREFIXES = new Set([
    "auth",
    "push",
    "notify",
    "storage",
    "functions",
]);

const AUTH_ENDPOINTS_REQUIRING_BEARER = new Set([
    "me",
    "ticket",
    "logout",
    "profile",
    "sessions",
    "password",
]);

type Context = { params: Promise<{ path: string[] }> };

function isAllowedUpstreamPath(segments: string[]): boolean {
    if (segments.length === 0) return false;
    for (const seg of segments) {
        if (!seg || seg === "." || seg === ".." || seg.includes("/") || seg.includes("\\")) {
            return false;
        }
    }
    const [first, second, third, fourth] = segments;
    if (ALLOWED_TOP_LEVEL_PREFIXES.has(first)) {
        return true;
    }
    // Allow push notifications send endpoint for this app only.
    if (
        first === "system" &&
        second === "apps" &&
        third === FLARE_APP_ID &&
        fourth === "notifications"
    ) {
        return true;
    }
    return false;
}

function filterFlareCookies(header: string, allowedNames: Set<string>): string {
    if (!header) return "";
    return header
        .split(";")
        .map((p) => p.trim())
        .filter((p) => {
            const eqIdx = p.indexOf("=");
            if (eqIdx <= 0) return false;
            const rawKey = p.slice(0, eqIdx).trim();
            let decodedKey = rawKey;
            try {
                decodedKey = decodeURIComponent(rawKey);
            } catch {
                // Keep raw key when malformed.
            }
            return (
                allowedNames.has(rawKey) ||
                allowedNames.has(decodedKey) ||
                decodedKey.startsWith("__flare_")
            );
        })
        .join("; ");
}

function upsertCookie(header: string, name: string, value: string): string {
    const encodedName = encodeURIComponent(name);
    const encodedValue = encodeURIComponent(value);
    const parts = header
        .split(";")
        .map((p) => p.trim())
        .filter(Boolean)
        .filter((p) => {
            const eqIdx = p.indexOf("=");
            if (eqIdx <= 0) return true;
            const key = p.slice(0, eqIdx).trim();
            return key !== name && key !== encodedName;
        });
    parts.push(`${encodedName}=${encodedValue}`);
    return parts.join("; ");
}

async function handle(req: NextRequest, { params }: Context): Promise<Response> {
    const { path } = await params;

    if (!isAllowedUpstreamPath(path)) {
        return NextResponse.json({ error: "forbidden_path" }, { status: 403 });
    }

    // Build the upstream Flare URL, forwarding all query params.
    const flareUrl = new URL(`/${path.join("/")}`, FLARE_INTERNAL_SERVER_URL);
    req.nextUrl.searchParams.forEach((value, key) => {
        flareUrl.searchParams.set(key, value);
    });

    // CSRF: proxy cookie set by proxy.ts is preferred; fall back to the
    // x-flare-csrf header that FlareClient sends from its in-memory token.
    const csrfFromCookie = extractCsrfFromRequest(req, FLARE_APP_ID);
    const csrfFromHeader = req.headers.get("x-flare-csrf");
    const csrfToken = csrfFromCookie ?? csrfFromHeader ?? null;

    // Build upstream headers.
    const flareHeaders: Record<string, string> = {};

    const contentType = req.headers.get("content-type");
    if (contentType) flareHeaders["content-type"] = contentType;

    if (FLARE_SERVER_API_KEY) flareHeaders["x-flare-api-key"] = FLARE_SERVER_API_KEY;

    const auth = req.headers.get("authorization");
    if (auth) flareHeaders["authorization"] = auth;

    for (const ipHeader of ["cf-connecting-ip", "true-client-ip", "x-real-ip", "x-forwarded-for"]) {
        const val = req.headers.get(ipHeader);
        if (val) flareHeaders[ipHeader] = val;
    }

    const cookieSettings = await getCookies(req);
    const allowedCookieNames = new Set([
        cookieSettings.accessTokenName,
        cookieSettings.refreshTokenName,
        cookieSettings.csrfTokenName,
        FLARE_CSRF_COOKIE_NAME,
    ]);

    const incomingCookieHeader = req.headers.get("cookie") ?? "";
    const filteredCookies = filterFlareCookies(incomingCookieHeader, allowedCookieNames);
    if (filteredCookies) {
        flareHeaders["cookie"] = filteredCookies;
    }

    if (csrfToken) {
        // Satisfy Flare's double-submit CSRF check from the server side.
        flareHeaders["x-flare-csrf"] = csrfToken;
        flareHeaders["cookie"] = upsertCookie(
            flareHeaders["cookie"] ?? "",
            FLARE_CSRF_COOKIE_NAME,
            csrfToken,
        );
    }

    const body =
        req.method !== "GET" && req.method !== "HEAD"
            ? await req.text().catch(() => undefined)
            : undefined;

    let requestBfp: string | null = null;
    if (path[0] === "auth" && body && contentType?.includes("application/json")) {
        try {
            const parsedBody = JSON.parse(body) as Record<string, unknown>;
            if (typeof parsedBody?.bfp === "string") {
                const trimmed = parsedBody.bfp.trim();
                if (trimmed.length > 0 && trimmed.length <= 128) {
                    requestBfp = trimmed;
                }
            }
        } catch {
            // Ignore non-JSON bodies.
        }
    }

    let refreshedCookies: string[] = [];
    const needsBearer =
        (path[0] === "auth" && Boolean(path[1]) && AUTH_ENDPOINTS_REQUIRING_BEARER.has(path[1])) ||
        (path[0] === "notify" && path[1] === "token");
    if (!flareHeaders.authorization && needsBearer) {
        const user = await getCurrentUser(req);
        if (user) {
            flareHeaders["authorization"] = `Bearer ${user.session.accessToken}`;
            refreshedCookies = user.refreshed;
        }
    }

    let flareRes: Response;
    try {
        flareRes = await fetch(flareUrl.toString(), {
            method: req.method,
            headers: flareHeaders,
            body,
            cache: "no-store",
        });
    } catch {
        return NextResponse.json(
            { error: "upstream_unreachable", message: "Unable to reach Flare server" },
            { status: 502 },
        );
    }

    const responseBody = await flareRes.text();

    const responseHeaders = new Headers();
    responseHeaders.set(
        "content-type",
        flareRes.headers.get("content-type") ?? "application/json",
    );

    // Relay rotated session cookies if getCurrentUser refreshed the session.
    for (const sc of refreshedCookies) {
        responseHeaders.append("set-cookie", sc);
    }

    // Relay upstream Set-Cookie so browser session cookies are kept in sync.
    const upstreamSetCookieValues: string[] =
        typeof (flareRes.headers as unknown as { getSetCookie?(): string[] }).getSetCookie ===
        "function"
            ? (flareRes.headers as unknown as { getSetCookie(): string[] }).getSetCookie()
            : [flareRes.headers.get("set-cookie") ?? ""].filter(Boolean);

    for (const setCookieValue of upstreamSetCookieValues) {
        responseHeaders.append("set-cookie", setCookieValue);
    }

    const isSecure =
        req.nextUrl.protocol === "https:" &&
        req.nextUrl.hostname !== "localhost" &&
        req.nextUrl.hostname !== "127.0.0.1" &&
        req.nextUrl.hostname !== "[::1]";
    const secureAttr = isSecure ? "; Secure" : "";

    if (path[0] === "auth" && path[1] === "logout") {
        responseHeaders.append(
            "set-cookie",
            `${FLARE_BFP_COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secureAttr}`,
        );
    } else if (path[0] === "auth" && flareRes.ok && requestBfp) {
        responseHeaders.append(
            "set-cookie",
            `${FLARE_BFP_COOKIE_NAME}=${encodeURIComponent(requestBfp)}; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax${secureAttr}`,
        );
    }

    // Always forward x-flare-csrf when Flare includes it in the response.
    const xFlareCsrfFromFlare = flareRes.headers.get("x-flare-csrf");
    if (xFlareCsrfFromFlare) {
        responseHeaders.set("x-flare-csrf", xFlareCsrfFromFlare);
    } else if (!csrfToken) {
        for (const sc of upstreamSetCookieValues) {
            const pair = sc.split(";")[0]?.trim() ?? "";
            const eqIdx = pair.indexOf("=");
            if (eqIdx <= 0) continue;
            const name = decodeURIComponent(pair.slice(0, eqIdx).trim());
            if (name === FLARE_CSRF_COOKIE_NAME) {
                responseHeaders.set(
                    "x-flare-csrf",
                    decodeURIComponent(pair.slice(eqIdx + 1).trim()),
                );
                break;
            }
        }
    }

    return new Response(responseBody, {
        status: flareRes.status,
        headers: responseHeaders,
    });
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
