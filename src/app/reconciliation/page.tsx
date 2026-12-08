"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import {
  Upload,
  CheckCircle2,
  Link2,
  Download,
  Clock,
  Landmark,
  Sparkles,
  X,
  Ban,
} from "lucide-react";
import { formatDateIN, formatINR } from "@/lib/gst-utils";
import type { BankTransaction, BillingDocument } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";

type ReconTab = "UNMATCHED" | "PENDING" | "MATCHED";

export default function ReconciliationPage() {
  const [matchedInvoices, setMatchedInvoices] = useState<
    (BillingDocument & {
      matched_txn_date?: string;
      matched_ref_no?: string;
      matched_credit_amount?: number;
    })[]
  >([]);
  const [pendingInvoices, setPendingInvoices] = useState<BillingDocument[]>([]);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [activeTab, setActiveTab] = useState<ReconTab>("UNMATCHED");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [manualLinkTxn, setManualLinkTxn] = useState<BankTransaction | null>(
    null
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/reconciliation", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setMatchedInvoices(json.matchedInvoices || []);
        setPendingInvoices(json.pendingInvoices || []);
        setTransactions(json.transactions || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    setMessage("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/reconciliation", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to import bank statement");
      } else {
        setMessage(json.message || `Imported ${json.importedCount} entries`);
        setActiveTab("UNMATCHED");
        await loadData();
      }
    } catch {
      setError("Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const confirmMatch = async (txnId: string, docId: string) => {
    setError("");
    setMessage("");
    const res = await fetch("/api/reconciliation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "match",
        bank_txn_id: txnId,
        document_id: docId,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Could not match transaction");
      return;
    }
    setMessage("Payment matched and invoice balance updated!");
    setManualLinkTxn(null);
    await loadData();
  };

  const ignoreTxn = async (txnId: string) => {
    await fetch("/api/reconciliation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ignore", bank_txn_id: txnId }),
    });
    await loadData();
  };

  const unmatchedTxns = transactions.filter(
    (t) => t.match_status === "UNMATCHED" && t.credit_amount > 0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Bank Statement Reconciliation
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Import .xlsx or .csv bank statements, review auto-suggested invoice matches, or link manually
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/api/reconciliation?sample=csv"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-4 h-4" />
            Download Sample CSV
          </a>

          <label className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 cursor-pointer shadow-sm">
            <Upload className="w-4 h-4" />
            {uploading ? "Importing..." : "Import Statement (.xlsx / .csv)"}
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileUpload}
              disabled={uploading}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase text-slate-500">
              Unmatched Credits
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {unmatchedTxns.length}
            </div>
          </div>
          <Landmark className="w-8 h-8 text-[#2563EB]/30" />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase text-slate-500">
              Pending Invoices
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-700">
              {pendingInvoices.length}
            </div>
          </div>
          <Clock className="w-8 h-8 text-amber-500/30" />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase text-slate-500">
              Matched / Paid Invoices
            </div>
            <div className="mt-1 text-2xl font-bold text-[#047857]">
              {matchedInvoices.length}
            </div>
          </div>
          <CheckCircle2 className="w-8 h-8 text-[#10B981]/30" />
        </div>
      </div>

      {/* Tabs Container */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex flex-wrap border-b border-slate-200 bg-slate-50 px-4 pt-2 gap-1">
          {[
            {
              key: "UNMATCHED",
              label: `Unmatched Bank Transactions (${unmatchedTxns.length})`,
            },
            {
              key: "PENDING",
              label: `Pending Invoices (${pendingInvoices.length})`,
            },
            {
              key: "MATCHED",
              label: `Matched Invoices (${matchedInvoices.length})`,
            },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as ReconTab)}
              className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg border-b-2 transition-colors ${
                activeTab === tab.key
                  ? "border-[#2563EB] text-[#2563EB] bg-white"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-10 text-center text-slate-400 text-sm">
            Loading reconciliation workspace...
          </div>
        ) : activeTab === "UNMATCHED" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Txn Date</th>
                  <th className="px-4 py-3">Narration / Description</th>
                  <th className="px-4 py-3">Ref / UTR</th>
                  <th className="px-4 py-3 text-right">Credit (₹)</th>
                  <th className="px-4 py-3">Auto-Match Suggestion</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unmatchedTxns.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      No unmatched bank credit transactions. Upload a CSV/XLSX bank statement or download the sample CSV above to test.
                    </td>
                  </tr>
                ) : (
                  unmatchedTxns.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatDateIN(t.txn_date)}
                      </td>
                      <td className="px-4 py-3 text-slate-900 font-medium max-w-xs">
                        {t.description}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {t.reference_no || "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#047857] whitespace-nowrap">
                        {formatINR(t.credit_amount)}
                      </td>
                      <td className="px-4 py-3">
                        {t.suggested_document_id ? (
                          <div className="p-2 rounded-lg bg-blue-50 border border-blue-200 text-xs space-y-0.5">
                            <div className="flex items-center gap-1 font-semibold text-blue-900">
                              <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                              <span>
                                {t.suggested_doc_number} •{" "}
                                {t.suggested_client_name}
                              </span>
                            </div>
                            <div className="text-[11px] text-blue-700">
                              {t.suggested_confidence} confidence (
                              {t.suggested_reason})
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">
                            No automatic match found
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {t.suggested_document_id && (
                            <button
                              onClick={() =>
                                confirmMatch(t.id, t.suggested_document_id!)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#10B981] rounded-lg hover:bg-emerald-600"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Confirm Match
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setManualLinkTxn(t);
                              setSelectedInvoiceId(
                                t.suggested_document_id ||
                                  pendingInvoices[0]?.id ||
                                  ""
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 rounded-lg hover:bg-blue-100"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            Link Invoice
                          </button>
                          <button
                            onClick={() => ignoreTxn(t.id)}
                            title="Ignore entry"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : activeTab === "PENDING" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice No</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Invoice Date</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Balance Due</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      All invoices are settled!
                    </td>
                  </tr>
                ) : (
                  pendingInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <Link
                          href={`/documents/${inv.id}`}
                          className="hover:text-[#2563EB]"
                        >
                          {inv.doc_number}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {inv.client_name}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDateIN(inv.doc_date)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDateIN(inv.due_date)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {formatINR(inv.grand_total)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-amber-700">
                        {formatINR(inv.balance_due)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={inv.payment_status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice No</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Invoice Date</th>
                  <th className="px-4 py-3 text-right">Invoice Total</th>
                  <th className="px-4 py-3 text-right">Amount Paid</th>
                  <th className="px-4 py-3">Matched Bank Ref</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matchedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No matched invoices yet.
                    </td>
                  </tr>
                ) : (
                  matchedInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <Link
                          href={`/documents/${inv.id}`}
                          className="hover:text-[#2563EB]"
                        >
                          {inv.doc_number}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {inv.client_name}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDateIN(inv.doc_date)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {formatINR(inv.grand_total)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#047857]">
                        {formatINR(inv.amount_paid)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {inv.matched_ref_no || "Manual Payment"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={inv.payment_status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manual Link Modal */}
      {manualLinkTxn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900 text-sm">
                Manually Link Bank Credit to Invoice
              </h3>
              <button
                onClick={() => setManualLinkTxn(null)}
                className="p-1 rounded text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-semibold text-slate-900">
                  {manualLinkTxn.description}
                </div>
                <div className="text-slate-500">
                  Date: {formatDateIN(manualLinkTxn.txn_date)} • Amount:{" "}
                  <strong className="text-[#047857]">
                    {formatINR(manualLinkTxn.credit_amount)}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Select Pending Invoice
                </label>
                <select
                  value={selectedInvoiceId}
                  onChange={(e) => setSelectedInvoiceId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {pendingInvoices.length === 0 && (
                    <option value="">No pending invoices available</option>
                  )}
                  {pendingInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.doc_number} — {inv.client_name} (Due:{" "}
                      {formatINR(inv.balance_due)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualLinkTxn(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedInvoiceId}
                  onClick={() =>
                    confirmMatch(manualLinkTxn.id, selectedInvoiceId)
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  Link & Record Payment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
