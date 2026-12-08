import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const q = req.nextUrl.searchParams.get("q")?.trim() || "";
    let sql = "SELECT * FROM items_master";
    const params: string[] = [];

    if (q) {
      sql += " WHERE name LIKE ? OR sku LIKE ? OR hsn_sac LIKE ? OR description LIKE ?";
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }

    sql += " ORDER BY name ASC";
    const items = db.prepare(sql).all(...params);
    return NextResponse.json({ items });
  } catch (err) {
    console.error("Items GET error:", err);
    return NextResponse.json({ error: "Failed to fetch items" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) {
      return NextResponse.json({ error: "Item name is required" }, { status: 400 });
    }

    const id = `itm_m_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO items_master (
        id, name, sku, hsn_sac, unit, rate, gst_rate, description, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      String(body.sku || "").trim().toUpperCase(),
      String(body.hsn_sac || "").trim(),
      String(body.unit || "Nos").trim(),
      Math.max(0, Number(body.rate) || 0),
      Math.max(0, Number(body.gst_rate ?? 18)),
      String(body.description || "").trim(),
      now,
      now
    );

    const item = db.prepare("SELECT * FROM items_master WHERE id = ?").get(id);
    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    console.error("Items POST error:", err);
    return NextResponse.json({ error: "Failed to create item" }, { status: 500 });
  }
}
