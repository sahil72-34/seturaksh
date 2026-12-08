"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  IndianRupee,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Printer,
  ArrowRightLeft,
  CreditCard,
  Eye,
  Users,
  FileText,
  FileSpreadsheet,
  Truck,
  Landmark,
  Search,
  ArrowUpRight,
  MessageCircle,
  Wallet,
  CheckCheck,
  ReceiptIndianRupee,
} from "lucide-react";
import { formatDateIN, formatINR, todayISO } from "@/lib/gst-utils";
import type { BillingDocument, DashboardSummary } from "@/lib/types";
import { DocTypeBadge, StatusBadge } from "@/components/StatusBadge";
import PaymentModal from "@/components/PaymentModal";
import ClientFormModal from "@/components/ClientFormModal";
import WhatsAppReminderModal from "@/components/WhatsAppReminderModal";
import { useAuth } from "@/components/AuthProvider";

type RecentTab =
  | "ALL"
  | "TAX_INVOICE"
  | "DUE"
  | "QUOTATION"
  | "DELIVERY_CHALLAN"
  | "CREDIT_NOTE";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || "").join("") || "CL";
}

function getCurrentFYLabel(): string {
  const now = new Date();
  const y = now.getFullYear();
  const start = now.getMonth() >= 3 ? y : y - 1;
  return `FY ${start}-${String(start + 1).slice(-2)}`;
}

export default function DashboardPage() {
  const router = useRouter();
  const { isAdmin, notifyAccessDenied } = useAuth();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [paymentDoc, setPaymentDoc] = useState<BillingDocument | null>(null);
  const [showAddClient, setShowAddClient] = useState(false);
  const [whatsappTargetId, setWhatsappTargetId] = useState<string | null>(null);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null);

  const [gstPeriod, setGstPeriod] = useState<"FY" | "MONTH">("FY");
  const [recentTab, setRecentTab] = useState<RecentTab>("ALL");
  const [quickSearch, setQuickSearch] = useState("");

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleConvert = async (
    doc: BillingDocument,
    targetType: "TAX_INVOICE" | "DELIVERY_CHALLAN" | "CREDIT_NOTE"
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

  const handleQuickMarkPaid = async (doc: BillingDocument) => {
    if (doc.balance_due <= 0.01) return;
    setMarkingPaidId(doc.id);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: doc.id,
          amount: doc.balance_due,
          payment_date: todayISO(),
          payment_mode: "NEFT/RTGS",
          notes: "Marked Paid from Dashboard",
        }),
      });
      if (res.ok) await loadDashboard();
    } finally {
      setMarkingPaidId(null);
    }
  };

  const openWhatsAppForDoc = (docId?: string) => {
    setWhatsappTargetId(docId || null);
    setShowWhatsAppModal(true);
  };

  const totalSales = data?.totalSales ?? 0;
  const amountReceived = data?.amountReceived ?? 0;
  const pendingBalance = data?.pendingBalance ?? 0;
  const overdueAmount = data?.overdueAmount ?? 0;
  const totalExpenses = data?.totalExpenses ?? 0;
  const netProfit = data?.netProfit ?? 0;

  const collectionPct =
    totalSales > 0 ? Math.min(100, Math.round((amountReceived / totalSales) * 100)) : 0;
  const pendingPct =
    totalSales > 0 ? Math.min(100, Math.round((pendingBalance / totalSales) * 100)) : 0;

  const activeGst =
    gstPeriod === "MONTH" && data?.monthlyGstSummary
      ? data.monthlyGstSummary
      : data?.gstSummary || {
          taxableTotal: 0,
          cgstTotal: 0,
          sgstTotal: 0,
          igstTotal: 0,
        };
  const totalGstTax =
    activeGst.cgstTotal + activeGst.sgstTotal + activeGst.igstTotal;

  const filteredRecentBills = (data?.recentBills || []).filter((doc) => {
    if (recentTab === "TAX_INVOICE" && doc.doc_type !== "TAX_INVOICE") return false;
    if (recentTab === "QUOTATION" && doc.doc_type !== "QUOTATION") return false;
    if (recentTab === "DELIVERY_CHALLAN" && doc.doc_type !== "DELIVERY_CHALLAN")
      return false;
    if (recentTab === "CREDIT_NOTE" && doc.doc_type !== "CREDIT_NOTE") return false;
    if (
      recentTab === "DUE" &&
      !(
        doc.doc_type === "TAX_INVOICE" &&
        ["PENDING", "PARTIAL", "OVERDUE"].includes(doc.payment_status)
      )
    ) {
      return false;
    }
    if (quickSearch.trim()) {
      const q = quickSearch.toLowerCase();
      return (
        doc.doc_number.toLowerCase().includes(q) ||
        doc.client_name.toLowerCase().includes(q) ||
        doc.client_gstin.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Seamless Borderless Radiant Monochrome Hero Section */}
      <section className="relative overflow-hidden rounded-3xl bg-[radial-gradient(120%_120%_at_90%_0%,_#FFFFFF_0%,_#F4F4F5_48%,_#E4E4E7_100%)] dark:bg-[radial-gradient(120%_120%_at_90%_0%,_rgba(255,255,255,0.12)_0%,_#18181B_50%,_#09090B_100%)] p-6 sm:p-8 shadow-sm">
        <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-white/80 dark:bg-white/10 blur-3xl" />

        <div className="relative z-10 space-y-4">
          {/* Hero Content */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-zinc-950 text-white dark:bg-white dark:text-black">
                <span className="w-1.5 h-1.5 rounded-full bg-white dark:bg-black animate-pulse" />
                {getCurrentFYLabel()} • Live GST Desk
              </span>

              {data?.company && (
                isAdmin ? (
                  <Link
                    href="/settings"
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-medium bg-white/85 dark:bg-zinc-800/80 hover:bg-white dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 shadow-xs transition-all"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/seturaksh-logo.png"
                      alt="SETURAKSH"
                      className="w-4 h-4 rounded-sm object-contain"
                    />
                    <span className="font-semibold">{data.company.company_name}</span>
                    <span className="text-zinc-400">•</span>
                    <span className="font-mono text-zinc-600 dark:text-zinc-300">
                      {data.company.gstin}
                    </span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => notifyAccessDenied()}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-medium bg-white/85 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-100 shadow-xs"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/seturaksh-logo.png"
                      alt="SETURAKSH"
                      className="w-4 h-4 rounded-sm object-contain"
                    />
                    <span className="font-semibold">{data.company.company_name}</span>
                    <span className="text-zinc-400">•</span>
                    <span className="font-mono text-zinc-600 dark:text-zinc-300">
                      {data.company.gstin}
                    </span>
                  </button>
                )
              )}

              {(data?.unmatchedBankCount ?? 0) > 0 && (
                <Link
                  href="/reconciliation"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-white/90 dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs transition-all"
                >
                  <Landmark className="w-3 h-3" />
                  {data?.unmatchedBankCount} Unmatched Bank Credit(s)
                </Link>
              )}
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-extrabold tracking-tight leading-tight bg-gradient-to-r from-black via-zinc-800 to-zinc-500 dark:from-white dark:via-zinc-200 dark:to-zinc-400 bg-clip-text text-transparent">
                Smart GST Billing &amp; Financial Command Center
              </h1>
              <p className="text-sm sm:text-[15px] text-zinc-600 dark:text-zinc-300 max-w-2xl leading-relaxed">
                Create GST invoices in seconds, track receivables, print Tally bills with dynamic UPI QR, and export full backups.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href="/documents/new?type=TAX_INVOICE"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-black via-zinc-800 to-zinc-700 hover:from-zinc-900 hover:to-zinc-600 dark:from-white dark:to-zinc-200 dark:text-black rounded-xl shadow-md shadow-black/15 transition-all hover:-translate-y-0.5"
              >
                <Plus className="w-4 h-4" />
                New Tax Invoice
              </Link>
              <Link
                href="/documents/new?type=QUOTATION"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-100 bg-white/90 hover:bg-white dark:bg-zinc-800/80 dark:hover:bg-zinc-800 rounded-xl shadow-xs transition-all hover:-translate-y-0.5"
              >
                <Plus className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                New Quotation
              </Link>
              <Link
                href="/documents/new?type=DELIVERY_CHALLAN"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-100 bg-white/90 hover:bg-white dark:bg-zinc-800/80 dark:hover:bg-zinc-800 rounded-xl shadow-xs transition-all hover:-translate-y-0.5"
              >
                <Plus className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                New Challan
              </Link>
              <button
                onClick={() => setShowAddClient(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-100 bg-white/90 hover:bg-white dark:bg-zinc-800/80 dark:hover:bg-zinc-800 rounded-xl shadow-xs transition-all hover:-translate-y-0.5"
              >
                <Users className="w-4 h-4 text-zinc-600 dark:text-zinc-300" />
                Add Client
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Primary KPI Cards (Sub-Admin hides Net Profit financial card) */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          isAdmin ? "xl:grid-cols-5" : "xl:grid-cols-4"
        } gap-4`}
      >
        <div className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#09090B_100%)] rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Total Sales
            </span>
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-black to-zinc-700 dark:from-white dark:to-zinc-300 text-white dark:text-black flex items-center justify-center shadow-xs">
              <IndianRupee className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-xl font-bold text-black dark:text-white tracking-tight">
            {loading ? "—" : formatINR(totalSales)}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>{data?.totalInvoicesCount ?? 0} Invoices</span>
            <Link
              href="/documents?type=TAX_INVOICE"
              className="inline-flex items-center gap-0.5 font-semibold text-black dark:text-white hover:underline"
            >
              View <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        <div className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#09090B_100%)] rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Received
            </span>
            <span className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 text-black dark:text-white flex items-center justify-center shadow-xs">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-xl font-bold text-black dark:text-white tracking-tight">
              {loading ? "—" : formatINR(amountReceived)}
            </span>
            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-200">
              {collectionPct}%
            </span>
          </div>
          <div className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
            Collected from clients
          </div>
        </div>

        <div className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#09090B_100%)] rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Pending Due
            </span>
            <span className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 text-black dark:text-white flex items-center justify-center shadow-xs">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-xl font-bold text-black dark:text-white tracking-tight">
              {loading ? "—" : formatINR(pendingBalance)}
            </span>
            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-200">
              {pendingPct}%
            </span>
          </div>
          <div className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
            Awaiting payment
          </div>
        </div>

        <div className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#09090B_100%)] rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Overdue
            </span>
            <span className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 text-black dark:text-white flex items-center justify-center shadow-xs">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3 text-xl font-bold text-black dark:text-white tracking-tight">
            {loading ? "—" : formatINR(overdueAmount)}
          </div>
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="text-zinc-500 dark:text-zinc-400">
              <strong className="text-black dark:text-white">
                {data?.overdueCount ?? 0}
              </strong>{" "}
              overdue
            </span>
            <button
              type="button"
              onClick={() => openWhatsAppForDoc()}
              className="inline-flex items-center gap-1 font-semibold text-black dark:text-white hover:underline"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Follow up →
            </button>
          </div>
        </div>

        {isAdmin && (
          <div className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#09090B_100%)] rounded-2xl p-5 shadow-sm hover:shadow-md transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Net Profit
              </span>
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-black to-zinc-700 dark:from-white dark:to-zinc-300 text-white dark:text-black flex items-center justify-center shadow-xs">
                <Wallet className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-3 text-xl font-bold text-black dark:text-white tracking-tight">
              {loading ? "—" : formatINR(netProfit)}
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Exp: {formatINR(totalExpenses)}</span>
              <Link
                href="/expenses"
                className="font-semibold text-black dark:text-white hover:underline"
              >
                Expenses →
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Compact Radiant Monochrome GST Summary + Quick Counts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {isAdmin && (
          <div className="lg:col-span-8 bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#09090B_100%)] rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ReceiptIndianRupee className="w-4 h-4 text-black dark:text-white" />
              <span className="text-sm font-semibold text-black dark:text-white">
                GST Summary
                {gstPeriod === "MONTH" && data?.monthlyGstSummary?.monthLabel
                  ? ` (${data.monthlyGstSummary.monthLabel})`
                  : ` (${getCurrentFYLabel()})`}
              </span>
            </div>
            <div className="inline-flex rounded-lg bg-zinc-200/70 dark:bg-zinc-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setGstPeriod("FY")}
                className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                  gstPeriod === "FY"
                    ? "bg-white dark:bg-zinc-700 text-black dark:text-white shadow-xs"
                    : "text-zinc-500 dark:text-zinc-400"
                }`}
              >
                Full FY
              </button>
              <button
                type="button"
                onClick={() => setGstPeriod("MONTH")}
                className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                  gstPeriod === "MONTH"
                    ? "bg-white dark:bg-zinc-700 text-black dark:text-white shadow-xs"
                    : "text-zinc-500 dark:text-zinc-400"
                }`}
              >
                This Month
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-white/80 dark:bg-zinc-800/70 shadow-xs">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">
                CGST Collected
              </div>
              <div className="text-sm font-bold text-black dark:text-white mt-0.5">
                {formatINR(activeGst.cgstTotal)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-white/80 dark:bg-zinc-800/70 shadow-xs">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">
                SGST Collected
              </div>
              <div className="text-sm font-bold text-black dark:text-white mt-0.5">
                {formatINR(activeGst.sgstTotal)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-white/80 dark:bg-zinc-800/70 shadow-xs">
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">
                IGST Collected
              </div>
              <div className="text-sm font-bold text-black dark:text-white mt-0.5">
                {formatINR(activeGst.igstTotal)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[radial-gradient(circle_at_top_right,_rgba(255,255,255,0.2),_transparent_60%),linear-gradient(135deg,#000000_0%,#27272A_100%)] dark:bg-gradient-to-br dark:from-white dark:to-zinc-300 text-white dark:text-black shadow-sm">
              <div className="text-[11px] text-zinc-300 dark:text-zinc-600 font-semibold">
                Net GST Payable
              </div>
              <div className="text-sm font-bold mt-0.5">
                {formatINR(totalGstTax)}
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Quick Document Counts (Borderless Radiant Monochrome) */}
        <div className={`${isAdmin ? "lg:col-span-4" : "lg:col-span-12"} grid grid-cols-2 ${isAdmin ? "" : "sm:grid-cols-4"} gap-3`}>
          <Link
            href="/documents?type=TAX_INVOICE"
            className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#18181B_100%)] rounded-2xl px-4 py-3 flex items-center justify-between hover:shadow-md transition-all shadow-sm"
          >
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-black dark:text-white" />
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                Invoices
              </span>
            </div>
            <span className="text-base font-bold text-black dark:text-white">
              {data?.totalInvoicesCount ?? 0}
            </span>
          </Link>

          <Link
            href="/documents?type=QUOTATION"
            className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#18181B_100%)] rounded-2xl px-4 py-3 flex items-center justify-between hover:shadow-md transition-all shadow-sm"
          >
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-black dark:text-white" />
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                Quotations
              </span>
            </div>
            <span className="text-base font-bold text-black dark:text-white">
              {data?.totalQuotationsCount ?? 0}
            </span>
          </Link>

          <Link
            href="/documents?type=DELIVERY_CHALLAN"
            className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#18181B_100%)] rounded-2xl px-4 py-3 flex items-center justify-between hover:shadow-md transition-all shadow-sm"
          >
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-black dark:text-white" />
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                Challans
              </span>
            </div>
            <span className="text-base font-bold text-black dark:text-white">
              {data?.totalChallansCount ?? 0}
            </span>
          </Link>

          <Link
            href="/documents?type=CREDIT_NOTE"
            className="bg-[radial-gradient(circle_at_top_right,_#FFFFFF_0%,_#F4F4F5_100%)] dark:bg-[radial-gradient(circle_at_top_right,_#27272A_0%,_#18181B_100%)] rounded-2xl px-4 py-3 flex items-center justify-between hover:shadow-md transition-all shadow-sm"
          >
            <div className="flex items-center gap-2">
              <ReceiptIndianRupee className="w-4 h-4 text-black dark:text-white" />
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                Credit Notes
              </span>
            </div>
            <span className="text-base font-bold text-black dark:text-white">
              {data?.totalCreditNotesCount ?? 0}
            </span>
          </Link>
        </div>
      </div>

      {/* Unified Monochrome Radiant Recent Bills & Invoices Table */}
      <div className="bg-[linear-gradient(180deg,#FFFFFF_0%,#FAFAFA_100%)] dark:bg-[linear-gradient(180deg,#18181B_0%,#09090B_100%)] rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-black dark:text-white" />
              <h2 className="font-semibold text-black dark:text-white text-sm">
                Recent Bills &amp; Invoices
              </h2>
            </div>

            <div className="inline-flex flex-wrap rounded-lg bg-zinc-100 dark:bg-zinc-800 p-0.5 text-xs">
              {[
                { key: "ALL", label: "All" },
                { key: "TAX_INVOICE", label: "Invoices" },
                { key: "DUE", label: "Pending / Overdue" },
                { key: "QUOTATION", label: "Quotations" },
                { key: "DELIVERY_CHALLAN", label: "Challans" },
                { key: "CREDIT_NOTE", label: "Credit Notes" },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setRecentTab(t.key as RecentTab)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    recentTab === t.key
                      ? "bg-white dark:bg-zinc-700 text-black dark:text-white shadow-xs"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-black dark:hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Search bill or client..."
                className="pl-8 pr-3 py-1.5 text-xs bg-zinc-100 dark:bg-zinc-800 rounded-lg text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-zinc-400"
              />
            </div>
            <Link
              href="/documents"
              className="text-xs font-semibold text-black dark:text-white hover:underline whitespace-nowrap"
            >
              View All →
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-50 dark:bg-zinc-800/70 text-xs uppercase text-zinc-500 dark:text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Bill No</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Client</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
                <th className="px-4 py-3 font-semibold text-right">Balance</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Quick Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-zinc-400">
                    Loading recent bills...
                  </td>
                </tr>
              ) : filteredRecentBills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-zinc-400">
                    No matching bills found.
                  </td>
                </tr>
              ) : (
                filteredRecentBills.map((doc) => (
                  <tr
                    key={doc.id}
                    className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/50 transition-colors"
                  >
                    <td className="px-4 py-3 font-semibold text-black dark:text-white whitespace-nowrap">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="hover:underline"
                      >
                        {doc.doc_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <DocTypeBadge type={doc.doc_type} />
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/clients/${doc.client_id}`}
                        className="flex items-center gap-2.5 group"
                      >
                        <span className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-[11px] font-bold flex items-center justify-center shrink-0">
                          {getInitials(doc.client_name)}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100 group-hover:underline truncate max-w-[230px]">
                            {doc.client_name}
                          </div>
                          {doc.client_gstin && (
                            <div className="text-[11px] font-mono text-zinc-400">
                              {doc.client_gstin}
                            </div>
                          )}
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                      <div>{formatDateIN(doc.doc_date)}</div>
                      {doc.due_date && doc.doc_type === "TAX_INVOICE" && (
                        <div className="text-[11px] text-zinc-400">
                          Due {formatDateIN(doc.due_date)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-black dark:text-white whitespace-nowrap">
                      {formatINR(doc.grand_total)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      {doc.doc_type === "TAX_INVOICE"
                        ? formatINR(doc.balance_due)
                        : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={doc.payment_status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/documents/${doc.id}`}
                          title="View or Edit"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-700"
                        >
                          <Eye className="w-3.5 h-3.5" /> Edit
                        </Link>
                        <Link
                          href={`/documents/${doc.id}/print`}
                          title="Print Tally PDF"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-700"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print
                        </Link>
                        {doc.doc_type === "TAX_INVOICE" && doc.balance_due > 0.01 && (
                          <>
                            <button
                              type="button"
                              disabled={markingPaidId === doc.id}
                              onClick={() => handleQuickMarkPaid(doc)}
                              title="Mark Full Balance Paid"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white dark:text-black bg-gradient-to-r from-black to-zinc-700 dark:from-white dark:to-zinc-200 rounded-md hover:opacity-85 disabled:opacity-50"
                            >
                              <CheckCheck className="w-3.5 h-3.5" /> Mark Paid
                            </button>
                            <button
                              onClick={() => setPaymentDoc(doc)}
                              title="Record Partial / Custom Payment"
                              className="p-1.5 rounded-md text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            >
                              <CreditCard className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => openWhatsAppForDoc(doc.id)}
                              title="Send WhatsApp Reminder"
                              className="p-1.5 rounded-md text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {(doc.doc_type === "QUOTATION" ||
                          doc.doc_type === "DELIVERY_CHALLAN") && (
                          <button
                            onClick={() => handleConvert(doc, "TAX_INVOICE")}
                            disabled={convertingId === doc.id}
                            title="Convert to Tax Invoice"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-black dark:text-white bg-zinc-100 dark:bg-zinc-800 rounded-md hover:bg-zinc-200 dark:hover:bg-zinc-700"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                            To Invoice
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
          onSaved={loadDashboard}
        />
      )}

      {showAddClient && (
        <ClientFormModal
          onClose={() => setShowAddClient(false)}
          onSaved={() => {
            loadDashboard();
          }}
        />
      )}

      {showWhatsAppModal && (
        <WhatsAppReminderModal
          docs={data?.recentBills || []}
          initialDocId={whatsappTargetId || undefined}
          companyName={data?.company?.company_name}
          upiId={data?.company?.upi_id}
          onClose={() => setShowWhatsAppModal(false)}
        />
      )}
    </div>
  );
}
