import crypto from "node:crypto";
import QRCode from "qrcode";
import { NextRequest, NextResponse } from "next/server";
import { getDb, syncOverdueStatuses } from "@/lib/db";
import { logActivity, rejectIfSubAdmin } from "@/lib/rbac-db";
import {
  calculateDocumentTotals,
  computeInvoiceStatus,
  round2,
} from "@/lib/gst-utils";
import type {
  BillingDocument,
  CompanySettings,
  DocumentItem,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    syncOverdueStatuses();
    const { id } = await context.params;

    const doc = db
      .prepare(
        `SELECT d.*, src.doc_number AS converted_from_number,
                c.email AS client_email, c.phone AS client_phone
         FROM documents d
         LEFT JOIN documents src ON src.id = d.converted_from_id
         LEFT JOIN clients c ON c.id = d.client_id
         WHERE d.id = ?`
      )
      .get(id) as unknown as (BillingDocument & { client_email?: string; client_phone?: string }) | undefined;

    if (!doc) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    const items = db
      .prepare(
        "SELECT * FROM document_items WHERE document_id = ? ORDER BY sort_order ASC"
      )
      .all(id);

    const payments = db
      .prepare(
        "SELECT * FROM payments WHERE document_id = ? ORDER BY payment_date DESC, created_at DESC"
      )
      .all(id);

    const settings = db
      .prepare("SELECT * FROM company_settings WHERE id = 1")
      .get() as unknown as CompanySettings;

    let upiQrDataUrl = "";
    if (settings?.upi_id) {
      const amt =
        doc.doc_type === "TAX_INVOICE" && doc.balance_due > 0
          ? doc.balance_due
          : doc.grand_total;
      const upiUri = `upi://pay?pa=${encodeURIComponent(
        settings.upi_id
      )}&pn=${encodeURIComponent(settings.company_name)}&tn=${encodeURIComponent(
        doc.doc_number
      )}&am=${amt.toFixed(2)}&cu=INR`;
      try {
        upiQrDataUrl = await QRCode.toDataURL(upiUri, {
          width: 180,
          margin: 1,
        });
      } catch {
        upiQrDataUrl = "";
      }
    }

    return NextResponse.json({
      document: { ...doc, items, payments },
      company: settings,
      upiQrDataUrl,
    });
  } catch (err) {
    console.error("Document GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch document" },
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

    const existing = db
      .prepare("SELECT * FROM documents WHERE id = ?")
      .get(id) as unknown as BillingDocument | undefined;

    if (!existing) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    const settings = db
      .prepare("SELECT * FROM company_settings WHERE id = 1")
      .get() as unknown as CompanySettings;

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: "At least one line item is required" },
        { status: 400 }
      );
    }

    const clientState = String(
      body.client_state ?? existing.client_state
    ).trim();
    const clientStateCode = String(
      body.client_state_code ?? existing.client_state_code
    )
      .trim()
      .padStart(2, "0");

    const isInterState =
      typeof body.is_inter_state === "boolean"
        ? body.is_inter_state
        : clientStateCode !== settings.state_code;

    const totals = calculateDocumentTotals(
      rawItems.map((it: DocumentItem, idx: number) => ({
        sort_order: idx,
        description: String(it.description || "Item").trim(),
        hsn_sac: String(it.hsn_sac || "").trim(),
        quantity: Number(it.quantity) || 0,
        unit: String(it.unit || "Nos").trim(),
        rate: Number(it.rate) || 0,
        discount_percent: Number(it.discount_percent) || 0,
        gst_rate: Number(it.gst_rate ?? 18),
        taxable_value: 0,
        cgst_amount: 0,
        sgst_amount: 0,
        igst_amount: 0,
        line_total: 0,
      })),
      isInterState
    );

    const docDate = String(body.doc_date || existing.doc_date).trim();
    const dueDate = String(body.due_date ?? existing.due_date).trim();
    const amountPaid = existing.amount_paid;
    const balanceDue =
      existing.doc_type === "TAX_INVOICE"
        ? round2(Math.max(0, totals.grand_total - amountPaid))
        : 0;
    const paymentStatus = computeInvoiceStatus(
      existing.doc_type,
      totals.grand_total,
      amountPaid,
      dueDate
    );

    const now = new Date().toISOString();

    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `UPDATE documents SET
          doc_number = ?,
          doc_date = ?,
          due_date = ?,
          client_id = ?,
          client_name = ?,
          client_gstin = ?,
          client_address = ?,
          client_shipping_address = ?,
          client_state = ?,
          client_state_code = ?,
          client_pincode = ?,
          place_of_supply = ?,
          is_inter_state = ?,
          po_number = ?,
          eway_bill_no = ?,
          vehicle_no = ?,
          subtotal = ?,
          total_discount = ?,
          taxable_total = ?,
          cgst_total = ?,
          sgst_total = ?,
          igst_total = ?,
          round_off = ?,
          grand_total = ?,
          balance_due = ?,
          payment_status = ?,
          notes = ?,
          terms = ?,
          updated_at = ?
        WHERE id = ?`
      ).run(
        String(body.doc_number || existing.doc_number).trim(),
        docDate,
        dueDate,
        String(body.client_id || existing.client_id).trim(),
        String(body.client_name ?? existing.client_name).trim(),
        String(body.client_gstin ?? existing.client_gstin)
          .trim()
          .toUpperCase(),
        String(body.client_address ?? existing.client_address).trim(),
        String(
          body.client_shipping_address ?? existing.client_shipping_address
        ).trim(),
        clientState,
        clientStateCode,
        String(body.client_pincode ?? existing.client_pincode).trim(),
        String(
          body.place_of_supply || `${clientState} (${clientStateCode})`
        ).trim(),
        isInterState ? 1 : 0,
        String(body.po_number ?? existing.po_number).trim(),
        String(body.eway_bill_no ?? existing.eway_bill_no).trim(),
        String(body.vehicle_no ?? existing.vehicle_no).trim(),
        totals.subtotal,
        totals.total_discount,
        totals.taxable_total,
        totals.cgst_total,
        totals.sgst_total,
        totals.igst_total,
        totals.round_off,
        totals.grand_total,
        balanceDue,
        paymentStatus,
        String(body.notes ?? existing.notes).trim(),
        String(body.terms ?? existing.terms).trim(),
        now,
        id
      );

      db.prepare("DELETE FROM document_items WHERE document_id = ?").run(id);
      const insertItem = db.prepare(
        `INSERT INTO document_items (
          id, document_id, sort_order, description, hsn_sac, quantity, unit,
          rate, discount_percent, gst_rate, taxable_value, cgst_amount,
          sgst_amount, igst_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const it of totals.items) {
        insertItem.run(
          `itm_${crypto.randomUUID().slice(0, 8)}`,
          id,
          it.sort_order,
          it.description,
          it.hsn_sac,
          it.quantity,
          it.unit,
          it.rate,
          it.discount_percent,
          it.gst_rate,
          it.taxable_value,
          it.cgst_amount,
          it.sgst_amount,
          it.igst_amount,
          it.line_total
        );
      }

      db.exec("COMMIT");
    } catch (innerErr) {
      db.exec("ROLLBACK");
      throw innerErr;
    }

    const updated = db.prepare("SELECT * FROM documents WHERE id = ?").get(id);
    const items = db
      .prepare("SELECT * FROM document_items WHERE document_id = ? ORDER BY sort_order ASC")
      .all(id);

    return NextResponse.json({ document: { ...updated, items } });
  } catch (err) {
    console.error("Document PUT error:", err);
    return NextResponse.json(
      { error: "Failed to update document" },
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
    db.prepare("DELETE FROM documents WHERE id = ?").run(id);
    logActivity(db, {
      user_email: req.headers.get("x-user-email") || "admin@portal.com",
      user_name: req.headers.get("x-user-name") || "Admin",
      user_role: req.headers.get("x-user-role") || "admin",
      action: "DELETE_DOCUMENT",
      target: id,
      details: "Permanently deleted document",
    });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("Document DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete document" },
      { status: 500 }
    );
  }
}
