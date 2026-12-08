import crypto from "node:crypto";
import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { getDb, syncOverdueStatuses } from "@/lib/db";
import { computeInvoiceStatus, round2, todayISO } from "@/lib/gst-utils";
import type { BankTransaction, BillingDocument } from "@/lib/types";

export const dynamic = "force-dynamic";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeDateString(raw: unknown): string {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, "0");
    const d = String(raw.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(raw ?? "").trim();
  if (!s) return todayISO();

  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const mon = dmy[2].padStart(2, "0");
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yr}-${mon}-${day}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return todayISO();
}

function parseAmount(raw: unknown): number {
  if (typeof raw === "number") return round2(raw);
  const cleaned = String(raw ?? "")
    .replace(/[₹,\s]/g, "")
    .replace(/[^0-9.-]/g, "");
  const n = parseFloat(cleaned);
  return Number.isNaN(n) ? 0 : round2(Math.abs(n));
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return normalizeDateString(val);
  if (typeof val === "object" && val !== null) {
    const v = val as Record<string, unknown>;
    if (v.result !== undefined) return cellToString(v.result);
    if (v.text !== undefined) return String(v.text);
    if (Array.isArray(v.richText)) {
      return v.richText.map((r: { text?: string }) => r.text || "").join("");
    }
  }
  return String(val).trim();
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const lower = headers.map((h) => h.toLowerCase().trim());
  for (const cand of candidates) {
    const idx = lower.findIndex((h) => h === cand || h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

function suggestInvoiceMatch(
  txn: BankTransaction,
  pendingInvoices: BillingDocument[]
): {
  suggested_document_id: string | null;
  suggested_doc_number: string | null;
  suggested_client_name: string | null;
  suggested_confidence: "HIGH" | "MEDIUM" | "LOW" | null;
  suggested_reason: string | null;
} {
  if (txn.credit_amount <= 0 || txn.match_status !== "UNMATCHED") {
    return {
      suggested_document_id: null,
      suggested_doc_number: null,
      suggested_client_name: null,
      suggested_confidence: null,
      suggested_reason: null,
    };
  }

  const haystack = `${txn.description} ${txn.reference_no}`.toLowerCase();
  let bestScore = 0;
  let bestDoc: BillingDocument | null = null;
  let bestReason = "";

  for (const inv of pendingInvoices) {
    let score = 0;
    const reasons: string[] = [];

    const exactBalance = Math.abs(txn.credit_amount - inv.balance_due) < 1;
    const exactGrand = Math.abs(txn.credit_amount - inv.grand_total) < 1;

    if (exactBalance) {
      score += 50;
      reasons.push("Exact balance match");
    } else if (exactGrand) {
      score += 40;
      reasons.push("Exact invoice total match");
    } else if (txn.credit_amount < inv.balance_due && txn.credit_amount > 0) {
      score += 10;
    }

    if (inv.doc_number && haystack.includes(inv.doc_number.toLowerCase())) {
      score += 45;
      reasons.push(`Mentions ${inv.doc_number}`);
    }

    const clientWords = inv.client_name
      .toLowerCase()
      .split(/[\s.,&]+/)
      .filter((w) => w.length >= 4 && !["pvt", "ltd", "limited", "india", "works", "systems"].includes(w));

    const matchedWord = clientWords.find((w) => haystack.includes(w));
    if (matchedWord) {
      score += 35;
      reasons.push(`Client keyword "${matchedWord}"`);
    }

    if (score > bestScore) {
      bestScore = score;
      bestDoc = inv;
      bestReason = reasons.join(" + ");
    }
  }

  if (!bestDoc || bestScore < 35) {
    return {
      suggested_document_id: null,
      suggested_doc_number: null,
      suggested_client_name: null,
      suggested_confidence: null,
      suggested_reason: null,
    };
  }

  return {
    suggested_document_id: bestDoc.id,
    suggested_doc_number: bestDoc.doc_number,
    suggested_client_name: bestDoc.client_name,
    suggested_confidence:
      bestScore >= 75 ? "HIGH" : bestScore >= 50 ? "MEDIUM" : "LOW",
    suggested_reason: bestReason || "Amount / description similarity",
  };
}

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    syncOverdueStatuses();

    // Optional sample CSV download
    if (req.nextUrl.searchParams.get("sample") === "csv") {
      const pending = db
        .prepare(
          `SELECT doc_number, client_name, balance_due
           FROM documents
           WHERE doc_type = 'TAX_INVOICE' AND balance_due > 0
           ORDER BY doc_date DESC`
        )
        .all() as { doc_number: string; client_name: string; balance_due: number }[];

      const today = todayISO();
      const rows = [
        ["Txn Date", "Description", "Reference No", "Credit", "Debit", "Balance"],
        ...pending.map((p, i) => [
          today,
          `NEFT CR-${p.client_name.split(" ")[0].toUpperCase()} REF ${p.doc_number}`,
          `UTR2026000${i + 101}`,
          p.balance_due.toFixed(2),
          "0.00",
          (250000 + p.balance_due).toFixed(2),
        ]),
        [
          today,
          "UPI/CR/99881122/MISC CONSULTING",
          "UPI99881122",
          "12500.00",
          "0.00",
          "262500.00",
        ],
      ];

      const csvContent = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
      return new NextResponse(csvContent, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="sample-bank-statement.csv"',
        },
      });
    }

    const matchedInvoices = db
      .prepare(
        `SELECT d.*, bt.txn_date AS matched_txn_date, bt.reference_no AS matched_ref_no, bt.credit_amount AS matched_credit_amount
         FROM documents d
         LEFT JOIN bank_transactions bt ON bt.matched_document_id = d.id AND bt.match_status = 'MATCHED'
         WHERE d.doc_type = 'TAX_INVOICE' AND (d.payment_status = 'PAID' OR bt.id IS NOT NULL)
         ORDER BY d.doc_date DESC`
      )
      .all();

    const pendingInvoices = db
      .prepare(
        `SELECT * FROM documents
         WHERE doc_type = 'TAX_INVOICE'
           AND balance_due > 0.01
           AND payment_status IN ('PENDING', 'PARTIAL', 'OVERDUE')
         ORDER BY due_date ASC, doc_date DESC`
      )
      .all() as unknown as BillingDocument[];

    const rawTxns = db
      .prepare(
        `SELECT bt.*, d.doc_number AS matched_doc_number, d.client_name AS matched_client_name
         FROM bank_transactions bt
         LEFT JOIN documents d ON d.id = bt.matched_document_id
         ORDER BY bt.txn_date DESC, bt.created_at DESC`
      )
      .all() as unknown as BankTransaction[];

    const transactions = rawTxns.map((t) => ({
      ...t,
      ...suggestInvoiceMatch(t, pendingInvoices),
    }));

    return NextResponse.json({
      matchedInvoices,
      pendingInvoices,
      transactions,
    });
  } catch (err) {
    console.error("Reconciliation GET error:", err);
    return NextResponse.json(
      { error: "Failed to load reconciliation data" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const contentType = req.headers.get("content-type") || "";

    // File upload import (multipart/form-data)
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      if (!file) {
        return NextResponse.json(
          { error: "Please attach a .xlsx or .csv bank statement file" },
          { status: 400 }
        );
      }

      const fileName = file.name.toLowerCase();
      const buffer = Buffer.from(await file.arrayBuffer());
      let rows: string[][] = [];

      if (fileName.endsWith(".csv")) {
        const text = buffer.toString("utf-8").replace(/^\uFEFF/, "");
        const lines = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        rows = lines.map(parseCsvLine);
      } else if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
        const sheet = workbook.worksheets[0];
        if (!sheet) {
          return NextResponse.json(
            { error: "Excel workbook has no sheets" },
            { status: 400 }
          );
        }
        sheet.eachRow((row) => {
          const vals: string[] = [];
          row.eachCell({ includeEmpty: true }, (cell, colNum) => {
            vals[colNum - 1] = cellToString(cell.value);
          });
          if (vals.some((v) => v !== "")) rows.push(vals);
        });
      } else {
        return NextResponse.json(
          { error: "Unsupported file format. Upload .xlsx or .csv" },
          { status: 400 }
        );
      }

      if (rows.length < 2) {
        return NextResponse.json(
          { error: "Statement file must include a header row and at least one transaction" },
          { status: 400 }
        );
      }

      // Find header row (first row containing date/description/credit/amount)
      let headerIdx = 0;
      for (let i = 0; i < Math.min(rows.length, 10); i++) {
        const joined = rows[i].join(" ").toLowerCase();
        if (
          (joined.includes("date") || joined.includes("txn")) &&
          (joined.includes("description") ||
            joined.includes("narration") ||
            joined.includes("particular") ||
            joined.includes("credit") ||
            joined.includes("deposit") ||
            joined.includes("amount"))
        ) {
          headerIdx = i;
          break;
        }
      }

      const headers = rows[headerIdx];
      const dateCol = findColumnIndex(headers, ["txn date", "transaction date", "value date", "date"]);
      const descCol = findColumnIndex(headers, ["description", "narration", "particulars", "remarks", "details"]);
      const refCol = findColumnIndex(headers, ["reference", "ref no", "utr", "chq", "cheque"]);
      const creditCol = findColumnIndex(headers, ["credit", "deposit", "cr amount", "cr"]);
      const debitCol = findColumnIndex(headers, ["debit", "withdrawal", "dr amount", "dr"]);
      const amountCol = findColumnIndex(headers, ["amount"]);
      const typeCol = findColumnIndex(headers, ["type", "dr/cr", "cr/dr"]);
      const balCol = findColumnIndex(headers, ["balance", "closing balance"]);

      const batchId = `batch_${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      let importedCount = 0;

      const insertStmt = db.prepare(
        `INSERT INTO bank_transactions (
          id, import_batch_id, txn_date, description, reference_no,
          credit_amount, debit_amount, balance, match_status, matched_document_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UNMATCHED', NULL, ?)`
      );

      db.exec("BEGIN IMMEDIATE");
      try {
        for (let i = headerIdx + 1; i < rows.length; i++) {
          const r = rows[i];
          const desc = descCol >= 0 ? (r[descCol] || "") : r.join(" ");
          if (!desc && r.every((c) => !c)) continue;

          let credit = creditCol >= 0 ? parseAmount(r[creditCol]) : 0;
          let debit = debitCol >= 0 ? parseAmount(r[debitCol]) : 0;

          if (credit === 0 && debit === 0 && amountCol >= 0) {
            const amt = parseAmount(r[amountCol]);
            const tp = typeCol >= 0 ? (r[typeCol] || "").toLowerCase() : "cr";
            if (tp.includes("dr") || tp.includes("debit")) {
              debit = amt;
            } else {
              credit = amt;
            }
          }

          if (credit === 0 && debit === 0) continue;

          const txnDate = normalizeDateString(dateCol >= 0 ? r[dateCol] : todayISO());
          const refNo = refCol >= 0 ? (r[refCol] || "") : "";
          const balance = balCol >= 0 && r[balCol] ? parseAmount(r[balCol]) : null;

          insertStmt.run(
            `btx_${crypto.randomUUID().slice(0, 10)}`,
            batchId,
            txnDate,
            desc || "Bank Transaction",
            refNo,
            credit,
            debit,
            balance,
            now
          );
          importedCount++;
        }
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }

      return NextResponse.json({
        importedCount,
        batchId,
        message: `Imported ${importedCount} bank transactions`,
      });
    }

    // JSON actions: match / ignore / clear_unmatched
    const body = await req.json();
    const action = String(body.action || "");
    const now = new Date().toISOString();

    if (action === "match") {
      const bankTxnId = String(body.bank_txn_id || "").trim();
      const documentId = String(body.document_id || "").trim();

      const txn = db
        .prepare("SELECT * FROM bank_transactions WHERE id = ?")
        .get(bankTxnId) as unknown as BankTransaction | undefined;
      const doc = db
        .prepare("SELECT * FROM documents WHERE id = ?")
        .get(documentId) as unknown as BillingDocument | undefined;

      if (!txn || !doc) {
        return NextResponse.json(
          { error: "Bank transaction or invoice not found" },
          { status: 404 }
        );
      }
      if (txn.match_status === "MATCHED") {
        return NextResponse.json(
          { error: "Transaction is already matched" },
          { status: 400 }
        );
      }

      const appliedAmount = round2(
        Math.min(
          Number(body.amount || txn.credit_amount),
          doc.balance_due > 0 ? doc.balance_due : txn.credit_amount
        )
      );

      if (appliedAmount <= 0) {
        return NextResponse.json(
          { error: "Matched payment amount must be positive" },
          { status: 400 }
        );
      }

      const newPaid = round2(doc.amount_paid + appliedAmount);
      const newBalance = round2(Math.max(0, doc.grand_total - newPaid));
      const newStatus = computeInvoiceStatus(
        doc.doc_type,
        doc.grand_total,
        newPaid,
        doc.due_date
      );

      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          `INSERT INTO payments (
            id, document_id, client_id, payment_date, amount, payment_mode,
            reference_no, notes, bank_txn_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `pay_${crypto.randomUUID().slice(0, 10)}`,
          doc.id,
          doc.client_id,
          txn.txn_date,
          appliedAmount,
          "NEFT/RTGS",
          txn.reference_no || txn.id,
          `Bank reconciliation: ${txn.description}`,
          txn.id,
          now
        );

        db.prepare(
          `UPDATE documents
           SET amount_paid = ?, balance_due = ?, payment_status = ?, updated_at = ?
           WHERE id = ?`
        ).run(newPaid, newBalance, newStatus, now, doc.id);

        db.prepare(
          `UPDATE bank_transactions
           SET match_status = 'MATCHED', matched_document_id = ?
           WHERE id = ?`
        ).run(doc.id, txn.id);

        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }

      return NextResponse.json({ matched: true });
    }

    if (action === "ignore") {
      const bankTxnId = String(body.bank_txn_id || "").trim();
      db.prepare(
        "UPDATE bank_transactions SET match_status = 'IGNORED' WHERE id = ?"
      ).run(bankTxnId);
      return NextResponse.json({ ignored: true });
    }

    if (action === "clear_unmatched") {
      db.prepare(
        "DELETE FROM bank_transactions WHERE match_status != 'MATCHED'"
      ).run();
      return NextResponse.json({ cleared: true });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    console.error("Reconciliation POST error:", err);
    return NextResponse.json(
      { error: "Failed to process reconciliation action" },
      { status: 500 }
    );
  }
}
