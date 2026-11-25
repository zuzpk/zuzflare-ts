import { FLARE_ADMIN_KEY, FLARE_APP_ID, FLARE_INTERNAL_SERVER_URL } from "@/app/api/flare-server-config";
import { connectApp } from "@zuzjs/flare-admin";

export const flareAdmin = connectApp({
  serverUrl: FLARE_INTERNAL_SERVER_URL,
  appId:     FLARE_APP_ID,
  adminKey:  FLARE_ADMIN_KEY,
});
