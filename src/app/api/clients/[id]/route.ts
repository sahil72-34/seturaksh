import { NextRequest, NextResponse } from "next/server";
import { getDb, syncOverdueStatuses } from "@/lib/db";
import { rejectIfSubAdmin } from "@/lib/rbac-db";
import { extractStateFromGstin, getStateByName } from "@/lib/indian-states";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    syncOverdueStatuses();
    const { id } = await context.params;

    const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
    if (!client) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    const documents = db
      .prepare(
        `SELECT * FROM documents
         WHERE client_id = ?
         ORDER BY doc_date DESC, created_at DESC`
      )
      .all(id);

    const payments = db
      .prepare(
        `SELECT p.*, d.doc_number
         FROM payments p
         LEFT JOIN documents d ON d.id = p.document_id
         WHERE p.client_id = ?
         ORDER BY p.payment_date DESC, p.created_at DESC`
      )
      .all(id);

    const summary = db
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN doc_type = 'TAX_INVOICE' THEN grand_total ELSE 0 END), 0) AS total_billed,
          COALESCE(SUM(CASE WHEN doc_type = 'TAX_INVOICE' THEN amount_paid ELSE 0 END), 0) AS total_paid,
          COALESCE(SUM(CASE WHEN doc_type = 'TAX_INVOICE' THEN balance_due ELSE 0 END), 0) AS pending_balance
        FROM documents
        WHERE client_id = ?`
      )
      .get(id);

    return NextResponse.json({ client, documents, payments, summary });
  } catch (err) {
    console.error("Client detail GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch client profile" },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const { id } = await context.params;
    const body = await req.json();

    const existing = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
    if (!existing) {
      return NextResponse.json({ error: "Client not found" }, { status: 404 });
    }

    const legalName = String(body.legal_name || "").trim();
    if (!legalName) {
      return NextResponse.json(
        { error: "Legal Name is required" },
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

    const now = new Date().toISOString();

    db.prepare(
      `UPDATE clients SET
        gstin = ?,
        legal_name = ?,
        trade_name = ?,
        billing_address = ?,
        shipping_address = ?,
        city = ?,
        state = ?,
        state_code = ?,
        pincode = ?,
        contact_person = ?,
        phone = ?,
        email = ?,
        gst_verified = ?,
        notes = ?,
        updated_at = ?
      WHERE id = ?`
    ).run(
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
      id
    );

    const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
    return NextResponse.json({ client });
  } catch (err) {
    console.error("Client PUT error:", err);
    return NextResponse.json(
      { error: "Failed to update client" },
      { status: 500 }
    );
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
    const docCount = (
      db
        .prepare("SELECT COUNT(*) as c FROM documents WHERE client_id = ?")
        .get(id) as { c: number }
    ).c;

    if (docCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete client with ${docCount} linked document(s). Delete or reassign those documents first.`,
        },
        { status: 400 }
      );
    }

    db.prepare("DELETE FROM clients WHERE id = ?").run(id);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("Client DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete client" },
      { status: 500 }
    );
  }
}
