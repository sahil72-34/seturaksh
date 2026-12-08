import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  authenticateUser,
  logActivity,
  registerSubAdminUser,
} from "@/lib/rbac-db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();
    const action = String(body?.action || "login").toLowerCase();

    if (action === "login") {
      const result = authenticateUser(
        db,
        String(body.email || ""),
        String(body.password || "")
      );
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status }
        );
      }
      return NextResponse.json({ user: result.user });
    }

    if (action === "register") {
      const result = registerSubAdminUser(
        db,
        String(body.name || ""),
        String(body.email || ""),
        String(body.password || "")
      );
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error },
          { status: result.status }
        );
      }
      return NextResponse.json({ user: result.user }, { status: 201 });
    }

    if (action === "logout") {
      if (body.email) {
        try {
          logActivity(db, {
            user_email: String(body.email),
            user_name: String(body.name || body.email),
            user_role: String(body.role || "subadmin"),
            action: "LOGOUT",
            target: "Portal Session",
            details: "Signed out cleanly",
          });
        } catch {
          // Non-fatal
        }
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unknown auth action" }, { status: 400 });
  } catch (err) {
    console.error("Auth error:", err);
    const detail = err instanceof Error ? err.message : "Authentication failed";
    return NextResponse.json(
      { error: `Authentication failed: ${detail}` },
      { status: 500 }
    );
  }
}
