import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { lookupGstinDetails } from "@/lib/gst-lookup";
import type { Client } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ gstin: string }> }
) {
  try {
    const { gstin: rawGstin } = await context.params;
    const gstin = decodeURIComponent(rawGstin || "").trim().toUpperCase();
    const db = getDb();

    // 1. Check saved local client directory first so users never have to re-enter saved GSTINs
    const savedClient = db
      .prepare("SELECT * FROM clients WHERE UPPER(TRIM(gstin)) = ? LIMIT 1")
      .get(gstin) as unknown as Client | undefined;

    // Fetch previous billing & payment history associated with this GSTIN
    const historyDocs = db
      .prepare(
        `SELECT id, doc_type, doc_number, doc_date, due_date, grand_total, amount_paid, balance_due, payment_status
         FROM documents
         WHERE ${savedClient ? "client_id = ? OR UPPER(TRIM(client_gstin)) = ?" : "UPPER(TRIM(client_gstin)) = ?"}
         ORDER BY doc_date DESC, created_at DESC
         LIMIT 15`
      )
      .all(...(savedClient ? [savedClient.id, gstin] : [gstin])) as Array<{
        id: string;
        doc_type: string;
        doc_number: string;
        doc_date: string;
        due_date: string;
        grand_total: number;
        amount_paid: number;
        balance_due: number;
        payment_status: string;
      }>;

    const recentPayments = savedClient
      ? (db
          .prepare(
            `SELECT p.id, p.document_id, d.doc_number, p.payment_date, p.amount, p.payment_mode, p.reference_no
             FROM payments p
             LEFT JOIN documents d ON d.id = p.document_id
             WHERE p.client_id = ?
             ORDER BY p.payment_date DESC, p.created_at DESC
             LIMIT 10`
          )
          .all(savedClient.id) as Array<{
            id: string;
            document_id: string;
            doc_number: string | null;
            payment_date: string;
            amount: number;
            payment_mode: string;
            reference_no: string;
          }>)
      : [];

    const invoiceSummary = historyDocs.reduce(
      (acc, d) => {
        if (d.doc_type === "TAX_INVOICE") {
          acc.total_billed += d.grand_total || 0;
          acc.total_paid += d.amount_paid || 0;
          acc.pending_balance += d.balance_due || 0;
          acc.invoice_count += 1;
        } else if (d.doc_type === "QUOTATION") {
          acc.quotation_count += 1;
        } else if (d.doc_type === "DELIVERY_CHALLAN") {
          acc.challan_count += 1;
        }
        return acc;
      },
      {
        total_billed: 0,
        total_paid: 0,
        pending_balance: 0,
        invoice_count: 0,
        quotation_count: 0,
        challan_count: 0,
      }
    );

    if (savedClient) {
      return NextResponse.json({
        valid: true,
        savedClient,
        data: {
          gstin: savedClient.gstin,
          legal_name: savedClient.legal_name,
          trade_name: savedClient.trade_name || savedClient.legal_name,
          billing_address: savedClient.billing_address,
          city: savedClient.city,
          state: savedClient.state,
          state_code: savedClient.state_code,
          pincode: savedClient.pincode,
          status: "Active (Saved Client)",
          source: "saved_client" as const,
        },
        history: {
          summary: invoiceSummary,
          documents: historyDocs,
          recentPayments,
        },
      });
    }

    const result = await lookupGstinDetails(gstin);

    if (!result.valid) {
      return NextResponse.json(
        { valid: false, error: result.error || "Invalid GSTIN" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ...result,
      savedClient: null,
      history: {
        summary: invoiceSummary,
        documents: historyDocs,
        recentPayments,
      },
    });
  } catch (err) {
    console.error("GSTIN lookup error:", err);
    return NextResponse.json(
      { valid: false, error: "GSTIN verification service error" },
      { status: 500 }
    );
  }
}
