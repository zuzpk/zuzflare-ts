"use client";
import { FB_PIXEL_ID, GA_MEASUREMENT_ID } from "@/config";
import { hydrateAuthState } from "@/flare";
import { Store } from "@/store";
import { User } from "@/types";
import { AuthConfigResponse } from "@zuzjs/flare";
import { useFacebookPixel, useGoogleTagManager } from "@zuzjs/hooks";
import { useStore } from "@zuzjs/store";
import { ReactNode, useEffect } from "react";
import { ensureStores, SessionProvider } from "../providers/session";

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

        hydrateAuthState(currentUser, {
            source: "wrapper.initial",
            markBootstrapAttempted: true,
            syncSocket: true,
        }).catch(() => undefined);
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
        <SessionProvider options={{ clearOnSignOut: true }}>
            {children}
        </SessionProvider>
    );
};

export default AuthWrapper;
