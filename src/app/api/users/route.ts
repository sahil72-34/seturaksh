import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  createPortalUserByAdmin,
  deletePortalUserByAdmin,
  listPortalUsers,
  requireStrictAdmin,
  updatePortalUserByAdmin,
} from "@/lib/rbac-db";

export const dynamic = "force-dynamic";

function getActor(req: NextRequest) {
  return {
    email: req.headers.get("x-user-email") || "admin@portal.com",
    name: req.headers.get("x-user-name") || "Portal Admin",
  };
}

export async function GET(req: NextRequest) {
  const denied = requireStrictAdmin(req);
  if (denied) return denied;
  const db = getDb();
  return NextResponse.json({ users: listPortalUsers(db) });
}

export async function POST(req: NextRequest) {
  const denied = requireStrictAdmin(req);
  if (denied) return denied;
  try {
    const db = getDb();
    const body = await req.json();
    const res = createPortalUserByAdmin(db, body, getActor(req));
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ user: res.user }, { status: 201 });
  } catch (err) {
    console.error("Users POST error:", err);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const denied = requireStrictAdmin(req);
  if (denied) return denied;
  try {
    const db = getDb();
    const body = await req.json();
    const res = updatePortalUserByAdmin(
      db,
      String(body.id || ""),
      {
        status: body.status,
        role: body.role,
        newPassword: body.newPassword,
        name: body.name,
      },
      getActor(req)
    );
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ user: res.user });
  } catch (err) {
    console.error("Users PATCH error:", err);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const denied = requireStrictAdmin(req);
  if (denied) return denied;
  try {
    const db = getDb();
    const id = req.nextUrl.searchParams.get("id") || "";
    const res = deletePortalUserByAdmin(db, id, getActor(req));
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("Users DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
  }
}
