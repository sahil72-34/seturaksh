import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { rejectIfSubAdmin } from "@/lib/rbac-db";

export const dynamic = "force-dynamic";

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const { id } = await context.params;
    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) {
      return NextResponse.json({ error: "Item name is required" }, { status: 400 });
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE items_master SET
        name = ?, sku = ?, hsn_sac = ?, unit = ?, rate = ?, gst_rate = ?, description = ?, updated_at = ?
      WHERE id = ?`
    ).run(
      name,
      String(body.sku || "").trim().toUpperCase(),
      String(body.hsn_sac || "").trim(),
      String(body.unit || "Nos").trim(),
      Math.max(0, Number(body.rate) || 0),
      Math.max(0, Number(body.gst_rate ?? 18)),
      String(body.description || "").trim(),
      now,
      id
    );

    const item = db.prepare("SELECT * FROM items_master WHERE id = ?").get(id);
    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }
    return NextResponse.json({ item });
  } catch (err) {
    console.error("Item PUT error:", err);
    return NextResponse.json({ error: "Failed to update item" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = rejectIfSubAdmin(req);
  if (denied) return denied;
  try {
    const db = getDb();
    const { id } = await context.params;
    db.prepare("DELETE FROM items_master WHERE id = ?").run(id);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("Item DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete item" }, { status: 500 });
  }
}
