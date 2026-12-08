import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { extractStateFromGstin, getStateByName } from "@/lib/indian-states";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const q = req.nextUrl.searchParams.get("q")?.trim() || "";

    let sql = `
      SELECT
        c.*,
        COALESCE(SUM(CASE WHEN d.doc_type = 'TAX_INVOICE' THEN d.grand_total ELSE 0 END), 0) AS total_billed,
        COALESCE(SUM(CASE WHEN d.doc_type = 'TAX_INVOICE' THEN d.amount_paid ELSE 0 END), 0) AS total_paid,
        COALESCE(SUM(CASE WHEN d.doc_type = 'TAX_INVOICE' THEN d.balance_due ELSE 0 END), 0) AS pending_balance,
        COUNT(d.id) AS total_documents
      FROM clients c
      LEFT JOIN documents d ON d.client_id = c.id
    `;
    const params: string[] = [];

    if (q) {
      sql += ` WHERE c.legal_name LIKE ? OR c.trade_name LIKE ? OR c.gstin LIKE ? OR c.city LIKE ? OR c.phone LIKE ?`;
      const like = `%${q}%`;
      params.push(like, like, like, like, like);
    }

    sql += ` GROUP BY c.id ORDER BY c.legal_name ASC`;

    const clients = db.prepare(sql).all(...params);
    return NextResponse.json({ clients });
  } catch (err) {
    console.error("Clients GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch clients" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();

    const legalName = String(body.legal_name || "").trim();
    if (!legalName) {
      return NextResponse.json(
        { error: "Legal Name / Client Name is required" },
        { status: 400 }
      );
    }

    const gstin = String(body.gstin || "").trim().toUpperCase();
    const derived = gstin ? extractStateFromGstin(gstin) : null;
    const stateObj = body.state ? getStateByName(String(body.state)) : null;

    const state = String(body.state || derived?.name || "Maharashtra").trim();
    const stateCode = String(
      body.state_code || stateObj?.code || derived?.code || "27"
    )
      .trim()
      .padStart(2, "0");

    // Check duplicate GSTIN if provided
    if (gstin) {
      const existing = db
        .prepare("SELECT id, legal_name FROM clients WHERE gstin = ?")
        .get(gstin) as { id: string; legal_name: string } | undefined;
      if (existing) {
        return NextResponse.json(
          {
            error: `A client with GSTIN ${gstin} already exists (${existing.legal_name})`,
            existingClientId: existing.id,
          },
          { status: 409 }
        );
      }
    }

    const id = `cli_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO clients (
        id, gstin, legal_name, trade_name, billing_address, shipping_address,
        city, state, state_code, pincode, contact_person, phone, email,
        gst_verified, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      gstin,
      legalName,
      String(body.trade_name || legalName).trim(),
      String(body.billing_address || "").trim(),
      String(body.shipping_address || body.billing_address || "").trim(),
      String(body.city || "").trim(),
      state,
      stateCode,
      String(body.pincode || "").trim(),
      String(body.contact_person || "").trim(),
      String(body.phone || "").trim(),
      String(body.email || "").trim(),
      body.gst_verified ? 1 : 0,
      String(body.notes || "").trim(),
      now,
      now
    );

    const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    console.error("Clients POST error:", err);
    return NextResponse.json(
      { error: "Failed to create client" },
      { status: 500 }
    );
  }
}
