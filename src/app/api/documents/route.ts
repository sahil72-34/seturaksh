import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb, generateNextDocNumber, syncOverdueStatuses } from "@/lib/db";
import {
  addDaysISO,
  calculateDocumentTotals,
  computeInvoiceStatus,
  getDateRangeForPreset,
  round2,
  todayISO,
} from "@/lib/gst-utils";
import { extractStateFromGstin, getStateByName } from "@/lib/indian-states";
import type {
  CompanySettings,
  DatePreset,
  DocumentItem,
  DocumentType,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    syncOverdueStatuses();

    const sp = req.nextUrl.searchParams;
    const search = sp.get("search")?.trim() || "";
    const docType = sp.get("doc_type")?.trim() || "ALL";
    const clientId = sp.get("client_id")?.trim() || "";
    const paymentStatus = sp.get("payment_status")?.trim() || "ALL";
    const datePreset = (sp.get("date_preset")?.trim() || "ALL") as DatePreset;
    const startDateParam = sp.get("start_date")?.trim() || "";
    const endDateParam = sp.get("end_date")?.trim() || "";
    const fyYearParam = sp.get("fy_year")
      ? parseInt(sp.get("fy_year")!, 10)
      : undefined;

    const { startDate, endDate } = getDateRangeForPreset(
      datePreset,
      startDateParam,
      endDateParam,
      fyYearParam
    );

    const where: string[] = ["1=1"];
    const params: (string | number)[] = [];

    if (docType && docType !== "ALL") {
      where.push("d.doc_type = ?");
      params.push(docType);
    }

    if (clientId && clientId !== "ALL") {
      where.push("d.client_id = ?");
      params.push(clientId);
    }

    if (paymentStatus && paymentStatus !== "ALL") {
      where.push("d.payment_status = ?");
      params.push(paymentStatus);
    }

    if (startDate) {
      where.push("d.doc_date >= ?");
      params.push(startDate);
    }

    if (endDate) {
      where.push("d.doc_date <= ?");
      params.push(endDate);
    }

    if (search) {
      where.push(
        "(d.doc_number LIKE ? OR d.client_name LIKE ? OR d.client_gstin LIKE ? OR d.po_number LIKE ? OR d.notes LIKE ?)"
      );
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }

    const sql = `
      SELECT d.*, src.doc_number AS converted_from_number
      FROM documents d
      LEFT JOIN documents src ON src.id = d.converted_from_id
      WHERE ${where.join(" AND ")}
      ORDER BY d.doc_date DESC, d.created_at DESC
    `;

    const documents = db.prepare(sql).all(...params);
    return NextResponse.json({ documents, appliedRange: { startDate, endDate } });
  } catch (err) {
    console.error("Documents GET error:", err);
    return NextResponse.json(
      { error: "Failed to query documents" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();

    const docType = body.doc_type as DocumentType;
    if (!["QUOTATION", "TAX_INVOICE", "DELIVERY_CHALLAN", "CREDIT_NOTE"].includes(docType)) {
      return NextResponse.json(
        { error: "Invalid document type" },
        { status: 400 }
      );
    }

    const settings = db
      .prepare("SELECT * FROM company_settings WHERE id = 1")
      .get() as unknown as CompanySettings;

    const now = new Date().toISOString();
    let clientId = String(body.client_id || "").trim();

    // Auto-save client profile if inline client details were supplied without an existing ID
    if (!clientId && body.client_payload) {
      const cp = body.client_payload;
      const legalName = String(cp.legal_name || "").trim();
      if (!legalName) {
        return NextResponse.json(
          { error: "Client legal name is required" },
          { status: 400 }
        );
      }

      const gstin = String(cp.gstin || "").trim().toUpperCase();
      if (gstin) {
        const existingByGstin = db
          .prepare("SELECT id FROM clients WHERE gstin = ?")
          .get(gstin) as { id: string } | undefined;
        if (existingByGstin) {
          clientId = existingByGstin.id;
        }
      }

      if (!clientId) {
        const derived = gstin ? extractStateFromGstin(gstin) : null;
        const stateObj = cp.state ? getStateByName(String(cp.state)) : null;
        const cState = String(cp.state || derived?.name || settings.state).trim();
        const cCode = String(
          cp.state_code || stateObj?.code || derived?.code || settings.state_code
        )
          .trim()
          .padStart(2, "0");

        clientId = `cli_${crypto.randomUUID().slice(0, 10)}`;
        db.prepare(
          `INSERT INTO clients (
            id, gstin, legal_name, trade_name, billing_address, shipping_address,
            city, state, state_code, pincode, contact_person, phone, email,
            gst_verified, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          clientId,
          gstin,
          legalName,
          String(cp.trade_name || legalName).trim(),
          String(cp.billing_address || "").trim(),
          String(cp.shipping_address || cp.billing_address || "").trim(),
          String(cp.city || "").trim(),
          cState,
          cCode,
          String(cp.pincode || "").trim(),
          String(cp.contact_person || "").trim(),
          String(cp.phone || "").trim(),
          String(cp.email || "").trim(),
          cp.gst_verified ? 1 : 0,
          String(cp.notes || "").trim(),
          now,
          now
        );
      }
    }

    if (!clientId) {
      return NextResponse.json(
        { error: "Please select or create a client" },
        { status: 400 }
      );
    }

    const client = db
      .prepare("SELECT * FROM clients WHERE id = ?")
      .get(clientId) as Record<string, string> | undefined;

    if (!client) {
      return NextResponse.json({ error: "Selected client not found" }, { status: 404 });
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: "At least one line item is required" },
        { status: 400 }
      );
    }

    const clientState = String(body.client_state || client.state || settings.state).trim();
    const clientStateCode = String(
      body.client_state_code || client.state_code || settings.state_code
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

    const docDate = String(body.doc_date || todayISO()).trim();
    const dueDate =
      docType === "DELIVERY_CHALLAN"
        ? String(body.due_date || "").trim()
        : String(body.due_date || addDaysISO(docDate, 15)).trim();

    const docNumber =
      String(body.doc_number || "").trim() || generateNextDocNumber(db, docType);

    const amountPaid = docType === "TAX_INVOICE" ? round2(Number(body.amount_paid) || 0) : 0;
    const balanceDue =
      docType === "TAX_INVOICE" ? round2(Math.max(0, totals.grand_total - amountPaid)) : 0;
    const paymentStatus = computeInvoiceStatus(
      docType,
      totals.grand_total,
      amountPaid,
      dueDate
    );

    const docId = `doc_${crypto.randomUUID().slice(0, 10)}`;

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
        docId,
        docType,
        docNumber,
        docDate,
        dueDate,
        clientId,
        String(body.client_name || client.legal_name).trim(),
        String(body.client_gstin ?? client.gstin ?? "").trim().toUpperCase(),
        String(
          body.client_address ??
            [client.billing_address, client.city].filter(Boolean).join(", ")
        ).trim(),
        String(
          body.client_shipping_address ??
            [client.shipping_address || client.billing_address, client.city]
              .filter(Boolean)
              .join(", ")
        ).trim(),
        clientState,
        clientStateCode,
        String(body.client_pincode ?? client.pincode ?? "").trim(),
        String(body.place_of_supply || `${clientState} (${clientStateCode})`).trim(),
        isInterState ? 1 : 0,
        String(body.po_number || "").trim(),
        String(body.eway_bill_no || "").trim(),
        String(body.vehicle_no || "").trim(),
        totals.subtotal,
        totals.total_discount,
        totals.taxable_total,
        totals.cgst_total,
        totals.sgst_total,
        totals.igst_total,
        totals.round_off,
        totals.grand_total,
        amountPaid,
        balanceDue,
        paymentStatus,
        String(body.notes || "").trim(),
        String(body.terms ?? settings.terms_and_conditions ?? "").trim(),
        body.converted_from_id ? String(body.converted_from_id) : null,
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

      for (const it of totals.items) {
        insertItem.run(
          `itm_${crypto.randomUUID().slice(0, 8)}`,
          docId,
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

    const created = db.prepare("SELECT * FROM documents WHERE id = ?").get(docId);
    const items = db
      .prepare("SELECT * FROM document_items WHERE document_id = ? ORDER BY sort_order ASC")
      .all(docId);

    return NextResponse.json(
      { document: { ...created, items } },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("Documents POST error:", err);
    const msg = err instanceof Error ? err.message : "Failed to create document";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
