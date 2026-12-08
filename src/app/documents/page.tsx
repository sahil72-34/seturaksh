"use client";

import React, { useEffect, useState, useCallback, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  Printer,
  Eye,
  CreditCard,
  ArrowRightLeft,
  Trash2,
  FileSpreadsheet,
  Filter,
} from "lucide-react";
import { formatDateIN, formatINR } from "@/lib/gst-utils";
import type {
  BillingDocument,
  Client,
  DatePreset,
  DocumentType,
} from "@/lib/types";
import { DocTypeBadge, StatusBadge } from "@/components/StatusBadge";
import PaymentModal from "@/components/PaymentModal";
import { useAuth } from "@/components/AuthProvider";

function DocumentsListContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAdmin, authHeaders, notifyAccessDenied } = useAuth();
  const initialType = searchParams.get("type") || "ALL";

  const [docType, setDocType] = useState<string>(initialType);
  const [search, setSearch] = useState("");
  const [clientId, setClientId] = useState("ALL");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const [datePreset, setDatePreset] = useState<DatePreset>("ALL");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const [documents, setDocuments] = useState<BillingDocument[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [paymentDoc, setPaymentDoc] = useState<BillingDocument | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);

  useEffect(() => {
    setDocType(searchParams.get("type") || "ALL");
  }, [searchParams]);

  useEffect(() => {
    fetch("/api/clients", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setClients(j.clients || []))
      .catch(() => {});
  }, []);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (docType !== "ALL") qs.set("doc_type", docType);
      if (clientId !== "ALL") qs.set("client_id", clientId);
      if (paymentStatus !== "ALL") qs.set("payment_status", paymentStatus);
      qs.set("date_preset", datePreset);
      if (datePreset === "CUSTOM") {
        if (customStart) qs.set("start_date", customStart);
        if (customEnd) qs.set("end_date", customEnd);
      }

      const res = await fetch(`/api/documents?${qs.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = await res.json();
        setDocuments(json.documents || []);
      }
    } finally {
      setLoading(false);
    }
  }, [search, docType, clientId, paymentStatus, datePreset, customStart, customEnd]);

  useEffect(() => {
    const t = setTimeout(loadDocuments, 150);
    return () => clearTimeout(t);
  }, [loadDocuments]);

  const handleConvert = async (
    doc: BillingDocument,
    targetType: DocumentType
  ) => {
    setConvertingId(doc.id);
    try {
      const res = await fetch(`/api/documents/${doc.id}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_type: targetType }),
      });
      const json = await res.json();
      if (res.ok && json.document?.id) {
        router.push(`/documents/${json.document.id}`);
      }
    } finally {
      setConvertingId(null);
    }
  };

  const handleDelete = async (doc: BillingDocument) => {
    if (!isAdmin) {
      notifyAccessDenied();
      return;
    }
    if (!confirm(`Delete ${doc.doc_number}? This action cannot be undone.`)) {
      return;
    }
    const res = await fetch(`/api/documents/${doc.id}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (res.status === 403) {
      notifyAccessDenied();
      return;
    }
    if (res.ok) loadDocuments();
  };

  const exportFilteredExcel = () => {
    const qs = new URLSearchParams();
    qs.set("report_type", "ALL_BILLS");
    if (docType !== "ALL") qs.set("doc_type", docType);
    if (clientId !== "ALL") qs.set("client_id", clientId);
    if (paymentStatus !== "ALL") qs.set("payment_status", paymentStatus);
    qs.set("date_preset", datePreset);
    if (datePreset === "CUSTOM") {
      if (customStart) qs.set("start_date", customStart);
      if (customEnd) qs.set("end_date", customEnd);
    }
    window.location.href = `/api/reports/export?${qs.toString()}`;
  };

  const totalFilteredValue = documents.reduce(
    (acc, d) => acc + (d.grand_total || 0),
    0
  );
  const totalFilteredBalance = documents.reduce(
    (acc, d) => acc + (d.doc_type === "TAX_INVOICE" ? d.balance_due : 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Bills, Invoices & Quotations
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Filter by client, date range, financial year, or payment status • 1-Click Conversion
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportFilteredExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Filtered Excel
          </button>
          <Link
            href={`/documents/new?type=${
              docType !== "ALL" ? docType : "TAX_INVOICE"
            }`}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Create{" "}
            {docType === "QUOTATION"
              ? "Quotation"
              : docType === "DELIVERY_CHALLAN"
              ? "Challan"
              : docType === "CREDIT_NOTE"
              ? "Credit Note"
              : "Tax Invoice"}
          </Link>
        </div>
      </div>

      {/* Type Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "ALL", label: "All Documents" },
          { key: "TAX_INVOICE", label: "Tax Invoices" },
          { key: "QUOTATION", label: "Quotations" },
          { key: "DELIVERY_CHALLAN", label: "Delivery Challans" },
          { key: "CREDIT_NOTE", label: "Credit Notes" },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setDocType(t.key)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              docType === t.key
                ? "bg-[#0F172A] text-white border-[#0F172A]"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Advanced Filters Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Filter className="w-3.5 h-3.5 text-[#2563EB]" />
          Advanced Filters
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search doc #, client, GSTIN, PO..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>

          <select
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Clients / Vendors</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.legal_name}
              </option>
            ))}
          </select>

          <select
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePreset)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Dates</option>
            <option value="CURRENT_MONTH">Current Month</option>
            <option value="LAST_6_MONTHS">Last 6 Months</option>
            <option value="FINANCIAL_YEAR">Financial Year (Apr – Mar)</option>
            <option value="CUSTOM">Custom Date Range</option>
          </select>

          <select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Payment Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PENDING">Pending</option>
            <option value="PARTIAL">Partial</option>
            <option value="OVERDUE">Overdue</option>
          </select>
        </div>

        {datePreset === "CUSTOM" && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-600 font-medium">From:</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-600 font-medium">To:</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>
        )}
      </div>

      {/* Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
        <span>
          Showing <strong>{documents.length}</strong> document(s)
        </span>
        <div className="flex items-center gap-5">
          <span>
            Filtered Total:{" "}
            <strong className="text-slate-900">
              {formatINR(totalFilteredValue)}
            </strong>
          </span>
          <span>
            Pending Due:{" "}
            <strong className="text-amber-700">
              {formatINR(totalFilteredBalance)}
            </strong>
          </span>
        </div>
      </div>

      {/* Documents Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Doc No</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Client</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold text-right">Taxable</th>
                <th className="px-4 py-3 font-semibold text-right">Total</th>
                <th className="px-4 py-3 font-semibold text-right">Balance</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Loading documents...
                  </td>
                </tr>
              ) : documents.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No matching bills found for the current filters.
                  </td>
                </tr>
              ) : (
                documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="font-semibold text-slate-900 hover:text-[#2563EB]"
                      >
                        {doc.doc_number}
                      </Link>
                      {doc.converted_from_number && (
                        <div className="text-[10px] text-indigo-600">
                          From {doc.converted_from_number}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <DocTypeBadge type={doc.doc_type} />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/clients/${doc.client_id}`}
                        className="font-medium text-slate-800 hover:text-[#2563EB]"
                      >
                        {doc.client_name}
                      </Link>
                      {doc.client_gstin && (
                        <div className="text-[11px] font-mono text-slate-400">
                          {doc.client_gstin}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      <div>{formatDateIN(doc.doc_date)}</div>
                      {doc.due_date && doc.doc_type === "TAX_INVOICE" && (
                        <div className="text-[11px] text-slate-400">
                          Due: {formatDateIN(doc.due_date)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600 whitespace-nowrap">
                      {formatINR(doc.taxable_total)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                      {formatINR(doc.grand_total)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-amber-700 whitespace-nowrap">
                      {doc.doc_type === "TAX_INVOICE"
                        ? formatINR(doc.balance_due)
                        : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={doc.payment_status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          href={`/documents/${doc.id}`}
                          title="Edit / View"
                          className="p-1.5 rounded text-slate-500 hover:text-[#2563EB] hover:bg-blue-50"
                        >
                          <Eye className="w-4 h-4" />
                        </Link>
                        <Link
                          href={`/documents/${doc.id}/print`}
                          title="Tally Print View"
                          className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                        >
                          <Printer className="w-4 h-4" />
                        </Link>
                        {doc.doc_type === "TAX_INVOICE" && (
                          <>
                            <button
                              onClick={() => setPaymentDoc(doc)}
                              title="Record Payment"
                              className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50"
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() =>
                                handleConvert(doc, "DELIVERY_CHALLAN")
                              }
                              disabled={convertingId === doc.id}
                              title="Convert to Delivery Challan"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 rounded hover:bg-slate-200"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              Challan
                            </button>
                            <button
                              onClick={() => handleConvert(doc, "CREDIT_NOTE")}
                              disabled={convertingId === doc.id}
                              title="Issue Credit Note (Sales Return)"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 rounded hover:bg-rose-100"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              Credit Note
                            </button>
                          </>
                        )}
                        {(doc.doc_type === "QUOTATION" ||
                          doc.doc_type === "DELIVERY_CHALLAN") && (
                          <button
                            onClick={() => handleConvert(doc, "TAX_INVOICE")}
                            disabled={convertingId === doc.id}
                            title="Convert to Tax Invoice"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#2563EB] bg-blue-50 rounded hover:bg-blue-100"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            To Invoice
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => handleDelete(doc)}
                            title="Delete Document"
                            className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {paymentDoc && (
        <PaymentModal
          doc={paymentDoc}
          onClose={() => setPaymentDoc(null)}
          onSaved={loadDocuments}
        />
      )}
    </div>
  );
}

export default function DocumentsPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-slate-500">Loading documents...</div>}>
      <DocumentsListContent />
    </Suspense>
  );
}
