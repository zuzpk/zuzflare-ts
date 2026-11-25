import { APP_URL } from "./config";

export const FLARE_APP_ID = process.env.NEXT_PUBLIC_FLARE_APP_ID?.trim() || "default-2";
export const FLARE_API_KEY = process.env.NEXT_PUBLIC_FLARE_API_KEY?.trim() || "";
export const FLARE_SERVER_URL = process.env.NEXT_PUBLIC_FLARE_SERVER_URL?.trim() || "https://flare.zuzcdn.net";

const resolveFallbackOrigin = (url: string): string => {
    try {
        return new URL(url).origin;
    } catch {
        return "http://localhost:3000";
    }
};

export const APP_ORIGIN =
    process.env.NEXT_PUBLIC_APP_ORIGIN?.trim()
    || (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : resolveFallbackOrigin(APP_URL));

// Core HTTP helpers require absolute URLs in SSR/proxy contexts.
// Keep browser usage relative, but make server-side calls absolute.
export const FLARE_HTTP_BASE = typeof window === "undefined"
    ? `${APP_ORIGIN}/@/flare`
    : "/@/flare";
