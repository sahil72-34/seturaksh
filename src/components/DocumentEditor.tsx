"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Save,
  Printer,
  Plus,
  Trash2,
  ArrowRightLeft,
  Sparkles,
  Loader2,
  Search,
  UserPlus,
  CreditCard,
  ArrowLeft,
  CheckCircle2,
  Keyboard,
} from "lucide-react";
import {
  addDaysISO,
  amountInWordsINR,
  calculateDocumentTotals,
  docTypeLabel,
  formatDateIN,
  formatINR,
  todayISO,
} from "@/lib/gst-utils";
import { INDIAN_STATES } from "@/lib/indian-states";
import type {
  BillingDocument,
  Client,
  CompanySettings,
  DocumentItem,
  DocumentType,
  MasterItem,
  PaymentRecord,
} from "@/lib/types";
import { StatusBadge } from "./StatusBadge";
import PaymentModal from "./PaymentModal";

interface DocumentEditorProps {
  mode: "create" | "edit";
  initialType?: DocumentType;
  initialClientId?: string;
  documentId?: string;
}

const EMPTY_ITEM = (idx: number): DocumentItem => ({
  sort_order: idx,
  description: "",
  hsn_sac: "",
  quantity: 1,
  unit: "Nos",
  rate: 0,
  discount_percent: 0,
  gst_rate: 18,
  taxable_value: 0,
  cgst_amount: 0,
  sgst_amount: 0,
  igst_amount: 0,
  line_total: 0,
});

export default function DocumentEditor({
  mode,
  initialType = "TAX_INVOICE",
  initialClientId = "",
  documentId,
}: DocumentEditorProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [converting, setConverting] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);

  // Document fields
  const [docType, setDocType] = useState<DocumentType>(initialType);
  const [docNumber, setDocNumber] = useState("");
  const [docDate, setDocDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(addDaysISO(todayISO(), 15));
  const [poNumber, setPoNumber] = useState("");
  const [ewayBillNo, setEwayBillNo] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");

  // Client selection / inline creation
  const [clientMode, setClientMode] = useState<"existing" | "new">("existing");
  const [selectedClientId, setSelectedClientId] = useState(initialClientId);
  const [clientSearch, setClientSearch] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [clientName, setClientName] = useState("");
  const [clientTradeName, setClientTradeName] = useState("");
  const [clientGstin, setClientGstin] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [clientShippingAddress, setClientShippingAddress] = useState("");
  const [clientCity, setClientCity] = useState("");
  const [clientState, setClientState] = useState("Maharashtra");
  const [clientStateCode, setClientStateCode] = useState("27");
  const [clientPincode, setClientPincode] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [gstLookupLoading, setGstLookupLoading] = useState(false);
  const [gstLookupMsg, setGstLookupMsg] = useState("");
  const [gstVerified, setGstVerified] = useState(false);
  const [gstinHistory, setGstinHistory] = useState<{
    summary: {
      total_billed: number;
      total_paid: number;
      pending_balance: number;
      invoice_count: number;
      quotation_count: number;
      challan_count: number;
    };
    documents: Array<{
      id: string;
      doc_type: string;
      doc_number: string;
      doc_date: string;
      grand_total: number;
      balance_due: number;
      payment_status: string;
    }>;
  } | null>(null);

  const [isInterStateOverride, setIsInterStateOverride] = useState<boolean | null>(
    null
  );

  const [items, setItems] = useState<DocumentItem[]>([EMPTY_ITEM(0)]);
  const [existingDoc, setExistingDoc] = useState<BillingDocument | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  const descRefs = useRef<(HTMLInputElement | null)[]>([]);

  const applyClientFields = useCallback((c: Client) => {
    setSelectedClientId(c.id);
    setClientName(c.legal_name);
    setClientTradeName(c.trade_name || c.legal_name);
    setClientGstin(c.gstin || "");
    setClientAddress(
      [c.billing_address, c.city].filter(Boolean).join(", ")
    );
    setClientShippingAddress(
      [c.shipping_address || c.billing_address, c.city]
        .filter(Boolean)
        .join(", ")
    );
    setClientCity(c.city || "");
    setClientState(c.state || "Maharashtra");
    setClientStateCode(c.state_code || "27");
    setClientPincode(c.pincode || "");
    setClientPhone(c.phone || "");
    setClientEmail(c.email || "");
    setIsInterStateOverride(null);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, clientsRes, itemsRes] = await Promise.all([
        fetch("/api/settings", { cache: "no-store" }),
        fetch("/api/clients", { cache: "no-store" }),
        fetch("/api/items", { cache: "no-store" }),
      ]);
      const settingsJson = await settingsRes.json();
      const clientsJson = await clientsRes.json();
      const itemsJson = await itemsRes.json();
      const comp: CompanySettings | null = settingsJson.settings || null;
      const cliList: Client[] = clientsJson.clients || [];
      setCompany(comp);
      setClients(cliList);
      setMasterItems(itemsJson.items || []);

      if (mode === "edit" && documentId) {
        const docRes = await fetch(`/api/documents/${documentId}`, {
          cache: "no-store",
        });
        if (!docRes.ok) {
          setError("Document not found");
          return;
        }
        const docJson = await docRes.json();
        const d: BillingDocument = docJson.document;
        setExistingDoc(d);
        setDocType(d.doc_type);
        setDocNumber(d.doc_number);
        setDocDate(d.doc_date);
        setDueDate(d.due_date || "");
        setSelectedClientId(d.client_id);
        setClientName(d.client_name);
        setClientGstin(d.client_gstin);
        setClientAddress(d.client_address);
        setClientShippingAddress(d.client_shipping_address);
        setClientState(d.client_state);
        setClientStateCode(d.client_state_code);
        setClientPincode(d.client_pincode);
        setIsInterStateOverride(d.is_inter_state === 1);
        setPoNumber(d.po_number || "");
        setEwayBillNo(d.eway_bill_no || "");
        setVehicleNo(d.vehicle_no || "");
        setNotes(d.notes || "");
        setTerms(d.terms || "");
        setItems(d.items && d.items.length > 0 ? d.items : [EMPTY_ITEM(0)]);
        setPayments(d.payments || []);
      } else {
        if (comp) {
          setTerms(comp.terms_and_conditions || "");
          setClientState(comp.state);
          setClientStateCode(comp.state_code);
        }
        if (initialClientId) {
          const found = cliList.find((c) => c.id === initialClientId);
          if (found) applyClientFields(found);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [mode, documentId, initialClientId, applyClientFields]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const companyStateCode = company?.state_code || "27";
  const isInterState =
    isInterStateOverride !== null
      ? isInterStateOverride
      : clientStateCode !== companyStateCode;

  const totals = calculateDocumentTotals(items, isInterState);

  const handleInlineGstinLookup = async (val: string) => {
    const clean = val.trim().toUpperCase();
    setClientGstin(clean);
    setGstLookupMsg("");

    if (clean.length !== 15) {
      setGstVerified(false);
      setGstinHistory(null);
      return;
    }

    setGstLookupLoading(true);
    try {
      const res = await fetch(`/api/gstin/${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (res.ok && json.valid && json.data) {
        if (json.savedClient) {
          setClientMode("existing");
          applyClientFields(json.savedClient as Client);
          setGstVerified(true);
          setGstinHistory(json.history || null);
          setGstLookupMsg(
            `Saved Client Loaded (${json.savedClient.legal_name}) — ${(json.savedClient.state_code || "") !== companyStateCode ? "IGST" : "CGST + SGST"}`
          );
          return;
        }
        const d = json.data;
        setClientName(d.legal_name);
        setClientTradeName(d.trade_name || d.legal_name);
        setClientAddress(d.billing_address);
        setClientShippingAddress(d.billing_address);
        setClientCity(d.city || "");
        setClientState(d.state);
        setClientStateCode(d.state_code);
        setClientPincode(d.pincode || "");
        setGstVerified(true);
        setGstinHistory(json.history || null);
        setIsInterStateOverride(null);
        setGstLookupMsg(
          `GSTIN Verified (${d.state}) — ${
            d.state_code !== companyStateCode ? "IGST" : "CGST + SGST"
          }`
        );
      } else {
        setGstLookupMsg(json.error || "Invalid GSTIN format");
        setGstVerified(false);
        setGstinHistory(null);
      }
    } catch {
      setGstLookupMsg("GSTIN lookup failed");
    } finally {
      setGstLookupLoading(false);
    }
  };

  useEffect(() => {
    const clean = clientGstin.trim().toUpperCase();
    if (clean.length !== 15) {
      setGstinHistory(null);
      return;
    }
    let active = true;
    fetch(`/api/gstin/${encodeURIComponent(clean)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json?.history) setGstinHistory(json.history);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [clientGstin]);

  const updateItem = (
    idx: number,
    field: keyof DocumentItem,
    value: string | number
  ) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const addRow = (focusNew = true) => {
    setItems((prev) => {
      const nextIdx = prev.length;
      setTimeout(() => {
        if (focusNew) descRefs.current[nextIdx]?.focus();
      }, 30);
      return [...prev, EMPTY_ITEM(nextIdx)];
    });
  };

  const removeRow = (idx: number) => {
    setItems((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)
    );
  };

  const handleRowKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    idx: number,
    isLastCol: boolean
  ) => {
    if (e.key === "Enter" && isLastCol) {
      e.preventDefault();
      if (idx === items.length - 1) {
        addRow(true);
      } else {
        descRefs.current[idx + 1]?.focus();
      }
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError("");
    setToast("");

    if (clientMode === "existing" && !selectedClientId) {
      setError("Please select a client or switch to Quick Add New Client");
      return;
    }
    if (clientMode === "new" && !clientName.trim()) {
      setError("Client Legal Name is required");
      return;
    }
    if (items.every((it) => !it.description.trim())) {
      setError("Please enter at least one line item description");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        doc_type: docType,
        doc_number: docNumber || undefined,
        doc_date: docDate,
        due_date: dueDate,
        client_id: clientMode === "existing" ? selectedClientId : undefined,
        client_payload:
          clientMode === "new"
            ? {
                gstin: clientGstin,
                legal_name: clientName,
                trade_name: clientTradeName || clientName,
                billing_address: clientAddress,
                shipping_address: clientShippingAddress || clientAddress,
                city: clientCity,
                state: clientState,
                state_code: clientStateCode,
                pincode: clientPincode,
                phone: clientPhone,
                email: clientEmail,
                gst_verified: gstVerified,
              }
            : undefined,
        client_name: clientName,
        client_gstin: clientGstin,
        client_address: clientAddress,
        client_shipping_address: clientShippingAddress,
        client_state: clientState,
        client_state_code: clientStateCode,
        client_pincode: clientPincode,
        is_inter_state: isInterState,
        po_number: poNumber,
        eway_bill_no: ewayBillNo,
        vehicle_no: vehicleNo,
        notes,
        terms,
        items: items.filter((it) => it.description.trim() !== ""),
      };

      const url =
        mode === "edit" && documentId
          ? `/api/documents/${documentId}`
          : "/api/documents";
      const method = mode === "edit" ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to save document");
        return;
      }

      if (mode === "create") {
        router.push(`/documents/${json.document.id}`);
      } else {
        setToast("Document saved successfully");
        await loadData();
      }
    } catch {
      setError("Network error while saving document");
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (
    targetType: "TAX_INVOICE" | "DELIVERY_CHALLAN" | "CREDIT_NOTE"
  ) => {
    if (!documentId) return;
    setConverting(true);
    try {
      const res = await fetch(`/api/documents/${documentId}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_type: targetType }),
      });
      const json = await res.json();
      if (res.ok && json.document?.id) {
        router.push(`/documents/${json.document.id}`);
      } else {
        setError(json.error || "Conversion failed");
      }
    } finally {
      setConverting(false);
    }
  };

  const filteredClients = clients.filter((c) => {
    const q = clientSearch.toLowerCase();
    return (
      c.legal_name.toLowerCase().includes(q) ||
      c.trade_name.toLowerCase().includes(q) ||
      c.gstin.toLowerCase().includes(q) ||
      c.city.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return <div className="py-16 text-center text-slate-500">Loading billing workspace...</div>;
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            href="/documents"
            className="mt-1 p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">
                {mode === "create"
                  ? `New ${docTypeLabel(docType)}`
                  : `${docTypeLabel(docType)} ${docNumber}`}
              </h1>
              {existingDoc && <StatusBadge status={existingDoc.payment_status} />}
            </div>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5" />
              Fast entry: press <kbd className="px-1.5 py-0.5 bg-slate-200 rounded text-[10px]">Tab</kbd> across columns and <kbd className="px-1.5 py-0.5 bg-slate-200 rounded text-[10px]">Enter</kbd> on GST% to add the next row
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === "edit" && existingDoc && (
            <>
              {existingDoc.doc_type === "QUOTATION" && (
                <button
                  type="button"
                  disabled={converting}
                  onClick={() => handleConvert("TAX_INVOICE")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Convert → Tax Invoice
                </button>
              )}
              {existingDoc.doc_type === "TAX_INVOICE" && (
                <>
                  <button
                    type="button"
                    disabled={converting}
                    onClick={() => handleConvert("DELIVERY_CHALLAN")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Convert → Delivery Challan
                  </button>
                  <button
                    type="button"
                    disabled={converting}
                    onClick={() => handleConvert("CREDIT_NOTE")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Issue Credit Note
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#047857] bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Record Payment
                  </button>
                </>
              )}
              {existingDoc.doc_type === "DELIVERY_CHALLAN" && (
                <button
                  type="button"
                  disabled={converting}
                  onClick={() => handleConvert("TAX_INVOICE")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Convert → Tax Invoice
                </button>
              )}

              <Link
                href={`/documents/${existingDoc.id}/print`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Printer className="w-4 h-4" />
                Tally Print
              </Link>
            </>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 shadow-sm disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? "Saving..." : mode === "create" ? "Save Document" : "Update Document"}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}
      {toast && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      {/* Document Meta + Client Selection */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Client & GSTIN Panel */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Party / Client Details
            </h2>
            {mode === "create" && (
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
                <button
                  type="button"
                  onClick={() => setClientMode("existing")}
                  className={`px-3 py-1 rounded-md font-medium ${
                    clientMode === "existing"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500"
                  }`}
                >
                  Existing Client
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setClientMode("new");
                    setSelectedClientId("");
                    setClientName("");
                    setClientGstin("");
                    setClientAddress("");
                    setClientShippingAddress("");
                  }}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-md font-medium ${
                    clientMode === "new"
                      ? "bg-[#2563EB] text-white shadow-sm"
                      : "text-slate-500"
                  }`}
                >
                  <UserPlus className="w-3 h-3" /> New Client + GSTIN Autofill
                </button>
              </div>
            )}
          </div>

          {clientMode === "existing" ? (
            <div className="relative">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Search & Select Saved Client *
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Type client name or GSTIN..."
                  value={
                    dropdownOpen
                      ? clientSearch
                      : clientName || clientSearch
                  }
                  onFocus={() => {
                    setClientSearch("");
                    setDropdownOpen(true);
                  }}
                  onChange={(e) => {
                    setClientSearch(e.target.value);
                    setDropdownOpen(true);
                  }}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                />
              </div>

              {dropdownOpen && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                  {filteredClients.length === 0 ? (
                    <div className="p-3 text-xs text-slate-400">
                      No matching clients. Switch to &quot;New Client + GSTIN Autofill&quot;.
                    </div>
                  ) : (
                    filteredClients.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          applyClientFields(c);
                          setDropdownOpen(false);
                        }}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 border-b border-slate-100 last:border-none"
                      >
                        <div className="font-medium text-sm text-slate-900">
                          {c.legal_name}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-3 mt-0.5">
                          <span className="font-mono">
                            {c.gstin || "Unregistered"}
                          </span>
                          <span>
                            {c.city}, {c.state} ({c.state_code})
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="p-3.5 rounded-lg bg-blue-50/70 border border-blue-200 space-y-2">
              <label className="block text-xs font-semibold text-slate-800">
                Enter 15-Digit GSTIN (Auto-populates & saves client automatically)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={15}
                  placeholder="e.g. 24AAACS4421E1Z7"
                  value={clientGstin}
                  onChange={(e) => handleInlineGstinLookup(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm uppercase font-mono bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => handleInlineGstinLookup(clientGstin)}
                  disabled={gstLookupLoading || clientGstin.length !== 15}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg disabled:opacity-50"
                >
                  {gstLookupLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Autofill
                </button>
              </div>
              {gstLookupMsg && (
                <div className="text-xs font-medium text-emerald-700">
                  {gstLookupMsg}
                </div>
              )}
            </div>
          )}

          {/* Editable Party Details for this bill */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Billing Legal Name *
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Client GSTIN
              </label>
              <input
                type="text"
                maxLength={15}
                value={clientGstin}
                onChange={(e) => setClientGstin(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Billing Address
              </label>
              <textarea
                rows={2}
                value={clientAddress}
                onChange={(e) => setClientAddress(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Shipping Address
              </label>
              <textarea
                rows={2}
                value={clientShippingAddress}
                onChange={(e) => setClientShippingAddress(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Place of Supply (State)
              </label>
              <select
                value={clientState}
                onChange={(e) => {
                  const s = INDIAN_STATES.find((x) => x.name === e.target.value);
                  setClientState(e.target.value);
                  if (s) setClientStateCode(s.code);
                  setIsInterStateOverride(null);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.name}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Pincode
                </label>
                <input
                  type="text"
                  value={clientPincode}
                  onChange={(e) => setClientPincode(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  GST Tax Mode
                </label>
                <button
                  type="button"
                  onClick={() => setIsInterStateOverride(!isInterState)}
                  className={`w-full px-2.5 py-2 text-xs font-semibold rounded-lg border ${
                    isInterState
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-emerald-50 text-emerald-800 border-emerald-200"
                  }`}
                >
                  {isInterState ? "IGST (Inter)" : "CGST+SGST"}
                </button>
              </div>
            </div>
          </div>

          {gstinHistory && gstinHistory.documents.length > 0 && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  GSTIN Billing &amp; Payment History ({gstinHistory.documents.length} Docs)
                </span>
                {selectedClientId && (
                  <Link
                    href={`/clients/${selectedClientId}`}
                    className="font-semibold text-[#2563EB] hover:underline"
                  >
                    Open Full Client Ledger →
                  </Link>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="bg-white rounded px-2 py-1 border border-slate-200">
                  <span className="text-slate-500">Billed:</span>{" "}
                  <strong className="text-slate-900">
                    {formatINR(gstinHistory.summary.total_billed)}
                  </strong>
                </div>
                <div className="bg-white rounded px-2 py-1 border border-slate-200">
                  <span className="text-slate-500">Received:</span>{" "}
                  <strong className="text-emerald-700">
                    {formatINR(gstinHistory.summary.total_paid)}
                  </strong>
                </div>
                <div className="bg-white rounded px-2 py-1 border border-slate-200">
                  <span className="text-slate-500">Pending:</span>{" "}
                  <strong className="text-amber-700">
                    {formatINR(gstinHistory.summary.pending_balance)}
                  </strong>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {gstinHistory.documents.slice(0, 5).map((h) => (
                  <Link
                    key={h.id}
                    href={`/documents/${h.id}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] bg-white border border-slate-200 rounded hover:border-[#2563EB] text-slate-700"
                  >
                    <span className="font-semibold">{h.doc_number}</span>
                    <span className="text-slate-400">({formatINR(h.grand_total)})</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Document Meta */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Document Metadata
          </h2>

          <div className="grid grid-cols-2 gap-3">
            {mode === "create" && (
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Document Type
                </label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as DocumentType)}
                  className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white"
                >
                  <option value="TAX_INVOICE">Tax Invoice</option>
                  <option value="QUOTATION">Quotation / Estimate</option>
                  <option value="DELIVERY_CHALLAN">Delivery Challan</option>
                  <option value="CREDIT_NOTE">Credit Note (Sales Return)</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Document Number
              </label>
              <input
                type="text"
                placeholder="Auto-generated"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Document Date *
              </label>
              <input
                type="date"
                value={docDate}
                onChange={(e) => setDocDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {docType !== "DELIVERY_CHALLAN" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {docType === "QUOTATION" ? "Valid Until" : "Due Date"}
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                PO / Reference No
              </label>
              <input
                type="text"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                placeholder="Buyer Order No"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                E-Way Bill No
              </label>
              <input
                type="text"
                value={ewayBillNo}
                onChange={(e) => setEwayBillNo(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Vehicle / LR No
              </label>
              <input
                type="text"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value)}
                placeholder="MH02AB1234"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {existingDoc?.converted_from_number && (
            <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-800">
              Converted from{" "}
              <Link
                href={`/documents/${existingDoc.converted_from_id}`}
                className="font-semibold underline"
              >
                {existingDoc.converted_from_number}
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Line Items Table (Keyboard-friendly Tally Entry) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h2 className="text-sm font-semibold text-slate-900">
            Item Particulars & GST Breakup
          </h2>
          <button
            type="button"
            onClick={() => addRow(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#2563EB] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
          >
            <Plus className="w-3.5 h-3.5" /> Add Row
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2.5 w-8">#</th>
                <th className="px-2 py-2.5 min-w-[220px]">Description</th>
                <th className="px-2 py-2.5 w-24">HSN / SAC</th>
                <th className="px-2 py-2.5 w-20 text-right">Qty</th>
                <th className="px-2 py-2.5 w-20">Unit</th>
                <th className="px-2 py-2.5 w-28 text-right">Rate (₹)</th>
                <th className="px-2 py-2.5 w-20 text-right">Disc %</th>
                <th className="px-2 py-2.5 w-24">GST %</th>
                <th className="px-2 py-2.5 w-28 text-right">Taxable</th>
                <th className="px-2 py-2.5 w-28 text-right">Total (₹)</th>
                <th className="px-2 py-2.5 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {totals.items.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/50">
                  <td className="px-3 py-2 text-slate-400 font-medium">
                    {idx + 1}
                  </td>
                  <td className="px-2 py-2 space-y-1">
                    {masterItems.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          const found = masterItems.find(
                            (m) => m.id === e.target.value
                          );
                          if (!found) return;
                          setItems((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? {
                                    ...r,
                                    description: found.name,
                                    hsn_sac: found.hsn_sac,
                                    unit: found.unit,
                                    rate: found.rate,
                                    gst_rate: found.gst_rate,
                                  }
                                : r
                            )
                          );
                        }}
                        className="w-full px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded text-slate-600 focus:outline-none focus:border-[#2563EB]"
                      >
                        <option value="">+ Auto-fill from Saved Items...</option>
                        {masterItems.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.hsn_sac || "No HSN"} • ₹{m.rate} • {m.gst_rate}%)
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      ref={(el) => {
                        descRefs.current[idx] = el;
                      }}
                      type="text"
                      placeholder="Product / Service description"
                      value={items[idx].description}
                      onChange={(e) =>
                        updateItem(idx, "description", e.target.value)
                      }
                      className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563EB]"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="text"
                      placeholder="998314"
                      value={items[idx].hsn_sac}
                      onChange={(e) =>
                        updateItem(idx, "hsn_sac", e.target.value)
                      }
                      className="w-full px-2 py-1.5 text-sm font-mono border border-slate-300 rounded focus:outline-none focus:border-[#2563EB]"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={items[idx].quantity}
                      onChange={(e) =>
                        updateItem(
                          idx,
                          "quantity",
                          parseFloat(e.target.value) || 0
                        )
                      }
                      className="w-full px-2 py-1.5 text-sm text-right border border-slate-300 rounded focus:outline-none focus:border-[#2563EB]"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="text"
                      value={items[idx].unit}
                      onChange={(e) => updateItem(idx, "unit", e.target.value)}
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 rounded focus:outline-none focus:border-[#2563EB]"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={items[idx].rate}
                      onChange={(e) =>
                        updateItem(idx, "rate", parseFloat(e.target.value) || 0)
                      }
                      className="w-full px-2 py-1.5 text-sm text-right border border-slate-300 rounded focus:outline-none focus:border-[#2563EB]"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={items[idx].discount_percent}
                      onChange={(e) =>
                        updateItem(
                          idx,
                          "discount_percent",
                          parseFloat(e.target.value) || 0
                        )
                      }
                      className="w-full px-2 py-1.5 text-sm text-right border border-slate-300 rounded focus:outline-none focus:border-[#2563EB]"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      value={items[idx].gst_rate}
                      onChange={(e) =>
                        updateItem(idx, "gst_rate", Number(e.target.value))
                      }
                      onKeyDown={(e) => handleRowKeyDown(e, idx, true)}
                      className="w-full px-2 py-1.5 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-[#2563EB]"
                    >
                      <option value={0}>0%</option>
                      <option value={5}>5%</option>
                      <option value={12}>12%</option>
                      <option value={18}>18%</option>
                      <option value={28}>28%</option>
                    </select>
                  </td>
                  <td className="px-2 py-2 text-right font-medium text-slate-700 whitespace-nowrap">
                    {formatINR(row.taxable_value)}
                  </td>
                  <td className="px-2 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                    {formatINR(row.line_total)}
                  </td>
                  <td className="px-2 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      disabled={items.length <= 1}
                      className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Totals + Notes & Terms */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Amount in Words
            </label>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700">
              {amountInWordsINR(totals.grand_total)}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Notes / Remarks
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Internal or customer-facing notes"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Terms & Conditions
            </label>
            <textarea
              rows={3}
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
            GST Tax Summary
          </h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal (Gross)</span>
              <span>{formatINR(totals.subtotal)}</span>
            </div>
            {totals.total_discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span>-{formatINR(totals.total_discount)}</span>
              </div>
            )}
            <div className="flex justify-between font-medium text-slate-800 border-t border-slate-100 pt-2">
              <span>Taxable Value</span>
              <span>{formatINR(totals.taxable_total)}</span>
            </div>

            {isInterState ? (
              <div className="flex justify-between text-slate-700">
                <span>IGST</span>
                <span>{formatINR(totals.igst_total)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between text-slate-700">
                  <span>CGST</span>
                  <span>{formatINR(totals.cgst_total)}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>SGST</span>
                  <span>{formatINR(totals.sgst_total)}</span>
                </div>
              </>
            )}

            <div className="flex justify-between text-slate-500 text-xs">
              <span>Round Off</span>
              <span>
                {totals.round_off >= 0 ? "+" : ""}
                {totals.round_off.toFixed(2)}
              </span>
            </div>

            <div className="flex justify-between text-lg font-bold text-slate-900 border-t border-slate-200 pt-3">
              <span>Grand Total</span>
              <span>{formatINR(totals.grand_total)}</span>
            </div>

            {existingDoc && existingDoc.doc_type === "TAX_INVOICE" && (
              <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                <div className="flex justify-between text-[#047857] font-semibold">
                  <span>Amount Paid</span>
                  <span>{formatINR(existingDoc.amount_paid)}</span>
                </div>
                <div className="flex justify-between text-amber-700 font-semibold">
                  <span>Balance Due</span>
                  <span>
                    {formatINR(
                      Math.max(0, totals.grand_total - existingDoc.amount_paid)
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Payment History Table on Edit Invoice */}
      {mode === "edit" && existingDoc?.doc_type === "TAX_INVOICE" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <h3 className="text-sm font-semibold text-slate-900">
              Payment History ({payments.length})
            </h3>
            <button
              type="button"
              onClick={() => setPaymentModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#10B981] rounded-lg hover:bg-emerald-600"
            >
              <CreditCard className="w-3.5 h-3.5" /> Record Payment
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5">Reference / UTR</th>
                  <th className="px-4 py-2.5">Notes</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-5 text-center text-slate-400">
                      No payments recorded yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5">{formatDateIN(p.payment_date)}</td>
                      <td className="px-4 py-2.5 font-medium">{p.payment_mode}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">
                        {p.reference_no || "-"}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{p.notes || "-"}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-[#047857]">
                        {formatINR(p.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {paymentModalOpen && existingDoc && (
        <PaymentModal
          doc={existingDoc}
          onClose={() => setPaymentModalOpen(false)}
          onSaved={loadData}
        />
      )}
    </form>
  );
}
