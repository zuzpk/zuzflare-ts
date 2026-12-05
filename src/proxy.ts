import { getCookies, requireUser } from '@/app/api/auth';
import { flareAdmin } from '@/app/api/flareadmin';
import { AUTH_USER_HEADER, REDIRECT_AFTER_OAUTH, SESS_NAME } from '@/config';
import { FLARE_APP_ID } from '@/flare-config';
import { withRoutes } from '@/routes';
import { AuthConfigResponse, extractCsrfFromRequest } from '@zuzjs/flare';
import { NextRequest, NextResponse } from 'next/server';

export const getBaseOrigin = (req: NextRequest) => {
    const hostname = req.nextUrl.hostname;

    // Check for localhost
    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

    // Check for Private Network IP ranges (10.x, 172.16-31.x, 192.168.x)
    const isPrivateIP = /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(hostname);

    return (isLocalhost || isPrivateIP)
        ? `http://${req.nextUrl.host}`
        : req.nextUrl.origin;
};

const isPrefetchRequest = (req: NextRequest): boolean => {
    if (req.headers.get('next-router-prefetch')) return true;
    if (req.headers.get('next-router-segment-prefetch')) return true;
    const purpose = (req.headers.get('purpose') ?? req.headers.get('sec-purpose') ?? '').toLowerCase();
    return purpose.includes('prefetch');
};

/**
 * Next.js Proxy – SSR CSRF Protection & Session Verification
 */
export async function proxy(req: NextRequest) {
    const pathname = req.nextUrl.pathname;
    const { isPrivate, isPublic, isShared } = withRoutes(pathname);
    const isSecure = req.nextUrl.protocol === 'https:';
    const isPrefetch = isPrefetchRequest(req);

    // Clone incoming headers and strip any client-spoofed internal headers upfront.
    const requestHeaders = new Headers(req.headers);
    requestHeaders.delete(AUTH_USER_HEADER);
    requestHeaders.delete('x-flare-auth-config');
    requestHeaders.delete('x-flare-csrf');

    const existingCsrf = extractCsrfFromRequest(req, FLARE_APP_ID);
    let csrf = existingCsrf;
    let csrfBootstrapSetCookie: string | null = null;
    let authConfig: AuthConfigResponse | undefined = undefined;

    // Bootstrap SSR CSRF cookie in-band to avoid redirect loops.
    if (!csrf && !isPrefetch) {
        const bootstrapUrl = new URL('/api/flare/csrf', getBaseOrigin(req));

        const bootstrap = await fetch(bootstrapUrl.toString(), {
            method: 'GET',
            cache: 'no-store',
            headers: {
                cookie: req.headers.get('cookie') ?? '',
            },
        }).catch(() => null);

        if (bootstrap) {
            csrfBootstrapSetCookie = bootstrap.headers.get('set-cookie');
            authConfig = await bootstrap.json().catch(() => undefined);
            if (!csrf && typeof authConfig?.csrfToken === 'string' && authConfig.csrfToken.length > 0) {
                csrf = authConfig.csrfToken;
            }
        }
    }

    // Never rotate refresh tokens or clear cookies during background Next.js prefetches.
    const oauth = await requireUser(req, { allowRefresh: !isPrefetch });

    // If session is invalid on a private route, redirect to login and clear stale auth cookies.
    if (!oauth.hasSession && isPrivate) {
        if (isPrefetch) {
            return NextResponse.next({
                request: {
                    headers: requestHeaders,
                },
            });
        }

        const nextPath = `${pathname}${req.nextUrl.search}`;
        const loginUrl = new URL('/u/signin', req.url);
        loginUrl.searchParams.set('_nxt', nextPath);

        const response = NextResponse.redirect(loginUrl);
        const cookieSettings = await getCookies(req);
        const secureAttr = isSecure ? '; Secure' : '';
        response.headers.append('set-cookie', `${cookieSettings.accessTokenName}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secureAttr}`);
        response.headers.append('set-cookie', `${cookieSettings.refreshTokenName}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secureAttr}`);
        response.headers.append('set-cookie', `${cookieSettings.csrfTokenName}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secureAttr}`);
        response.headers.append('set-cookie', `${cookieSettings.bfpCookieName}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secureAttr}`);
        response.headers.append('set-cookie', `${SESS_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${secureAttr}`);
        return response;
    }

    if (csrf) {
        requestHeaders.set('x-flare-csrf', csrf);
    }

    if (authConfig) {
        requestHeaders.set('x-flare-auth-config', encodeURIComponent(JSON.stringify(authConfig)));
    }

    const shouldRedirectToApp =
        !isPrefetch &&
        oauth.hasSession &&
        (pathname === '/' || (isPublic && !isShared));

    let response: NextResponse;

    if (shouldRedirectToApp) {
        response = NextResponse.redirect(new URL(`${REDIRECT_AFTER_OAUTH}?_=${Date.now()}`, req.url));
    } else {
        if (oauth.hasSession) {
            // Do not mint one-time WebSocket tickets on prefetch requests so stale/cached
            // prefetched RSC payloads never hand out expired tickets.
            const socketTicket = isPrefetch
                ? null
                : await flareAdmin
                      .auth()
                      .getTicket(oauth.user.session.uid, { tag: 'wss' })
                      .catch(() => null);

            requestHeaders.set(
                AUTH_USER_HEADER,
                encodeURIComponent(
                    JSON.stringify({
                        loading: false,
                        uid: oauth.user.session.uid,
                        id: oauth.user.session.uid,
                        email: oauth.user.session.email ?? undefined,
                        emailVerified: oauth.user.session.emailVerified ?? undefined,
                        provider: oauth.user.session.provider ?? undefined,
                        ...(socketTicket?.ticket ? { ticket: socketTicket.ticket } : {}),
                    })
                )
            );
        }

        response = NextResponse.next({
            request: {
                headers: requestHeaders,
            },
        });
    }

    // Always propagate rotated session cookies, even on redirects.
    if (oauth.hasSession && oauth.user.refreshed.length > 0) {
        for (const refreshedCookie of oauth.user.refreshed) {
            response.headers.append('set-cookie', refreshedCookie);
        }
    }

    if (authConfig?.cookie) {
        response.cookies.set(SESS_NAME, JSON.stringify(authConfig.cookie), {
            httpOnly: true,
            sameSite: 'strict',
            path: '/',
            maxAge: 60 * 60 * 24 * 365,
            secure: isSecure,
        });
    }

    if (csrfBootstrapSetCookie) {
        response.headers.append('set-cookie', csrfBootstrapSetCookie);
    } else if (csrf && !existingCsrf) {
        response.cookies.set((await getCookies(req)).csrfTokenName, csrf, {
            httpOnly: true,
            sameSite: 'strict',
            path: '/',
            maxAge: 60 * 60,
            secure: isSecure,
        });
    }

    return response;
}

export const config = {
    matcher: [
        /*
         * Match all request paths except:
         * - api, @ (rewritten API routes)
         * - zauth, wss, ws
         * - _next/static, _next/image
         * - favicon.ico and static files with extensions
         */
        '/((?!api|@|zauth|wss|ws|_next/static|_next/image|favicon.ico|.*\\..*).*)',
    ],
};
