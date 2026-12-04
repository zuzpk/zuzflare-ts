"use client";
import { FB_PIXEL_ID, GA_MEASUREMENT_ID } from "@/config";
import { Store } from "@/store";
import { AuthConfigResponse } from "@zuzjs/flare";
import { useFacebookPixel, useGoogleTagManager } from "@zuzjs/hooks";
import { useStore } from "@zuzjs/store";
import { ReactNode, useEffect } from "react";
import { ensureStores, SessionProvider } from "../providers/session";

export const AuthConfigSync = ({
    authConfig,
}: Readonly<{
    authConfig: Omit<AuthConfigResponse, "csrfToken">;
}>) => {
    const { dispatch: appDispatch } = useStore(Store.App);

    useEffect(() => {
        if (authConfig && Object.keys(authConfig).length > 0) {
            appDispatch({ authConfig });
        }
    }, [authConfig, appDispatch]);

    return null;
};

const Wrapper = ({
    children,
    authConfig,
}: Readonly<{
    children: ReactNode;
    authConfig?: Omit<AuthConfigResponse, "csrfToken">;
}>) => {
    ensureStores(authConfig, {
        loading: false,
        uid: null,
        id: null,
    });

    const { dispatch: appDispatch } = useStore(Store.App);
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

    return (
        <SessionProvider options={{ clearOnSignOut: true }}>
            {children}
        </SessionProvider>
    );
};

export default Wrapper;
