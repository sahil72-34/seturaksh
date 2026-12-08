"use client";

import React, { useEffect, useState, useCallback, use } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  MapPin,
  Phone,
  Mail,
  Plus,
  Pencil,
  Printer,
  Eye,
  CreditCard,
  FileSpreadsheet,
  Filter,
} from "lucide-react";
import { formatDateIN, formatINR, getDateRangeForPreset } from "@/lib/gst-utils";
import type { BillingDocument, Client, DatePreset, PaymentRecord } from "@/lib/types";
import { DocTypeBadge, StatusBadge } from "@/components/StatusBadge";
import ClientFormModal from "@/components/ClientFormModal";
import PaymentModal from "@/components/PaymentModal";

type ProfileTab =
  | "ALL"
  | "TAX_INVOICE"
  | "QUOTATION"
  | "DELIVERY_CHALLAN"
  | "LEDGER";

export default function ClientProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [client, setClient] = useState<Client | null>(null);
  const [documents, setDocuments] = useState<BillingDocument[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [summary, setSummary] = useState({
    total_billed: 0,
    total_paid: 0,
    pending_balance: 0,
  });
  const [activeTab, setActiveTab] = useState<ProfileTab>("ALL");
  const [datePreset, setDatePreset] = useState<DatePreset>("ALL");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [paymentDoc, setPaymentDoc] = useState<BillingDocument | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/clients/${id}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setClient(json.client);
        setDocuments(json.documents || []);
        setPayments(json.payments || []);
        setSummary(
          json.summary || {
            total_billed: 0,
            total_paid: 0,
            pending_balance: 0,
          }
        );
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  if (loading) {
    return <div className="py-12 text-center text-slate-500">Loading client profile...</div>;
  }

  if (!client) {
    return (
      <div className="py-12 text-center space-y-3">
        <div className="text-slate-600 font-medium">Client not found</div>
        <Link href="/clients" className="text-sm text-[#2563EB] hover:underline">
          ← Back to Clients
        </Link>
      </div>
    );
  }

  const { startDate: rangeStart, endDate: rangeEnd } = getDateRangeForPreset(
    datePreset,
    customStart,
    customEnd
  );

  const periodFilteredDocs = documents.filter((d) => {
    if (rangeStart && d.doc_date < rangeStart) return false;
    if (rangeEnd && d.doc_date > rangeEnd) return false;
    if (paymentFilter !== "ALL" && d.payment_status !== paymentFilter) return false;
    return true;
  });

  const filteredDocs =
    activeTab === "ALL"
      ? periodFilteredDocs
      : periodFilteredDocs.filter((d) => d.doc_type === activeTab);

  // Build chronological Payment Ledger combining invoices (Debits) and payments (Credits)
  const ledgerRows = [
    ...periodFilteredDocs
      .filter((d) => d.doc_type === "TAX_INVOICE")
      .map((d) => ({
        id: `inv_${d.id}`,
        date: d.doc_date,
        particulars: `Tax Invoice ${d.doc_number}`,
        ref: d.po_number || "-",
        debit: d.grand_total,
        credit: 0,
        docId: d.id,
      })),
    ...payments
      .filter((p) => {
        if (rangeStart && p.payment_date < rangeStart) return false;
        if (rangeEnd && p.payment_date > rangeEnd) return false;
        return true;
      })
      .map((p) => ({
        id: `pay_${p.id}`,
        date: p.payment_date,
        particulars: `Payment Received (${p.payment_mode}) — ${p.doc_number || ""}`,
        ref: p.reference_no || "-",
        debit: 0,
        credit: p.amount,
        docId: p.document_id,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const exportClientExcel = () => {
    const qs = new URLSearchParams();
    qs.set("report_type", "ALL_BILLS");
    qs.set("client_id", client.id);
    if (paymentFilter !== "ALL") qs.set("payment_status", paymentFilter);
    qs.set("date_preset", datePreset);
    if (datePreset === "CUSTOM") {
      if (customStart) qs.set("start_date", customStart);
      if (customEnd) qs.set("end_date", customEnd);
    }
    window.location.href = `/api/reports/export?${qs.toString()}`;
  };

  let runningBalance = 0;
  const ledgerWithBalance = ledgerRows.map((row) => {
    runningBalance += row.debit - row.credit;
    return { ...row, balance: runningBalance };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            href="/clients"
            className="mt-1 p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {client.legal_name}
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
              <span className="font-mono font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
                GSTIN: {client.gstin || "Unregistered"}
              </span>
              <span>
                State: {client.state} ({client.state_code})
              </span>
              {client.trade_name && (
                <span>Trade Name: {client.trade_name}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Pencil className="w-4 h-4" /> Edit Profile
          </button>
          <Link
            href={`/documents/new?type=TAX_INVOICE&client_id=${client.id}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" /> New Invoice
          </Link>
          <Link
            href={`/documents/new?type=QUOTATION&client_id=${client.id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Plus className="w-4 h-4" /> Quotation
          </Link>
        </div>
      </div>

      {/* Info + Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-2.5 text-sm">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Building2 className="w-4 h-4 text-[#2563EB]" />
            Address & Contact
          </div>
          <div className="text-xs text-slate-600 flex items-start gap-2">
            <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
            <div>
              <div>
                <span className="font-semibold text-slate-700">Billing:</span>{" "}
                {client.billing_address}, {client.city}, {client.state} -{" "}
                {client.pincode}
              </div>
              {client.shipping_address &&
                client.shipping_address !== client.billing_address && (
                  <div className="mt-1">
                    <span className="font-semibold text-slate-700">
                      Shipping:
                    </span>{" "}
                    {client.shipping_address}
                  </div>
                )}
            </div>
          </div>
          {client.phone && (
            <div className="text-xs text-slate-600 flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {client.contact_person ? `${client.contact_person} • ` : ""}
                {client.phone}
              </span>
            </div>
          )}
          {client.email && (
            <div className="text-xs text-slate-600 flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              <span>{client.email}</span>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Total Billed
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900">
              {formatINR(summary.total_billed)}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {documents.filter((d) => d.doc_type === "TAX_INVOICE").length} Tax
              Invoices
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Total Received
            </div>
            <div className="mt-2 text-2xl font-bold text-[#047857]">
              {formatINR(summary.total_paid)}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {payments.length} Recorded Payments
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Outstanding Balance
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-700">
              {formatINR(summary.pending_balance)}
            </div>
            <div className="mt-1 text-xs text-slate-400">Net Receivable</div>
          </div>
        </div>
      </div>

      {/* Period & Payment Status Filter Bar for this Vendor/Client */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 uppercase">
            <Filter className="w-3.5 h-3.5 text-[#2563EB]" /> Period &amp; Status
          </span>
          <select
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePreset)}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Dates</option>
            <option value="CURRENT_MONTH">Current Month</option>
            <option value="LAST_6_MONTHS">Last 6 Months</option>
            <option value="FINANCIAL_YEAR">Financial Year (Apr–Mar)</option>
            <option value="CUSTOM">Custom Date Range</option>
          </select>

          {datePreset === "CUSTOM" && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </>
          )}

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Payment Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PENDING">Pending</option>
            <option value="PARTIAL">Partial</option>
            <option value="OVERDUE">Overdue</option>
          </select>
        </div>

        <button
          type="button"
          onClick={exportClientExcel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          Export Client Excel (.xlsx)
        </button>
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="flex flex-wrap border-b border-slate-200 bg-slate-50 px-4 pt-2 gap-1">
          {[
            { key: "ALL", label: `All Documents (${periodFilteredDocs.length})` },
            {
              key: "TAX_INVOICE",
              label: `Tax Invoices (${
                periodFilteredDocs.filter((d) => d.doc_type === "TAX_INVOICE").length
              })`,
            },
            {
              key: "QUOTATION",
              label: `Quotations (${
                periodFilteredDocs.filter((d) => d.doc_type === "QUOTATION").length
              })`,
            },
            {
              key: "DELIVERY_CHALLAN",
              label: `Delivery Challans (${
                periodFilteredDocs.filter((d) => d.doc_type === "DELIVERY_CHALLAN").length
              })`,
            },
            {
              key: "LEDGER",
              label: `Payment Ledger (${ledgerWithBalance.length})`,
            },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as ProfileTab)}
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

        {activeTab === "LEDGER" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Particulars</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3 text-right">Debit (Billed)</th>
                  <th className="px-4 py-3 text-right">Credit (Paid)</th>
                  <th className="px-4 py-3 text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerWithBalance.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No ledger entries yet.
                    </td>
                  </tr>
                ) : (
                  ledgerWithBalance.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatDateIN(row.date)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <Link
                          href={`/documents/${row.docId}`}
                          className="hover:text-[#2563EB]"
                        >
                          {row.particulars}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-slate-500">
                        {row.ref}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-900">
                        {row.debit > 0 ? formatINR(row.debit) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right text-[#047857] font-medium">
                        {row.credit > 0 ? formatINR(row.credit) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatINR(row.balance)}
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
                  <th className="px-4 py-3">Document No</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No documents in this category.
                    </td>
                  </tr>
                ) : (
                  filteredDocs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        <Link
                          href={`/documents/${d.id}`}
                          className="hover:text-[#2563EB]"
                        >
                          {d.doc_number}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <DocTypeBadge type={d.doc_type} />
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDateIN(d.doc_date)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {formatINR(d.grand_total)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {d.doc_type === "TAX_INVOICE"
                          ? formatINR(d.balance_due)
                          : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={d.payment_status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Link
                            href={`/documents/${d.id}`}
                            className="p-1.5 rounded text-slate-500 hover:text-[#2563EB] hover:bg-blue-50"
                          >
                            <Eye className="w-4 h-4" />
                          </Link>
                          <Link
                            href={`/documents/${d.id}/print`}
                            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                          >
                            <Printer className="w-4 h-4" />
                          </Link>
                          {d.doc_type === "TAX_INVOICE" && (
                            <button
                              onClick={() => setPaymentDoc(d)}
                              className="p-1.5 rounded text-emerald-600 hover:bg-emerald-50"
                            >
                              <CreditCard className="w-4 h-4" />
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
        )}
      </div>

      {editOpen && (
        <ClientFormModal
          initialClient={client}
          onClose={() => setEditOpen(false)}
          onSaved={loadProfile}
        />
      )}

      {paymentDoc && (
        <PaymentModal
          doc={paymentDoc}
          onClose={() => setPaymentDoc(null)}
          onSaved={loadProfile}
        />
      )}
    </div>
  );
}
