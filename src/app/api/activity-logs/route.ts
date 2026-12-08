import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { listActivityLogs, requireStrictAdmin } from "@/lib/rbac-db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = requireStrictAdmin(req);
  if (denied) return denied;
  const db = getDb();
  const q = req.nextUrl.searchParams.get("q")?.trim().toLowerCase() || "";
  const logs = listActivityLogs(db, 150).filter((l) => {
    if (!q) return true;
    return (
      l.user_email.toLowerCase().includes(q) ||
      l.user_name.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.target.toLowerCase().includes(q) ||
      l.details.toLowerCase().includes(q)
    );
  });
  return NextResponse.json({ logs });
}
