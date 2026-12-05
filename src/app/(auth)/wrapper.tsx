"use client";
import { FB_PIXEL_ID, GA_MEASUREMENT_ID } from "@/config";
import { flare, hydrateAuthState } from "@/flare";
import { Store } from "@/store";
import { User } from "@/types";
import { AuthConfigResponse } from "@zuzjs/flare";
import { useFacebookPixel, useGoogleTagManager } from "@zuzjs/hooks";
import { useStore } from "@zuzjs/store";
import { ReactNode, useEffect } from "react";
import { ensureStores, SessionProvider } from "../providers/session";

async function fetchClientTicket(): Promise<string | null> {
    try {
        const res = await fetch("/@/flare/ticket", {
            method: "GET",
            credentials: "include",
            cache: "no-store",
        });
        if (!res.ok) return null;
        const json = (await res.json().catch(() => null)) as { ticket?: unknown } | null;
        return typeof json?.ticket === "string" && json.ticket.length > 0 ? json.ticket : null;
    } catch {
        return null;
    }
}

const AuthWrapper = ({
    children,
    currentUser,
    authConfig,
}: Readonly<{
    children: ReactNode;
    currentUser: User;
    authConfig: Omit<AuthConfigResponse, "csrfToken">;
}>) => {
    const { provider: _provider, ...restCurrentUser } = currentUser;
    void _provider;
    const normalizedUid = restCurrentUser.uid ?? restCurrentUser.id ?? null;

    // Ensure Store.App & Store.User are registered before hooks read them.
    ensureStores(authConfig, {
        ...restCurrentUser,
        uid: normalizedUid,
        id: normalizedUid,
    });

    const { dispatch: appDispatch } = useStore(Store.App);
    const { dispatch: userDispatch } = useStore(Store.User);

    const { trackPageView: sendGTPageView } = useGoogleTagManager(GA_MEASUREMENT_ID ?? undefined);
    const { trackPageView: sendFBPageView } = useFacebookPixel(FB_PIXEL_ID ?? undefined);

    useEffect(() => {
        if (GA_MEASUREMENT_ID) sendGTPageView();
        if (FB_PIXEL_ID) sendFBPageView();
    }, [sendGTPageView, sendFBPageView]);

    useEffect(() => {
        if (authConfig && Object.keys(authConfig).length > 0) {
            appDispatch({ authConfig });
        }
    }, [authConfig, appDispatch]);

    useEffect(() => {
        let cancelled = false;

        userDispatch({
            ...restCurrentUser,
            uid: normalizedUid,
            id: normalizedUid,
            loading: false,
        });

        if (!normalizedUid) {
            hydrateAuthState(null, {
                source: "wrapper.initial",
                markBootstrapAttempted: true,
                syncSocket: true,
            }).catch(() => undefined);
            return;
        }

        const bootstrapSocketAuth = async () => {
            if (flare.connectionState === "disconnected") {
                flare.connect();
            }

            const initialTicket =
                typeof currentUser.ticket === "string" && currentUser.ticket.length > 0
                    ? currentUser.ticket
                    : await fetchClientTicket();

            if (cancelled) return;

            await hydrateAuthState(
                {
                    ...currentUser,
                    ...(initialTicket ? { ticket: initialTicket } : {}),
                },
                {
                    source: "wrapper.initial",
                    markBootstrapAttempted: true,
                    syncSocket: true,
                },
            ).catch(() => undefined);

            if (cancelled) return;

            const internalClient = flare as unknown as {
                socketAuthUid?: string;
                authSession?: { accessToken?: string } | null;
            };
            const socketAuthenticated =
                internalClient.socketAuthUid === normalizedUid ||
                Boolean(internalClient.authSession?.accessToken);

            if (!socketAuthenticated) {
                const retryTicket = await fetchClientTicket();
                if (!cancelled && retryTicket) {
                    await hydrateAuthState(
                        {
                            ...currentUser,
                            ticket: retryTicket,
                        },
                        {
                            source: "wrapper.ticket_retry",
                            markBootstrapAttempted: true,
                            syncSocket: true,
                        },
                    ).catch(() => undefined);
                }
            }
        };

        void bootstrapSocketAuth();

        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        normalizedUid,
        restCurrentUser.email,
        restCurrentUser.emailVerified,
        restCurrentUser.name,
        restCurrentUser.picture,
        restCurrentUser.color,
        restCurrentUser.ticket,
        userDispatch,
    ]);

    return (
        <SessionProvider options={{ clearOnSignOut: true, waitForBootstrap: true }}>
            {children}
        </SessionProvider>
    );
};

export default AuthWrapper;
