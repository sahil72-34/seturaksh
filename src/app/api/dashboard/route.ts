import { NextResponse } from "next/server";
import { getDb, syncOverdueStatuses } from "@/lib/db";
import { round2 } from "@/lib/gst-utils";
import type {
  BillingDocument,
  DashboardMonthlyPoint,
  DashboardTopClient,
  PaymentStatus,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    syncOverdueStatuses();

    const now = new Date();
    const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}`;
    const monthLabel = now.toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
    });

    const invoiceStats = db
      .prepare(
        `SELECT
          COALESCE(SUM(grand_total), 0) as totalSales,
          COALESCE(SUM(amount_paid), 0) as amountReceived,
          COALESCE(SUM(balance_due), 0) as pendingBalance,
          COUNT(*) as totalInvoicesCount
        FROM documents
        WHERE doc_type = 'TAX_INVOICE'`
      )
      .get() as {
      totalSales: number;
      amountReceived: number;
      pendingBalance: number;
      totalInvoicesCount: number;
    };

    const creditNoteStats = db
      .prepare(
        `SELECT
          COALESCE(SUM(grand_total), 0) as creditNotesTotal,
          COALESCE(SUM(taxable_total), 0) as cnTaxable,
          COALESCE(SUM(cgst_total), 0) as cnCgst,
          COALESCE(SUM(sgst_total), 0) as cnSgst,
          COALESCE(SUM(igst_total), 0) as cnIgst,
          COUNT(*) as totalCreditNotesCount
        FROM documents
        WHERE doc_type = 'CREDIT_NOTE'`
      )
      .get() as {
      creditNotesTotal: number;
      cnTaxable: number;
      cnCgst: number;
      cnSgst: number;
      cnIgst: number;
      totalCreditNotesCount: number;
    };

    const gstSummaryRaw = db
      .prepare(
        `SELECT
          COALESCE(SUM(taxable_total), 0) as taxableTotal,
          COALESCE(SUM(cgst_total), 0) as cgstTotal,
          COALESCE(SUM(sgst_total), 0) as sgstTotal,
          COALESCE(SUM(igst_total), 0) as igstTotal
        FROM documents
        WHERE doc_type = 'TAX_INVOICE'`
      )
      .get() as {
      taxableTotal: number;
      cgstTotal: number;
      sgstTotal: number;
      igstTotal: number;
    };

    const gstSummary = {
      taxableTotal: round2(Math.max(0, gstSummaryRaw.taxableTotal - creditNoteStats.cnTaxable)),
      cgstTotal: round2(Math.max(0, gstSummaryRaw.cgstTotal - creditNoteStats.cnCgst)),
      sgstTotal: round2(Math.max(0, gstSummaryRaw.sgstTotal - creditNoteStats.cnSgst)),
      igstTotal: round2(Math.max(0, gstSummaryRaw.igstTotal - creditNoteStats.cnIgst)),
    };

    const monthInvGst = db
      .prepare(
        `SELECT
          COALESCE(SUM(taxable_total), 0) as taxableTotal,
          COALESCE(SUM(cgst_total), 0) as cgstTotal,
          COALESCE(SUM(sgst_total), 0) as sgstTotal,
          COALESCE(SUM(igst_total), 0) as igstTotal
        FROM documents
        WHERE doc_type = 'TAX_INVOICE' AND substr(doc_date, 1, 7) = ?`
      )
      .get(currentYm) as {
      taxableTotal: number;
      cgstTotal: number;
      sgstTotal: number;
      igstTotal: number;
    };

    const monthCnGst = db
      .prepare(
        `SELECT
          COALESCE(SUM(taxable_total), 0) as taxableTotal,
          COALESCE(SUM(cgst_total), 0) as cgstTotal,
          COALESCE(SUM(sgst_total), 0) as sgstTotal,
          COALESCE(SUM(igst_total), 0) as igstTotal
        FROM documents
        WHERE doc_type = 'CREDIT_NOTE' AND substr(doc_date, 1, 7) = ?`
      )
      .get(currentYm) as {
      taxableTotal: number;
      cgstTotal: number;
      sgstTotal: number;
      igstTotal: number;
    };

    const monthlyGstSummary = {
      monthLabel,
      taxableTotal: round2(Math.max(0, monthInvGst.taxableTotal - monthCnGst.taxableTotal)),
      cgstTotal: round2(Math.max(0, monthInvGst.cgstTotal - monthCnGst.cgstTotal)),
      sgstTotal: round2(Math.max(0, monthInvGst.sgstTotal - monthCnGst.sgstTotal)),
      igstTotal: round2(Math.max(0, monthInvGst.igstTotal - monthCnGst.igstTotal)),
    };

    const expenseStats = db
      .prepare(
        `SELECT
          COALESCE(SUM(amount), 0) as totalExpenses,
          COALESCE(SUM(CASE WHEN substr(expense_date, 1, 7) = ? THEN amount ELSE 0 END), 0) as monthExpenses
        FROM expenses`
      )
      .get(currentYm) as { totalExpenses: number; monthExpenses: number };

    const netProfit = round2(
      invoiceStats.totalSales -
        creditNoteStats.creditNotesTotal -
        expenseStats.totalExpenses
    );

    const overdueStats = db
      .prepare(
        `SELECT
          COALESCE(SUM(balance_due), 0) as overdueAmount,
          COUNT(*) as overdueCount
        FROM documents
        WHERE doc_type = 'TAX_INVOICE' AND payment_status = 'OVERDUE'`
      )
      .get() as { overdueAmount: number; overdueCount: number };

    const qtCount = (
      db
        .prepare("SELECT COUNT(*) as c FROM documents WHERE doc_type = 'QUOTATION'")
        .get() as { c: number }
    ).c;

    const dcCount = (
      db
        .prepare("SELECT COUNT(*) as c FROM documents WHERE doc_type = 'DELIVERY_CHALLAN'")
        .get() as { c: number }
    ).c;

    const clientCount = (
      db.prepare("SELECT COUNT(*) as c FROM clients").get() as { c: number }
    ).c;

    const unmatchedBankCount = (
      db
        .prepare(
          "SELECT COUNT(*) as c FROM bank_transactions WHERE match_status = 'UNMATCHED' AND credit_amount > 0"
        )
        .get() as { c: number }
    ).c;

    const company = db
      .prepare(
        "SELECT company_name, gstin, state, state_code, upi_id FROM company_settings WHERE id = 1"
      )
      .get() as
      | {
          company_name: string;
          gstin: string;
          state: string;
          state_code: string;
          upi_id: string;
        }
      | undefined;

    const statusRows = db
      .prepare(
        `SELECT
          payment_status as status,
          COUNT(*) as count,
          COALESCE(SUM(grand_total), 0) as amount
        FROM documents
        WHERE doc_type = 'TAX_INVOICE'
        GROUP BY payment_status`
      )
      .all() as { status: PaymentStatus; count: number; amount: number }[];

    const monthBuckets: DashboardMonthlyPoint[] = [];
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, "0");
      const monthKey = `${y}-${m}`;
      const label = dt.toLocaleDateString("en-IN", { month: "short" });
      monthBuckets.push({ monthKey, label, billed: 0, received: 0 });
    }

    const billedByMonth = db
      .prepare(
        `SELECT substr(doc_date, 1, 7) as ym, COALESCE(SUM(grand_total), 0) as total
         FROM documents
         WHERE doc_type = 'TAX_INVOICE'
         GROUP BY ym`
      )
      .all() as { ym: string; total: number }[];

    const paidByMonth = db
      .prepare(
        `SELECT substr(payment_date, 1, 7) as ym, COALESCE(SUM(amount), 0) as total
         FROM payments
         GROUP BY ym`
      )
      .all() as { ym: string; total: number }[];

    for (const bucket of monthBuckets) {
      const b = billedByMonth.find((r) => r.ym === bucket.monthKey);
      const p = paidByMonth.find((r) => r.ym === bucket.monthKey);
      if (b) bucket.billed = b.total;
      if (p) bucket.received = p.total;
    }

    const topClients = db
      .prepare(
        `SELECT
          c.id,
          c.legal_name,
          c.state,
          COALESCE(SUM(CASE WHEN d.doc_type = 'TAX_INVOICE' THEN d.grand_total ELSE 0 END), 0) as total_billed,
          COALESCE(SUM(CASE WHEN d.doc_type = 'TAX_INVOICE' THEN d.amount_paid ELSE 0 END), 0) as total_paid,
          COALESCE(SUM(CASE WHEN d.doc_type = 'TAX_INVOICE' THEN d.balance_due ELSE 0 END), 0) as pending_balance
        FROM clients c
        LEFT JOIN documents d ON d.client_id = c.id
        GROUP BY c.id
        ORDER BY total_billed DESC
        LIMIT 4`
      )
      .all() as unknown as DashboardTopClient[];

    const recentInvoices = db
      .prepare(
        `SELECT d.*, c.phone as client_phone
         FROM documents d
         LEFT JOIN clients c ON c.id = d.client_id
         WHERE d.doc_type = 'TAX_INVOICE'
         ORDER BY d.doc_date DESC, d.created_at DESC
         LIMIT 5`
      )
      .all() as unknown as (BillingDocument & { client_phone?: string })[];

    const recentBills = db
      .prepare(
        `SELECT d.*, c.phone as client_phone
         FROM documents d
         LEFT JOIN clients c ON c.id = d.client_id
         ORDER BY d.doc_date DESC, d.created_at DESC
         LIMIT 15`
      )
      .all() as unknown as (BillingDocument & { client_phone?: string })[];

    return NextResponse.json({
      ...invoiceStats,
      ...overdueStats,
      totalExpenses: expenseStats.totalExpenses,
      monthExpenses: expenseStats.monthExpenses,
      creditNotesTotal: creditNoteStats.creditNotesTotal,
      netProfit,
      totalQuotationsCount: qtCount,
      totalChallansCount: dcCount,
      totalCreditNotesCount: creditNoteStats.totalCreditNotesCount,
      totalClientsCount: clientCount,
      unmatchedBankCount,
      company: company ?? null,
      gstSummary,
      monthlyGstSummary,
      statusBreakdown: statusRows,
      monthlySeries: monthBuckets,
      topClients,
      recentInvoices,
      recentBills,
    });
  } catch (err) {
    console.error("Dashboard GET error:", err);
    return NextResponse.json(
      { error: "Failed to load dashboard data" },
      { status: 500 }
    );
  }
}
