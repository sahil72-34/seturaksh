import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { computeInvoiceStatus, round2, todayISO } from "@/lib/gst-utils";
import type { BillingDocument, PaymentStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const docId = req.nextUrl.searchParams.get("document_id");
    const clientId = req.nextUrl.searchParams.get("client_id");

    let sql = `
      SELECT p.*, d.doc_number, c.legal_name AS client_name
      FROM payments p
      LEFT JOIN documents d ON d.id = p.document_id
      LEFT JOIN clients c ON c.id = p.client_id
      WHERE 1=1
    `;
    const params: string[] = [];

    if (docId) {
      sql += " AND p.document_id = ?";
      params.push(docId);
    }
    if (clientId) {
      sql += " AND p.client_id = ?";
      params.push(clientId);
    }

    sql += " ORDER BY p.payment_date DESC, p.created_at DESC";
    const payments = db.prepare(sql).all(...params);
    return NextResponse.json({ payments });
  } catch (err) {
    console.error("Payments GET error:", err);
    return NextResponse.json(
      { error: "Failed to load payments" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();

    const documentId = String(body.document_id || "").trim();
    if (!documentId) {
      return NextResponse.json(
        { error: "document_id is required" },
        { status: 400 }
      );
    }

    const doc = db
      .prepare("SELECT * FROM documents WHERE id = ?")
      .get(documentId) as unknown as BillingDocument | undefined;

    if (!doc) {
      return NextResponse.json(
        { error: "Invoice not found" },
        { status: 404 }
      );
    }

    if (doc.doc_type !== "TAX_INVOICE") {
      return NextResponse.json(
        { error: "Payments can only be recorded against Tax Invoices" },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const manualStatus = body.manual_status as PaymentStatus | undefined;

    // Support direct status toggle (e.g. Pending / Overdue) when amount is 0
    const amount = round2(Number(body.amount) || 0);
    if (amount <= 0 && manualStatus) {
      if (!["PAID", "PENDING", "PARTIAL", "OVERDUE"].includes(manualStatus)) {
        return NextResponse.json({ error: "Invalid payment status" }, { status: 400 });
      }
      db.prepare(
        "UPDATE documents SET payment_status = ?, updated_at = ? WHERE id = ?"
      ).run(manualStatus, now, documentId);
      const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(documentId);
      return NextResponse.json({ document: updated });
    }

    if (amount <= 0) {
      return NextResponse.json(
        { error: "Payment amount must be greater than zero" },
        { status: 400 }
      );
    }

    const paymentDate = String(body.payment_date || todayISO()).trim();
    const paymentMode = String(body.payment_mode || "NEFT/RTGS").trim();
    const referenceNo = String(body.reference_no || "").trim();
    const notes = String(body.notes || "").trim();
    const paymentId = `pay_${crypto.randomUUID().slice(0, 10)}`;

    const newPaid = round2(doc.amount_paid + amount);
    const newBalance = round2(Math.max(0, doc.grand_total - newPaid));
    const newStatus =
      manualStatus && ["PAID", "PENDING", "PARTIAL", "OVERDUE"].includes(manualStatus)
        ? manualStatus
        : computeInvoiceStatus(doc.doc_type, doc.grand_total, newPaid, doc.due_date);

    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `INSERT INTO payments (
          id, document_id, client_id, payment_date, amount, payment_mode,
          reference_no, notes, bank_txn_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        paymentId,
        documentId,
        doc.client_id,
        paymentDate,
        amount,
        paymentMode,
        referenceNo,
        notes,
        body.bank_txn_id ? String(body.bank_txn_id) : null,
        now
      );

      db.prepare(
        `UPDATE documents
         SET amount_paid = ?, balance_due = ?, payment_status = ?, updated_at = ?
         WHERE id = ?`
      ).run(newPaid, newBalance, newStatus, now, documentId);

      db.exec("COMMIT");
    } catch (innerErr) {
      db.exec("ROLLBACK");
      throw innerErr;
    }

    const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(documentId);
    const payment = db.prepare("SELECT * FROM payments WHERE id = ?").get(paymentId);

    return NextResponse.json({ document: updated, payment }, { status: 201 });
  } catch (err) {
    console.error("Payment POST error:", err);
    return NextResponse.json(
      { error: "Failed to record payment" },
      { status: 500 }
    );
  }
}
