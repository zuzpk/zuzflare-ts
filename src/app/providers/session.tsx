"use client";
import { flare, onAuthStateChanged } from "@/flare";
import { AppStore, Store } from "@/store";
import { CurrentUserState, SyncUserStoreOptions, User } from "@/types";
import { _, dynamic } from "@zuzjs/core";
import { AuthConfigResponse, FlareAuthUser } from "@zuzjs/flare";
import createStore, { useStore } from "@zuzjs/store";
import React, { useEffect, useState } from "react";

export type SessionUser<TUser extends Record<string, unknown> = FlareAuthUser> =
    Omit<TUser, "accessToken" | "refreshToken" | "access_token" | "refresh_token"> & {
        loading: boolean;
        id?: string | null;
        uid?: string | null;
        name?: string;
        email?: string;
        picture?: string;
        color?: string;
    };

export type UseSessionData<TUser extends Record<string, unknown> = FlareAuthUser> =
    SessionUser<TUser> & {
        dispatch: (payload?: dynamic | undefined) => Promise<void>;
    };

const initialSessionState: UseSessionData<Record<string, unknown>> = {
    id: null,
    uid: null,
    email: undefined,
    name: undefined,
    picture: undefined,
    loading: true,
    dispatch: async () => {},
};

// Register shared stores once at module load so any route (guest or auth)
// can safely subscribe to Store.App, Store.User, and Store.Session.
createStore(Store.App, AppStore.App);
createStore(Store.User, {
    loading: true,
    uid: null,
    id: null,
});
const { Provider } = createStore<UseSessionData<Record<string, unknown>>>(Store.Session, initialSessionState);

export const ensureStores = (
    authConfig?: Omit<AuthConfigResponse, "csrfToken">,
    initialUser?: Partial<User>,
) => {
    createStore(Store.App, { ...AppStore.App, ...(authConfig ? { authConfig } : {}) });
    createStore(Store.User, {
        loading: false,
        uid: null,
        id: null,
        ...(initialUser ?? {}),
    });
};

export const useCurrentUser = (waitForBootstrap = false) => {
    const [currentUser, setCurrentUser] = useState<CurrentUserState>({
        user: null,
        isLoading: true,
    });

    useEffect(() => {
        const unsubscribe = onAuthStateChanged((user) => {
            // Avoid wiping SSR-hydrated session state during initial mount before
            // parent AuthWrapper's useEffect calls hydrateAuthState().
            if (waitForBootstrap && !user && !flare.isBootstrapAttempted()) {
                return;
            }

            const nextUser = (() => {
                const candidate = user as (FlareAuthUser & { id?: string | null }) | null;
                const nextId = candidate?.uid ?? candidate?.id;
                return nextId ? user : null;
            })();

            setCurrentUser((prev) => {
                if (prev.isLoading === false && !prev.user && !nextUser) {
                    return prev;
                }

                if (prev.isLoading === false && _(prev.user).equals(nextUser)) {
                    return prev;
                }

                return {
                    user: nextUser,
                    isLoading: false,
                };
            });
        });

        return () => {
            unsubscribe?.();
        };
    }, [waitForBootstrap]);

    return currentUser;
};

export const useSessionStore = <TUser extends Record<string, unknown> = FlareAuthUser>(): UseSessionData<TUser> => {
    return useStore(Store.Session);
};

export const useSession = <TUser extends Record<string, unknown> = FlareAuthUser>(): SessionUser<TUser> => {
    const { dispatch: _dispatch, ...store } = useStore<SessionUser<TUser>>(Store.Session);
    void _dispatch;
    return store as unknown as SessionUser<TUser>;
};

export const useSessionHook = (options?: SyncUserStoreOptions) => {
    const { dispatch: userDispatch, ...userState } = useStore<Pick<User, "id" | "uid" | "email" | "name" | "loading">>(
        Store.User,
        (s) => ({
            id: s.id,
            uid: s.uid,
            email: s.email,
            name: s.name,
            loading: s.loading,
        }),
        (prev, next) =>
            prev.id === next.id &&
            prev.uid === next.uid &&
            prev.email === next.email &&
            prev.name === next.name &&
            prev.loading === next.loading,
    );

    const authState = useCurrentUser(options?.waitForBootstrap === true);
    const { dispatch: sessionDispatch } = useStore(Store.Session);

    const rawAuthUser = (authState.user ?? {}) as Record<string, unknown>;
    const authUserId = (rawAuthUser.id as string | null | undefined) ?? (rawAuthUser.uid as string | null | undefined) ?? null;
    const authEmail = typeof rawAuthUser.email === "string" ? rawAuthUser.email : undefined;
    const authName = typeof rawAuthUser.name === "string" ? rawAuthUser.name : undefined;
    const includeName = options?.includeName;
    const clearOnSignOut = options?.clearOnSignOut;

    useEffect(() => {
        if (authState.isLoading) return;

        if (authUserId) {
            const payload: Partial<User> = {
                id: authUserId,
                uid: authUserId,
                email: authEmail ?? userState.email,
                loading: false,
            };

            if (includeName && authName && authName.trim().length > 0) {
                payload.name = authName;
            }

            if (
                userState.id !== payload.id ||
                userState.uid !== payload.uid ||
                userState.email !== payload.email ||
                userState.loading !== false ||
                (payload.name !== undefined && userState.name !== payload.name)
            ) {
                userDispatch(payload);
            }
            return;
        }

        if (clearOnSignOut === true && (userState.id || userState.uid || userState.loading)) {
            userDispatch({
                id: null,
                uid: null,
                email: undefined,
                name: includeName ? undefined : userState.name,
                loading: false,
            });
        }
    }, [
        authState.isLoading,
        authUserId,
        authEmail,
        authName,
        userState.id,
        userState.uid,
        userState.email,
        userState.name,
        userState.loading,
        userDispatch,
        includeName,
        clearOnSignOut,
    ]);

    const {
        accessToken: _a,
        refreshToken: _r,
        access_token: _a2,
        refresh_token: _r2,
        avatar_url,
        ...safeUser
    } = rawAuthUser;
    void _a;
    void _r;
    void _a2;
    void _r2;

    const isSignedOut = authState.isLoading === false && !authState.user;
    const shouldClearSession = clearOnSignOut === true && isSignedOut;

    const nextId = shouldClearSession ? null : (authUserId ?? userState.id ?? userState.uid ?? null);
    const nextEmail = shouldClearSession ? undefined : (authEmail ?? userState.email);
    const nextName = shouldClearSession
        ? undefined
        : (authName ?? userState.name);
    const nextPicture = shouldClearSession
        ? undefined
        : ((avatar_url as string | undefined) ?? (safeUser.picture as string | undefined) ?? undefined);
    const nextEmailVerified = shouldClearSession
        ? undefined
        : (safeUser.emailVerified as boolean | undefined);

    useEffect(() => {
        sessionDispatch({
            ...safeUser,
            id: nextId,
            uid: nextId,
            email: nextEmail,
            name: nextName,
            picture: nextPicture,
            emailVerified: nextEmailVerified,
            loading: authState.isLoading,
            dispatch: userDispatch,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        authState.isLoading,
        shouldClearSession,
        nextId,
        nextEmail,
        nextName,
        nextPicture,
        nextEmailVerified,
        sessionDispatch,
        userDispatch,
    ]);
};

export const SessionProviderWrapper: React.FC<{
    children: React.ReactNode;
}> = ({ children }) => {
    return <Provider>{children}</Provider>;
};

export const SessionProvider: React.FC<{
    options?: SyncUserStoreOptions;
    children: React.ReactNode;
}> = ({ options, children }) => {
    useSessionHook(options);
    return <>{children}</>;
};
