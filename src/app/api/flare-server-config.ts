import { FLARE_API_KEY, FLARE_APP_ID, FLARE_SERVER_URL } from "@/flare-config";

export const FLARE_INTERNAL_SERVER_URL =
    process.env.FLARE_INTERNAL_SERVER_URL?.trim() || FLARE_SERVER_URL;

export const FLARE_ADMIN_KEY = process.env.FLARE_ADMIN_KEY?.trim() || "";

export const FLARE_INTERNAL_USER_TOKEN =
    process.env.FLARE_INTERNAL_USER_TOKEN?.trim() || null;

export const FLARE_SERVER_API_KEY =
    process.env.FLARE_API_KEY?.trim() || FLARE_API_KEY;

export { FLARE_APP_ID };
