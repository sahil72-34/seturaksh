import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb, generateNextDocNumber } from "@/lib/db";
import { addDaysISO, todayISO } from "@/lib/gst-utils";
import type { BillingDocument, DocumentItem, DocumentType } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_CONVERSIONS: Record<DocumentType, DocumentType[]> = {
  QUOTATION: ["TAX_INVOICE"],
  TAX_INVOICE: ["DELIVERY_CHALLAN", "CREDIT_NOTE"],
  DELIVERY_CHALLAN: ["TAX_INVOICE"],
  CREDIT_NOTE: [],
};

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const { id } = await context.params;
    const body = await req.json();
    const targetType = body.target_type as DocumentType;

    const source = db
      .prepare("SELECT * FROM documents WHERE id = ?")
      .get(id) as unknown as BillingDocument | undefined;

    if (!source) {
      return NextResponse.json(
        { error: "Source document not found" },
        { status: 404 }
      );
    }

    const allowed = ALLOWED_CONVERSIONS[source.doc_type] || [];
    if (!allowed.includes(targetType)) {
      return NextResponse.json(
        {
          error: `Conversion from ${source.doc_type} to ${targetType} is not supported`,
        },
        { status: 400 }
      );
    }

    const sourceItems = db
      .prepare(
        "SELECT * FROM document_items WHERE document_id = ? ORDER BY sort_order ASC"
      )
      .all(id) as unknown as DocumentItem[];

    const newId = `doc_${crypto.randomUUID().slice(0, 10)}`;
    const newNumber = generateNextDocNumber(db, targetType);
    const today = todayISO();
    const dueDate =
      targetType === "TAX_INVOICE" ? addDaysISO(today, 15) : "";
    const paymentStatus = targetType === "TAX_INVOICE" ? "PENDING" : "NA";
    const balanceDue = targetType === "TAX_INVOICE" ? source.grand_total : 0;
    const now = new Date().toISOString();

    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `INSERT INTO documents (
          id, doc_type, doc_number, doc_date, due_date, client_id, client_name,
          client_gstin, client_address, client_shipping_address, client_state,
          client_state_code, client_pincode, place_of_supply, is_inter_state,
          po_number, eway_bill_no, vehicle_no, subtotal, total_discount,
          taxable_total, cgst_total, sgst_total, igst_total, round_off,
          grand_total, amount_paid, balance_due, payment_status, notes, terms,
          converted_from_id, converted_to_id, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )`
      ).run(
        newId,
        targetType,
        newNumber,
        today,
        dueDate,
        source.client_id,
        source.client_name,
        source.client_gstin,
        source.client_address,
        source.client_shipping_address,
        source.client_state,
        source.client_state_code,
        source.client_pincode,
        source.place_of_supply,
        source.is_inter_state,
        source.po_number,
        source.eway_bill_no,
        source.vehicle_no,
        source.subtotal,
        source.total_discount,
        source.taxable_total,
        source.cgst_total,
        source.sgst_total,
        source.igst_total,
        source.round_off,
        source.grand_total,
        0,
        balanceDue,
        paymentStatus,
        source.notes
          ? `${source.notes} (Converted from ${source.doc_number})`
          : `Converted from ${source.doc_number}`,
        source.terms,
        source.id,
        null,
        now,
        now
      );

      const insertItem = db.prepare(
        `INSERT INTO document_items (
          id, document_id, sort_order, description, hsn_sac, quantity, unit,
          rate, discount_percent, gst_rate, taxable_value, cgst_amount,
          sgst_amount, igst_amount, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const it of sourceItems) {
        insertItem.run(
          `itm_${crypto.randomUUID().slice(0, 8)}`,
          newId,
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

      db.prepare(
        "UPDATE documents SET converted_to_id = ?, updated_at = ? WHERE id = ?"
      ).run(newId, now, source.id);

      db.exec("COMMIT");
    } catch (innerErr) {
      db.exec("ROLLBACK");
      throw innerErr;
    }

    const converted = db.prepare("SELECT * FROM documents WHERE id = ?").get(newId);
    return NextResponse.json({ document: converted }, { status: 201 });
  } catch (err) {
    console.error("Convert document error:", err);
    return NextResponse.json(
      { error: "Failed to convert document" },
      { status: 500 }
    );
  }
}
