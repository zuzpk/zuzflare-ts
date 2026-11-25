import { FLARE_API_KEY, FLARE_APP_ID, FLARE_HTTP_BASE, FLARE_SERVER_URL } from "@/flare-config";
import { User } from "@/types";
import { connectApp } from "@zuzjs/flare";

export enum Collections {
    Users = "users",
}

type RawFlareUser = {
    uid?: string | null;
    email?: string;
    emailVerified?: boolean;
    authMeta?: {
        additionalParams?: {
            name?: string;
            picture?: string;
        };
    };
};

export const buildUser = (u: RawFlareUser): User => ({
    loading: false,
    id: u.uid ?? null,
    uid: u.uid ?? null,
    name: u.authMeta?.additionalParams?.name ?? (u.uid ? `#${u.uid}` : undefined),
    picture: u.authMeta?.additionalParams?.picture,
    email: u.email,
    emailVerified: u.emailVerified,
});

export const flare = connectApp({
    appId: FLARE_APP_ID,
    apiKey: FLARE_API_KEY,
    endpoint: FLARE_SERVER_URL,
    httpBase: FLARE_HTTP_BASE,
    authBootstrapMode: "none",
    pushNotifications: true,
    dataMapper: {
        [Collections.Users]: buildUser,
    },
});

export const {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    sendEmailVerification,
    verifyEmailWithCode,
    confirmEmailLink,
    sendAccountRecovery,
    recoverAccountWithCode,
    recoverAccountWithToken,
    signOut,
    refreshAuthSession,
    hydrateAuthState,
    getCurrentUser,
    onAuthConfigLoaded,
    onAuthStateChanged,
    onConnectionStateChange,
    collection,
    doc,
} = flare;
