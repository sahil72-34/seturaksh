import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { buildFullBackupPayload } from "@/lib/auto-backup";
import { docTypeLabel, getDateRangeForPreset } from "@/lib/gst-utils";
import type { BillingDocument, CompanySettings, DatePreset } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const sp = req.nextUrl.searchParams;
    const reportType = sp.get("report_type") || "ALL_BILLS";
    const docType = sp.get("doc_type") || "ALL";
    const clientId = sp.get("client_id") || "ALL";
    const paymentStatus = sp.get("payment_status") || "ALL";
    const datePreset = (sp.get("date_preset") || "ALL") as DatePreset;
    const startDateParam = sp.get("start_date") || "";
    const endDateParam = sp.get("end_date") || "";
    const fyYear = sp.get("fy_year") ? parseInt(sp.get("fy_year")!, 10) : undefined;

    let effectivePreset = datePreset;
    if (reportType === "MONTHLY") effectivePreset = "CURRENT_MONTH";
    if (reportType === "SIX_MONTHLY") effectivePreset = "LAST_6_MONTHS";
    if (reportType === "YEARLY") effectivePreset = "FINANCIAL_YEAR";

    const { startDate, endDate } = getDateRangeForPreset(
      effectivePreset,
      startDateParam,
      endDateParam,
      fyYear
    );

    const where: string[] = ["1=1"];
    const params: string[] = [];

    if (docType && docType !== "ALL") {
      where.push("doc_type = ?");
      params.push(docType);
    }
    if (clientId && clientId !== "ALL") {
      where.push("client_id = ?");
      params.push(clientId);
    }
    if (paymentStatus && paymentStatus !== "ALL") {
      where.push("payment_status = ?");
      params.push(paymentStatus);
    }
    if (startDate) {
      where.push("doc_date >= ?");
      params.push(startDate);
    }
    if (endDate) {
      where.push("doc_date <= ?");
      params.push(endDate);
    }

    const docs = db
      .prepare(
        `SELECT * FROM documents WHERE ${where.join(" AND ")} ORDER BY doc_date DESC`
      )
      .all(...params) as unknown as BillingDocument[];

    const company = db
      .prepare("SELECT * FROM company_settings WHERE id = 1")
      .get() as unknown as CompanySettings;

    if (reportType === "FULL_EXCEL_BACKUP") {
      const fullPayload = buildFullBackupPayload(db);
      const wb = new ExcelJS.Workbook();
      wb.creator = company?.company_name || "GST Billing CRM";
      wb.created = new Date();

      const addTableSheet = (
        name: string,
        headers: string[],
        rows: (string | number | null | undefined)[][]
      ) => {
        const ws = wb.addWorksheet(name);
        const hr = ws.addRow(headers);
        hr.eachCell((cell) => {
          cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF0F172A" },
          };
        });
        for (const r of rows) {
          ws.addRow(r.map((v) => v ?? ""));
        }
        ws.columns = headers.map((h) => ({ width: Math.max(14, h.length + 5) }));
      };

      addTableSheet(
        "Documents & Bills",
        [
          "ID",
          "Type",
          "Document No",
          "Date",
          "Due Date",
          "Client Name",
          "Client GSTIN",
          "State",
          "Taxable Value",
          "CGST",
          "SGST",
          "IGST",
          "Grand Total",
          "Paid Amount",
          "Balance Due",
          "Payment Status",
          "PO Number",
        ],
        fullPayload.data.documents.map((d) => [
          d.id,
          docTypeLabel(d.doc_type),
          d.doc_number,
          d.doc_date,
          d.due_date,
          d.client_name,
          d.client_gstin,
          d.client_state,
          d.taxable_total,
          d.cgst_total,
          d.sgst_total,
          d.igst_total,
          d.grand_total,
          d.amount_paid,
          d.balance_due,
          d.payment_status,
          d.po_number,
        ])
      );

      addTableSheet(
        "Line Items",
        [
          "Document ID",
          "Description",
          "HSN/SAC",
          "Qty",
          "Unit",
          "Rate",
          "Discount %",
          "GST %",
          "Taxable Value",
          "CGST",
          "SGST",
          "IGST",
          "Line Total",
        ],
        fullPayload.data.document_items.map((it) => [
          it.document_id,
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
          it.line_total,
        ])
      );

      addTableSheet(
        "Clients",
        [
          "ID",
          "Legal Name",
          "Trade Name",
          "GSTIN",
          "Address",
          "City",
          "State",
          "State Code",
          "Pincode",
          "Phone",
          "Email",
        ],
        fullPayload.data.clients.map((c) => [
          c.id,
          c.legal_name,
          c.trade_name,
          c.gstin,
          c.billing_address,
          c.city,
          c.state,
          c.state_code,
          c.pincode,
          c.phone,
          c.email,
        ])
      );

      addTableSheet(
        "Payments",
        ["ID", "Document ID", "Client ID", "Date", "Amount", "Mode", "Reference No", "Notes"],
        fullPayload.data.payments.map((p) => [
          p.id,
          p.document_id,
          p.client_id,
          p.payment_date,
          p.amount,
          p.payment_mode,
          p.reference_no,
          p.notes,
        ])
      );

      addTableSheet(
        "Expenses",
        ["ID", "Date", "Category", "Vendor", "Description", "Amount", "GST Amount", "Mode", "Ref"],
        (fullPayload.data.expenses || []).map((e) => [
          e.id,
          e.expense_date,
          e.category,
          e.vendor_name,
          e.description,
          e.amount,
          e.gst_amount,
          e.payment_mode,
          e.reference_no,
        ])
      );

      addTableSheet(
        "Items Master",
        ["ID", "Name", "SKU", "HSN/SAC", "Unit", "Rate", "GST %"],
        (fullPayload.data.items_master || []).map((m) => [
          m.id,
          m.name,
          m.sku,
          m.hsn_sac,
          m.unit,
          m.rate,
          m.gst_rate,
        ])
      );

      addTableSheet(
        "Bank Reconciliation",
        ["ID", "Date", "Description", "Reference", "Credit", "Debit", "Status", "Matched Doc ID"],
        fullPayload.data.bank_transactions.map((b) => [
          b.id,
          b.txn_date,
          b.description,
          b.reference_no,
          b.credit_amount,
          b.debit_amount,
          b.match_status,
          b.matched_document_id,
        ])
      );

      const fullBuf = await wb.xlsx.writeBuffer();
      const fullName = `GST_Full_Data_Export_${new Date().toISOString().slice(0, 10)}.xlsx`;
      return new NextResponse(Buffer.from(fullBuf), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${fullName}"`,
        },
      });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = company?.company_name || "GST Billing CRM";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("GST Report");

    // Title Banner
    sheet.mergeCells("A1:M1");
    const titleCell = sheet.getCell("A1");
    titleCell.value = `${company?.company_name || "Company"} — GST Billing Report (${reportType.replace(/_/g, " ")})`;
    titleCell.font = { bold: true, size: 14, color: { argb: "FFFFFFFF" } };
    titleCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
    titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    sheet.getRow(1).height = 28;

    sheet.mergeCells("A2:M2");
    const subCell = sheet.getCell("A2");
    subCell.value = `GSTIN: ${company?.gstin || "-"} | Period: ${startDate || "All Dates"} to ${endDate || "Today"} | Generated: ${new Date().toLocaleDateString("en-IN")}`;
    subCell.font = { size: 10, color: { argb: "FF475569" } };
    sheet.getRow(2).height = 20;

    if (reportType === "CLIENT_WISE") {
      const headers = [
        "Client Name",
        "Client GSTIN",
        "State",
        "Invoices Count",
        "Taxable Amount",
        "CGST",
        "SGST",
        "IGST",
        "Total Billed",
        "Amount Received",
        "Pending Balance",
      ];
      const headerRow = sheet.addRow(headers);
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF2563EB" },
        };
        cell.alignment = { vertical: "middle", horizontal: "center" };
      });
      headerRow.height = 24;

      const grouped = new Map<
        string,
        {
          name: string;
          gstin: string;
          state: string;
          count: number;
          taxable: number;
          cgst: number;
          sgst: number;
          igst: number;
          total: number;
          paid: number;
          balance: number;
        }
      >();

      for (const d of docs) {
        if (d.doc_type !== "TAX_INVOICE") continue;
        const curr = grouped.get(d.client_id) || {
          name: d.client_name,
          gstin: d.client_gstin || "-",
          state: d.client_state || "-",
          count: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: 0,
          paid: 0,
          balance: 0,
        };
        curr.count += 1;
        curr.taxable += d.taxable_total;
        curr.cgst += d.cgst_total;
        curr.sgst += d.sgst_total;
        curr.igst += d.igst_total;
        curr.total += d.grand_total;
        curr.paid += d.amount_paid;
        curr.balance += d.balance_due;
        grouped.set(d.client_id, curr);
      }

      for (const row of grouped.values()) {
        const added = sheet.addRow([
          row.name,
          row.gstin,
          row.state,
          row.count,
          row.taxable,
          row.cgst,
          row.sgst,
          row.igst,
          row.total,
          row.paid,
          row.balance,
        ]);
        for (let c = 5; c <= 11; c++) {
          added.getCell(c).numFmt = "₹#,##0.00";
        }
      }

      sheet.columns = [
        { width: 32 },
        { width: 20 },
        { width: 16 },
        { width: 14 },
        { width: 16 },
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 16 },
        { width: 16 },
        { width: 16 },
      ];
    } else {
      const headers = [
        "Doc Type",
        "Document No",
        "Date",
        "Due Date",
        "Client Name",
        "Client GSTIN",
        "Place of Supply",
        "Taxable Value",
        "CGST",
        "SGST",
        "IGST",
        "Grand Total",
        "Balance Due",
        "Status",
      ];
      const headerRow = sheet.addRow(headers);
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF2563EB" },
        };
        cell.alignment = { vertical: "middle", horizontal: "center" };
      });
      headerRow.height = 24;

      let sumTaxable = 0;
      let sumCgst = 0;
      let sumSgst = 0;
      let sumIgst = 0;
      let sumGrand = 0;
      let sumBalance = 0;

      for (const d of docs) {
        const added = sheet.addRow([
          docTypeLabel(d.doc_type),
          d.doc_number,
          d.doc_date,
          d.due_date || "-",
          d.client_name,
          d.client_gstin || "-",
          d.place_of_supply || d.client_state,
          d.taxable_total,
          d.cgst_total,
          d.sgst_total,
          d.igst_total,
          d.grand_total,
          d.balance_due,
          d.payment_status,
        ]);
        for (let c = 8; c <= 13; c++) {
          added.getCell(c).numFmt = "₹#,##0.00";
        }
        sumTaxable += d.taxable_total;
        sumCgst += d.cgst_total;
        sumSgst += d.sgst_total;
        sumIgst += d.igst_total;
        sumGrand += d.grand_total;
        sumBalance += d.balance_due;
      }

      const totalsRow = sheet.addRow([
        "TOTAL",
        `${docs.length} Docs`,
        "",
        "",
        "",
        "",
        "",
        sumTaxable,
        sumCgst,
        sumSgst,
        sumIgst,
        sumGrand,
        sumBalance,
        "",
      ]);
      totalsRow.eachCell((cell, colNum) => {
        cell.font = { bold: true };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF1F5F9" },
        };
        if (colNum >= 8 && colNum <= 13) {
          cell.numFmt = "₹#,##0.00";
        }
      });

      sheet.columns = [
        { width: 16 },
        { width: 18 },
        { width: 13 },
        { width: 13 },
        { width: 30 },
        { width: 20 },
        { width: 20 },
        { width: 16 },
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 16 },
        { width: 16 },
        { width: 12 },
      ];
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    const fileName = `GST_Report_${reportType}_${new Date().toISOString().slice(0, 10)}.xlsx`;

    return new NextResponse(Buffer.from(arrayBuffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
      },
    });
  } catch (err) {
    console.error("Report export error:", err);
    return NextResponse.json(
      { error: "Failed to export Excel report" },
      { status: 500 }
    );
  }
}
