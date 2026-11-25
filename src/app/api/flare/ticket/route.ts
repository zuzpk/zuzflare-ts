/**
 * Issues a fresh one-time WebSocket auth ticket for the currently authenticated user.
 * Called by the Flare client on WebSocket reconnect so it can re-authenticate
 * without triggering a token refresh.
 *
 * GET /api/flare/ticket
 * Response: { ticket: string }
 */

import { requireUser } from "@/app/api/auth";
import { flareAdmin } from "@/app/api/flareadmin";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
    const oauth = await requireUser(req);
    if (!oauth.hasSession) {
        return oauth.response;
    }

    const uid = oauth.user.session.uid;
    if (!uid) {
        return NextResponse.json({ error: "no_uid" }, { status: 401 });
    }

    try {
        const adminTicket = await flareAdmin.auth().getTicket(uid, { tag: "wss" });
        if (!adminTicket?.ticket) {
            return NextResponse.json({ error: "ticket_unavailable" }, { status: 502 });
        }

        const res = NextResponse.json({ ticket: adminTicket.ticket }, { status: 200 });
        for (const refreshedCookie of oauth.user.refreshed) {
            res.headers.append("set-cookie", refreshedCookie);
        }
        return res;
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return NextResponse.json({ error: "ticket_failed", message }, { status: 502 });
    }
}
