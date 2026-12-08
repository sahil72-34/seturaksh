import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const q = req.nextUrl.searchParams.get("q")?.trim() || "";
    if (!q) {
      return NextResponse.json({ documents: [], clients: [], items: [] });
    }

    const like = `%${q}%`;

    const documents = db
      .prepare(
        `SELECT id, doc_type, doc_number, doc_date, client_name, client_gstin, grand_total, payment_status
         FROM documents
         WHERE doc_number LIKE ? OR client_name LIKE ? OR client_gstin LIKE ? OR po_number LIKE ?
         ORDER BY doc_date DESC
         LIMIT 8`
      )
      .all(like, like, like, like);

    const clients = db
      .prepare(
        `SELECT id, legal_name, trade_name, gstin, city, state
         FROM clients
         WHERE legal_name LIKE ? OR trade_name LIKE ? OR gstin LIKE ? OR city LIKE ?
         ORDER BY legal_name ASC
         LIMIT 6`
      )
      .all(like, like, like, like);

    const items = db
      .prepare(
        `SELECT id, name, sku, hsn_sac, rate, gst_rate
         FROM items_master
         WHERE name LIKE ? OR sku LIKE ? OR hsn_sac LIKE ?
         ORDER BY name ASC
         LIMIT 5`
      )
      .all(like, like, like);

    return NextResponse.json({ documents, clients, items });
  } catch (err) {
    console.error("Global search error:", err);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
