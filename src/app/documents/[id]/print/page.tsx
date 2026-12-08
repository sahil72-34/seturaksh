"use client";

import React, { useEffect, useRef, useState, use } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  ArrowLeft,
  Printer,
  RectangleVertical,
  RectangleHorizontal,
  Trash2,
  RotateCcw,
  Upload,
  Plus,
  X,
  AlertTriangle,
} from "lucide-react";
import {
  amountInWordsINR,
  calculateDocumentTotals,
  docTypeLabel,
  formatINR,
  round2,
} from "@/lib/gst-utils";
import type { BillingDocument, CompanySettings, DocumentItem } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

type PrintOrientation = "vertical" | "horizontal";
type PrintDocument = BillingDocument & {
  client_email?: string;
  client_phone?: string;
};

interface EditableItem {
  id: string;
  description: string;
  hsn_sac: string;
  quantity: number | "";
  unit: string;
  rate: number | "";
  discount_percent: number;
  gst_rate: number | "";
}

interface InvoiceDraft {
  docTitle: string;
  docType: BillingDocument["doc_type"];
  // Company Header
  companyLogo: string;
  logoSizePx: 48 | 64 | 80 | 96;
  companyName: string;
  companyAddressLine: string;
  companyMobile: string;
  companyEmail: string;
  companyGstin: string;
  companyState: string;
  companyStateCode: string;
  // Buyer Details
  buyerName: string;
  buyerAddress: string;
  buyerGstin: string;
  buyerEmail: string;
  buyerMobile: string;
  buyerState: string;
  buyerStateCode: string;
  // Invoice Metadata (8 Tally cells)
  invoiceNoLabel: string;
  invoiceNo: string;
  dated: string;
  deliveryNote: string;
  paymentTerms: string;
  referenceNoDate: string;
  otherReferences: string;
  buyersOrderNo: string;
  dueDateLabel: string;
  dueDate: string;
  // Items & Tax Mode
  isInterState: boolean;
  items: EditableItem[];
  amountPaid: number | "";
  amountInWordsOverride: string | null;
  showTaxSummary: boolean;
  // Bottom Sections
  upiId: string;
  declaration: string;
  terms: string;
  acHolderName: string;
  bankName: string;
  accountNumber: string;
  branchAndIfsc: string;
  signatoryCompany: string;
  signatoryTitle: string;
  jurisdictionCity: string;
  footerNote: string;
}

function formatDateSlash(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const parts = isoDate.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function createEmptyItem(idx = 0): EditableItem {
  return {
    id: `row_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    description: "",
    hsn_sac: "",
    quantity: "",
    unit: "",
    rate: "",
    discount_percent: 0,
    gst_rate: "",
  };
}

function buildInitialDraft(
  doc: PrintDocument,
  company: CompanySettings
): InvoiceDraft {
  const isInterState = doc.is_inter_state === 1;
  const addressParts = [
    company.address,
    company.city,
    company.state,
    company.pincode,
  ]
    .filter(Boolean)
    .join(", ");

  const buyerAddr = [doc.client_address, doc.client_pincode]
    .filter(Boolean)
    .join(" - ");

  const docNoLabel =
    doc.doc_type === "QUOTATION"
      ? "Quotation No."
      : doc.doc_type === "DELIVERY_CHALLAN"
      ? "Challan No."
      : doc.doc_type === "CREDIT_NOTE"
      ? "Credit Note No."
      : "Invoice No.";

  const mappedItems: EditableItem[] = (doc.items || []).map((it, idx) => ({
    id: it.id || `item_${idx}`,
    description: it.description || "",
    hsn_sac: it.hsn_sac || "",
    quantity: Number(it.quantity) || 0,
    unit: it.unit || "Nos",
    rate: Number(it.rate) || 0,
    discount_percent: Number(it.discount_percent) || 0,
    gst_rate: Number(it.gst_rate) || 0,
  }));

  return {
    docTitle: docTypeLabel(doc.doc_type).toUpperCase(),
    docType: doc.doc_type,
    companyLogo: company.logo_url || "/seturaksh-logo.png",
    logoSizePx: 64,
    companyName: company.company_name || "",
    companyAddressLine: addressParts,
    companyMobile: company.phone || "",
    companyEmail: company.email || "",
    companyGstin: company.gstin || "",
    companyState: company.state || "",
    companyStateCode: company.state_code || "",
    buyerName: doc.client_name || "",
    buyerAddress: buyerAddr,
    buyerGstin: doc.client_gstin || "",
    buyerEmail: doc.client_email || "",
    buyerMobile: doc.client_phone || "",
    buyerState: doc.client_state || "",
    buyerStateCode: doc.client_state_code || "",
    invoiceNoLabel: docNoLabel,
    invoiceNo: doc.doc_number || "",
    dated: formatDateSlash(doc.doc_date),
    deliveryNote: doc.notes || "",
    paymentTerms:
      doc.doc_type === "TAX_INVOICE"
        ? doc.payment_status === "PAID"
          ? "PAID"
          : "IMMEDIATE"
        : "AS AGREED",
    referenceNoDate: doc.eway_bill_no
      ? `E-Way: ${doc.eway_bill_no}`
      : doc.converted_from_number
      ? `Ref: ${doc.converted_from_number}`
      : "",
    otherReferences: doc.vehicle_no
      ? `Vehicle: ${doc.vehicle_no}`
      : isInterState
      ? "IGST (Inter-State)"
      : "CGST + SGST",
    buyersOrderNo: doc.po_number || "",
    dueDateLabel: doc.doc_type === "QUOTATION" ? "Valid Until" : "Due Date",
    dueDate: doc.due_date ? formatDateSlash(doc.due_date) : "",
    isInterState,
    items: mappedItems.length > 0 ? mappedItems : [createEmptyItem(0)],
    amountPaid: Number(doc.amount_paid) || 0,
    amountInWordsOverride: null,
    showTaxSummary: true,
    upiId: company.upi_id || "",
    declaration:
      "We declare that this invoice shows the actual price of the goods/services and that all particulars are true and correct.",
    terms: doc.terms || company.terms_and_conditions || "",
    acHolderName: company.company_name || "",
    bankName: company.bank_name || "",
    accountNumber: company.account_number || "",
    branchAndIfsc: [company.branch_name, company.ifsc_code]
      .filter(Boolean)
      .join(" & "),
    signatoryCompany: company.company_name || "",
    signatoryTitle: company.signatory_name || "Authorised Signatory",
    jurisdictionCity: (company.city || "VADODARA").toUpperCase(),
    footerNote: "This is a Computer Generated Invoice",
  };
}

function InlineInput({
  value,
  onChange,
  placeholder,
  className = "",
  align = "left",
  type = "text",
  readOnly = false,
  onReadOnlyClick,
}: {
  value: string | number;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  align?: "left" | "center" | "right";
  type?: "text" | "number";
  readOnly?: boolean;
  onReadOnlyClick?: () => void;
}) {
  const display = value === undefined || value === null ? "" : String(value);
  const alignCls =
    align === "right"
      ? "text-right"
      : align === "center"
      ? "text-center"
      : "text-left";
  return (
    <>
      <input
        type={type}
        step={type === "number" ? "any" : undefined}
        value={display}
        readOnly={readOnly}
        onClick={readOnly ? onReadOnlyClick : undefined}
        onChange={(e) => {
          if (!readOnly) onChange(e.target.value);
        }}
        placeholder={placeholder}
        className={`print:hidden w-full bg-transparent border border-transparent ${
          readOnly
            ? "cursor-not-allowed"
            : "hover:border-blue-300 hover:bg-blue-50/40 focus:border-blue-500 focus:bg-blue-50/60"
        } focus:outline-none rounded-[2px] px-0.5 py-0 placeholder:text-slate-300 transition-colors ${alignCls} ${className}`}
      />
      <span className={`hidden print:inline-block w-full ${alignCls} ${className}`}>
        {display}
      </span>
    </>
  );
}

function InlineTextarea({
  value,
  onChange,
  placeholder,
  className = "",
  rows = 1,
  readOnly = false,
  onReadOnlyClick,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  rows?: number;
  readOnly?: boolean;
  onReadOnlyClick?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <>
      <textarea
        ref={ref}
        rows={rows}
        value={value}
        readOnly={readOnly}
        onClick={readOnly ? onReadOnlyClick : undefined}
        onChange={(e) => {
          if (!readOnly) onChange(e.target.value);
        }}
        placeholder={placeholder}
        className={`print:hidden w-full resize-none overflow-hidden bg-transparent border border-transparent ${
          readOnly
            ? "cursor-not-allowed"
            : "hover:border-blue-300 hover:bg-blue-50/40 focus:border-blue-500 focus:bg-blue-50/60"
        } focus:outline-none rounded-[2px] px-0.5 py-0 placeholder:text-slate-300 transition-colors leading-snug ${className}`}
      />
      <span
        className={`hidden print:block whitespace-pre-wrap break-words leading-snug ${className}`}
      >
        {value}
      </span>
    </>
  );
}

export default function TallyPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { isAdmin, notifyAccessDenied } = useAuth();
  const [docId, setDocId] = useState<string>(id);
  const [defaultCompany, setDefaultCompany] = useState<CompanySettings | null>(
    null
  );
  const [draft, setDraft] = useState<InvoiceDraft | null>(null);
  const [upiQr, setUpiQr] = useState("");
  const [orientation, setOrientation] = useState<PrintOrientation>("vertical");
  const [loading, setLoading] = useState(true);
  const [isCleared, setIsCleared] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Never auto-clear on page load/refresh: hydrate draft cleanly from API once
  useEffect(() => {
    let active = true;
    fetch(`/api/documents/${id}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (!active) return;
        const loadedDoc: PrintDocument | null = j.document || null;
        const loadedCompany: CompanySettings | null = j.company || null;
        if (loadedDoc && loadedCompany) {
          setDocId(loadedDoc.id);
          setDefaultCompany(loadedCompany);
          setDraft(buildInitialDraft(loadedDoc, loadedCompany));
          setUpiQr(j.upiQrDataUrl || "");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  // Recalculate totals dynamically from current editable rows
  const computedTotals = React.useMemo(() => {
    if (!draft) return null;
    const normalized: DocumentItem[] = draft.items.map((it, idx) => ({
      id: it.id,
      document_id: docId,
      sort_order: idx,
      description: it.description,
      hsn_sac: it.hsn_sac,
      quantity: it.quantity === "" ? 0 : Number(it.quantity) || 0,
      unit: it.unit,
      rate: it.rate === "" ? 0 : Number(it.rate) || 0,
      discount_percent: Number(it.discount_percent) || 0,
      gst_rate: it.gst_rate === "" ? 0 : Number(it.gst_rate) || 0,
      taxable_value: 0,
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: 0,
      line_total: 0,
    }));
    return calculateDocumentTotals(normalized, draft.isInterState);
  }, [draft, docId]);

  const paidNumeric =
    draft && draft.amountPaid !== "" ? Number(draft.amountPaid) || 0 : 0;
  const grandTotal = computedTotals ? computedTotals.grand_total : 0;
  const balanceDue = round2(Math.max(0, grandTotal - paidNumeric));
  const payableForQr =
    draft?.docType === "TAX_INVOICE" && balanceDue > 0 ? balanceDue : grandTotal;

  // Dynamically generate UPI QR whenever UPI ID, Company Name, or Payable Amount changes
  useEffect(() => {
    let active = true;
    const upi = draft?.upiId?.trim() || "";
    if (!upi) {
      setUpiQr("");
      return;
    }
    const payee = encodeURIComponent(draft?.companyName || "Merchant");
    const amtPart = payableForQr > 0 ? `&am=${payableForQr.toFixed(2)}` : "";
    const uri = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${payee}${amtPart}&cu=INR`;
    QRCode.toDataURL(uri, { width: 180, margin: 1 })
      .then((url) => {
        if (active) setUpiQr(url);
      })
      .catch(() => {
        if (active) setUpiQr("");
      });
    return () => {
      active = false;
    };
  }, [draft?.upiId, draft?.companyName, payableForQr]);

  const updateField = <K extends keyof InvoiceDraft>(
    key: K,
    value: InvoiceDraft[K]
  ) => {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const updateItem = (
    idx: number,
    patch: Partial<EditableItem>
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = prev.items.map((item, i) =>
        i === idx ? { ...item, ...patch } : item
      );
      return { ...prev, items: next };
    });
  };

  const addItemRow = () => {
    setDraft((prev) =>
      prev ? { ...prev, items: [...prev.items, createEmptyItem(prev.items.length)] } : prev
    );
  };

  const removeItemRow = (idx: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      if (prev.items.length <= 1) {
        return { ...prev, items: [createEmptyItem(0)] };
      }
      return { ...prev, items: prev.items.filter((_, i) => i !== idx) };
    });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateField("companyLogo", reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleConfirmClearAll = () => {
    setShowClearConfirm(false);
    setIsCleared(true);
    setUpiQr("");
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        // Company Header cleared (logo replaced by + Upload Logo box)
        companyLogo: "",
        companyName: "",
        companyAddressLine: "",
        companyMobile: "",
        companyEmail: "",
        companyGstin: "",
        companyState: "",
        companyStateCode: "",
        // Buyer cleared
        buyerName: "",
        buyerAddress: "",
        buyerGstin: "",
        buyerEmail: "",
        buyerMobile: "",
        buyerState: "",
        buyerStateCode: "",
        // Metadata cleared
        invoiceNo: "",
        dated: "",
        deliveryNote: "",
        paymentTerms: "",
        referenceNoDate: "",
        otherReferences: "",
        buyersOrderNo: "",
        dueDate: "",
        // Line Items & Totals cleared -> leave 1 empty editable row & zero totals
        items: [createEmptyItem(0)],
        amountPaid: 0,
        amountInWordsOverride: "",
        // Bank / UPI / Declaration / Signatory / Jurisdiction cleared
        upiId: "",
        declaration: "",
        terms: "",
        acHolderName: "",
        bankName: "",
        accountNumber: "",
        branchAndIfsc: "",
        signatoryCompany: "",
        signatoryTitle: "Authorised Signatory",
        jurisdictionCity: "",
      };
    });
  };

  const handleRestoreDefaultCompany = () => {
    if (!defaultCompany) return;
    setIsCleared(false);
    const addrLine = [
      defaultCompany.address,
      defaultCompany.city,
      defaultCompany.state,
      defaultCompany.pincode,
    ]
      .filter(Boolean)
      .join(", ");

    setDraft((prev) =>
      prev
        ? {
            ...prev,
            companyLogo: defaultCompany.logo_url || "/seturaksh-logo.png",
            companyName: defaultCompany.company_name || "",
            companyAddressLine: addrLine,
            companyMobile: defaultCompany.phone || "",
            companyEmail: defaultCompany.email || "",
            companyGstin: defaultCompany.gstin || "",
            companyState: defaultCompany.state || "",
            companyStateCode: defaultCompany.state_code || "",
            upiId: defaultCompany.upi_id || "",
            declaration:
              prev.declaration ||
              "We declare that this invoice shows the actual price of the goods/services and that all particulars are true and correct.",
            terms: prev.terms || defaultCompany.terms_and_conditions || "",
            acHolderName: defaultCompany.company_name || "",
            bankName: defaultCompany.bank_name || "",
            accountNumber: defaultCompany.account_number || "",
            branchAndIfsc: [
              defaultCompany.branch_name,
              defaultCompany.ifsc_code,
            ]
              .filter(Boolean)
              .join(" & "),
            signatoryCompany: defaultCompany.company_name || "",
            signatoryTitle:
              defaultCompany.signatory_name || "Authorised Signatory",
            jurisdictionCity: (defaultCompany.city || "VADODARA").toUpperCase(),
          }
        : prev
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500">
        Preparing Invoice Print Layout...
      </div>
    );
  }

  if (!draft || !computedTotals) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <div className="text-slate-600 font-medium">Document not found</div>
        <Link href="/documents" className="text-sm text-[#2563EB] hover:underline">
          ← Back to Documents
        </Link>
      </div>
    );
  }

  const pageSizeCss =
    orientation === "horizontal"
      ? "@page { size: A4 landscape; margin: 8mm; }"
      : "@page { size: A4 portrait; margin: 10mm; }";

  const minSpacerRows = orientation === "horizontal" ? 4 : 7;
  const spacerCount = Math.max(0, minSpacerRows - draft.items.length);

  // Amount in words: blank when cleared and total is 0, otherwise live words or user override
  const autoWords =
    grandTotal > 0
      ? amountInWordsINR(grandTotal)
      : isCleared
      ? ""
      : amountInWordsINR(0);
  const amountWordsValue =
    draft.amountInWordsOverride !== null ? draft.amountInWordsOverride : autoWords;

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-4 print:bg-white print:p-0">
      <style dangerouslySetInnerHTML={{ __html: pageSizeCss }} />

      {/* Confirmation Modal for Clear Entire Format */}
      {showClearConfirm && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Clear Entire Format?
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Are you sure you want to clear the entire invoice including
                  company logo and details?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClearAll}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg shadow-sm"
              >
                Yes, Clear Entire Format
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Action Bar (hidden on print) */}
      <div className="no-print max-w-[1120px] mx-auto mb-5 bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={`/documents/${docId}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Editor
          </Link>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              {draft.invoiceNo || "Blank Invoice"} • Print &amp; Inline Editor
            </div>
            <div className="text-[11px] text-slate-500">
              Click any field or logo on the sheet below to edit directly before printing
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Orientation Switch */}
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
            <button
              type="button"
              onClick={() => setOrientation("vertical")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                orientation === "vertical"
                  ? "bg-[#0F172A] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <RectangleVertical className="w-3.5 h-3.5" />
              Vertical (A4 Portrait)
            </button>
            <button
              type="button"
              onClick={() => setOrientation("horizontal")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                orientation === "horizontal"
                  ? "bg-[#0F172A] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <RectangleHorizontal className="w-3.5 h-3.5" />
              Horizontal (A4 Landscape)
            </button>
          </div>

          {/* Tax Mode Quick Switch */}
          <button
            type="button"
            onClick={() => updateField("isInterState", !draft.isInterState)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-200"
            title="Switch between CGST+SGST and IGST"
          >
            {draft.isInterState ? "IGST Mode" : "CGST + SGST"}
          </button>

          {/* Admin-only Company Profile Restore & Clear Format Controls */}
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={handleRestoreDefaultCompany}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore Default Company Details
              </button>

              <button
                type="button"
                onClick={() => setShowClearConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Entire Format (Company + Data)
              </button>
            </>
          )}

          {/* Print / Save PDF */}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 shadow-sm"
          >
            <Printer className="w-4 h-4" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Reference-Matched Tally Invoice Sheet (Click-to-Edit Everything) */}
      <div
        className={`print-container mx-auto bg-white shadow-lg print:shadow-none ${
          orientation === "horizontal" ? "max-w-[1120px]" : "max-w-[794px]"
        } p-5 sm:p-7 print:p-0 text-black text-[11px] leading-snug relative`}
      >
        {/* Hidden file input for Company Logo Upload */}
        <input
          ref={logoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/*"
          onChange={handleLogoUpload}
          className="hidden"
        />

        {/* Centered Bold Heading Above Outer Border */}
        <div className="mb-2">
          <InlineInput
            value={draft.docTitle}
            onChange={(v) => updateField("docTitle", v)}
            placeholder="TAX INVOICE"
            align="center"
            className="text-base font-extrabold uppercase tracking-wide"
          />
        </div>

        {/* Main Outer 1px Black Box with Subtle Diagonal Watermark */}
        <div className="border border-black relative overflow-hidden">
          {/* Diagonal Company Watermark (only renders when company name exists) */}
          {draft.companyName.trim() !== "" && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 overflow-hidden opacity-[0.045] flex flex-wrap items-center justify-center gap-16 -rotate-30 scale-125"
            >
              {Array.from({ length: 12 }).map((_, i) => (
                <span
                  key={i}
                  className="text-lg font-extrabold uppercase tracking-widest text-black whitespace-nowrap"
                >
                  {draft.companyName}
                </span>
              ))}
            </div>
          )}

          <div className="relative z-10">
            {/* Top 2-Column Split: Left (Seller + Buyer) | Right (2x4 Metadata Grid) */}
            <div className="grid grid-cols-12 border-b border-black">
              {/* Left 50% */}
              <div className="col-span-6 border-r border-black flex flex-col">
                {/* Supplier Block */}
                <div className="p-2.5 border-b border-black flex items-start gap-3">
                  {/* Clickable Company Logo Box / + Upload Logo Placeholder */}
                  <div className="shrink-0 flex flex-col items-center gap-1">
                    {draft.companyLogo ? (
                      <div className="relative group">
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAdmin) {
                              notifyAccessDenied();
                              return;
                            }
                            logoInputRef.current?.click();
                          }}
                          title={
                            isAdmin
                              ? "Click to replace company logo (PNG/JPG/SVG)"
                              : "Admin permission required to edit company logo"
                          }
                          className={`block border border-slate-200 print:border-none p-0.5 bg-white ${
                            isAdmin ? "hover:border-blue-400 cursor-pointer" : "cursor-not-allowed"
                          } transition-colors`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={draft.companyLogo}
                            alt={draft.companyName || "Company Logo"}
                            style={{
                              width: `${draft.logoSizePx}px`,
                              height: `${draft.logoSizePx}px`,
                            }}
                            className="object-contain"
                          />
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateField("companyLogo", "")}
                              title="Remove logo"
                              className="print:hidden opacity-0 group-hover:opacity-100 absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center shadow transition-opacity"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                            {/* Resize pills visible on hover/screen, hidden on print */}
                            <div className="print:hidden opacity-0 group-hover:opacity-100 flex items-center justify-center gap-0.5 mt-1 transition-opacity">
                              {([48, 64, 80, 96] as const).map((sz, i) => (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => updateField("logoSizePx", sz)}
                                  className={`px-1 py-0 text-[9px] rounded border ${
                                    draft.logoSizePx === sz
                                      ? "bg-slate-900 text-white border-slate-900"
                                      : "bg-white text-slate-600 border-slate-300 hover:bg-slate-100"
                                  }`}
                                >
                                  {["S", "M", "L", "XL"][i]}
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className="print:hidden w-16 h-16 border border-dashed border-slate-400 hover:border-blue-500 hover:bg-blue-50/40 rounded flex flex-col items-center justify-center text-[9px] font-semibold text-slate-500 hover:text-blue-600 text-center p-1 cursor-pointer transition-colors"
                      >
                        <Upload className="w-3.5 h-3.5 mb-0.5" />
                        + Upload Logo
                      </button>
                    )}
                  </div>

                  {/* Supplier Text Fields (Locked to Admin for Company Details) */}
                  <div className="min-w-0 flex-1 text-[10.5px] leading-relaxed space-y-0.5">
                    <InlineInput
                      value={draft.companyName}
                      onChange={(v) => updateField("companyName", v)}
                      readOnly={!isAdmin}
                      onReadOnlyClick={() => notifyAccessDenied()}
                      placeholder="Company Name"
                      className="text-xs font-extrabold uppercase tracking-tight text-black"
                    />
                    <InlineTextarea
                      value={draft.companyAddressLine}
                      onChange={(v) => updateField("companyAddressLine", v)}
                      readOnly={!isAdmin}
                      onReadOnlyClick={() => notifyAccessDenied()}
                      placeholder="Company Address, City, State, PIN"
                      className="text-black"
                      rows={1}
                    />
                    <div className="flex items-center gap-1">
                      <span className="font-medium shrink-0">Mobile:</span>
                      <InlineInput
                        value={draft.companyMobile}
                        onChange={(v) => updateField("companyMobile", v)}
                        readOnly={!isAdmin}
                        onReadOnlyClick={() => notifyAccessDenied()}
                        placeholder="Phone / Mobile"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="font-medium shrink-0">Email:</span>
                      <InlineInput
                        value={draft.companyEmail}
                        onChange={(v) => updateField("companyEmail", v)}
                        readOnly={!isAdmin}
                        onReadOnlyClick={() => notifyAccessDenied()}
                        placeholder="Email Address"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="font-bold shrink-0">GSTIN:</span>
                      <InlineInput
                        value={draft.companyGstin}
                        onChange={(v) => updateField("companyGstin", v)}
                        readOnly={!isAdmin}
                        onReadOnlyClick={() => notifyAccessDenied()}
                        placeholder="GSTIN"
                        className="font-mono font-semibold"
                      />
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="shrink-0">State Name :</span>
                      <div className="w-24">
                        <InlineInput
                          value={draft.companyState}
                          onChange={(v) => updateField("companyState", v)}
                          readOnly={!isAdmin}
                          onReadOnlyClick={() => notifyAccessDenied()}
                          placeholder="State"
                        />
                      </div>
                      <span className="shrink-0">, Code :</span>
                      <div className="w-10">
                        <InlineInput
                          value={draft.companyStateCode}
                          onChange={(v) => updateField("companyStateCode", v)}
                          readOnly={!isAdmin}
                          onReadOnlyClick={() => notifyAccessDenied()}
                          placeholder="Code"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Buyer (Bill to) Block */}
                <div className="p-2.5 flex-1 text-[10.5px] leading-relaxed space-y-0.5">
                  <div className="text-[10px] text-slate-700">
                    Buyer (Bill to)
                  </div>
                  <InlineInput
                    value={draft.buyerName}
                    onChange={(v) => updateField("buyerName", v)}
                    placeholder="Buyer / Client Name"
                    className="text-xs font-extrabold uppercase text-black"
                  />
                  <InlineTextarea
                    value={draft.buyerAddress}
                    onChange={(v) => updateField("buyerAddress", v)}
                    placeholder="Buyer Address & PIN"
                    className="text-black"
                    rows={1}
                  />
                  <div className="flex items-center gap-1">
                    <span className="font-semibold shrink-0">GSTIN:</span>
                    <InlineInput
                      value={draft.buyerGstin}
                      onChange={(v) => updateField("buyerGstin", v)}
                      placeholder="Buyer GSTIN"
                      className="font-mono"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-medium shrink-0">Email:</span>
                    <InlineInput
                      value={draft.buyerEmail}
                      onChange={(v) => updateField("buyerEmail", v)}
                      placeholder="Buyer Email"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="font-medium shrink-0">Mobile:</span>
                    <InlineInput
                      value={draft.buyerMobile}
                      onChange={(v) => updateField("buyerMobile", v)}
                      placeholder="Buyer Mobile"
                    />
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="shrink-0">State Name :</span>
                    <div className="w-24">
                      <InlineInput
                        value={draft.buyerState}
                        onChange={(v) => updateField("buyerState", v)}
                        placeholder="State"
                      />
                    </div>
                    <span className="shrink-0">, Code :</span>
                    <div className="w-10">
                      <InlineInput
                        value={draft.buyerStateCode}
                        onChange={(v) => updateField("buyerStateCode", v)}
                        placeholder="Code"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right 50%: 2x4 Metadata Grid */}
              <div className="col-span-6 grid grid-cols-2 grid-rows-4">
                <div className="p-2 border-b border-r border-black">
                  <div className="text-[10px] text-slate-700">
                    {draft.invoiceNoLabel}
                  </div>
                  <InlineInput
                    value={draft.invoiceNo}
                    onChange={(v) => updateField("invoiceNo", v)}
                    placeholder="INV-0001"
                    className="font-bold text-[11px] mt-0.5"
                  />
                </div>
                <div className="p-2 border-b border-black">
                  <div className="text-[10px] text-slate-700">Dated</div>
                  <InlineInput
                    value={draft.dated}
                    onChange={(v) => updateField("dated", v)}
                    placeholder="DD/MM/YYYY"
                    className="font-bold text-[11px] mt-0.5"
                  />
                </div>

                <div className="p-2 border-b border-r border-black">
                  <div className="text-[10px] text-slate-700">
                    Delivery Note
                  </div>
                  <InlineInput
                    value={draft.deliveryNote}
                    onChange={(v) => updateField("deliveryNote", v)}
                    placeholder="Delivery Note"
                    className="font-medium text-[10.5px] mt-0.5"
                  />
                </div>
                <div className="p-2 border-b border-black">
                  <div className="text-[10px] text-slate-700">
                    Mode/Terms of Payment
                  </div>
                  <InlineInput
                    value={draft.paymentTerms}
                    onChange={(v) => updateField("paymentTerms", v)}
                    placeholder="Mode / Terms"
                    className="font-bold text-[10.5px] uppercase mt-0.5"
                  />
                </div>

                <div className="p-2 border-b border-r border-black">
                  <div className="text-[10px] text-slate-700">
                    Reference No. &amp; Date.
                  </div>
                  <InlineInput
                    value={draft.referenceNoDate}
                    onChange={(v) => updateField("referenceNoDate", v)}
                    placeholder="Reference No. & Date"
                    className="font-medium text-[10.5px] mt-0.5"
                  />
                </div>
                <div className="p-2 border-b border-black">
                  <div className="text-[10px] text-slate-700">
                    Other References
                  </div>
                  <InlineInput
                    value={draft.otherReferences}
                    onChange={(v) => updateField("otherReferences", v)}
                    placeholder="Other References"
                    className="font-medium text-[10.5px] mt-0.5"
                  />
                </div>

                <div className="p-2 border-r border-black">
                  <div className="text-[10px] text-slate-700">
                    Buyers Order No.
                  </div>
                  <InlineInput
                    value={draft.buyersOrderNo}
                    onChange={(v) => updateField("buyersOrderNo", v)}
                    placeholder="PO / Order No."
                    className="font-medium text-[10.5px] mt-0.5"
                  />
                </div>
                <div className="p-2">
                  <div className="text-[10px] text-slate-700">
                    {draft.dueDateLabel}
                  </div>
                  <InlineInput
                    value={draft.dueDate}
                    onChange={(v) => updateField("dueDate", v)}
                    placeholder="DD/MM/YYYY"
                    className="font-medium text-[10.5px] mt-0.5"
                  />
                </div>
              </div>
            </div>

            {/* Line Items Table */}
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-black">
                  <th className="p-1.5 border-r border-black text-center w-10 font-bold">
                    SI No
                  </th>
                  <th className="p-1.5 border-r border-black text-center font-bold">
                    Description of Services / Goods
                  </th>
                  <th className="p-1.5 border-r border-black text-center w-20 font-bold">
                    HSN/SAC
                  </th>
                  <th className="p-1.5 border-r border-black text-center w-24 font-bold">
                    Qty
                  </th>
                  <th className="p-1.5 border-r border-black text-center w-24 font-bold">
                    Rate
                  </th>
                  <th className="p-1.5 border-r border-black text-center w-14 font-bold">
                    GST %
                  </th>
                  <th className="p-1.5 text-center w-28 font-bold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {draft.items.map((it, idx) => {
                  const computedRow = computedTotals.items[idx];
                  const rowTaxable = computedRow ? computedRow.taxable_value : 0;
                  return (
                    <tr key={it.id} className="align-top group">
                      <td className="px-1.5 py-1 border-r border-black text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <span>{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() => removeItemRow(idx)}
                            title="Remove row"
                            className="print:hidden opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-700 text-[10px] leading-none"
                          >
                            ×
                          </button>
                        </div>
                      </td>
                      <td className="px-1.5 py-1 border-r border-black font-medium">
                        <InlineTextarea
                          value={it.description}
                          onChange={(v) => updateItem(idx, { description: v })}
                          placeholder="Item / Service Description"
                          className="font-medium"
                          rows={1}
                        />
                      </td>
                      <td className="px-1.5 py-1 border-r border-black text-center font-mono">
                        <InlineInput
                          value={it.hsn_sac}
                          onChange={(v) => updateItem(idx, { hsn_sac: v })}
                          placeholder="HSN"
                          align="center"
                          className="font-mono"
                        />
                      </td>
                      <td className="px-1.5 py-1 border-r border-black text-center">
                        <div className="flex items-center justify-center gap-0.5">
                          <div className="w-11">
                            <InlineInput
                              type="number"
                              value={it.quantity}
                              onChange={(v) =>
                                updateItem(idx, {
                                  quantity: v === "" ? "" : Number(v),
                                })
                              }
                              placeholder="0"
                              align="right"
                            />
                          </div>
                          <div className="w-10">
                            <InlineInput
                              value={it.unit}
                              onChange={(v) => updateItem(idx, { unit: v })}
                              placeholder="Unit"
                              align="left"
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-1.5 py-1 border-r border-black text-right">
                        <InlineInput
                          type="number"
                          value={it.rate}
                          onChange={(v) =>
                            updateItem(idx, {
                              rate: v === "" ? "" : Number(v),
                            })
                          }
                          placeholder="0.00"
                          align="right"
                        />
                      </td>
                      <td className="px-1.5 py-1 border-r border-black text-center">
                        <div className="flex items-center justify-center">
                          <InlineInput
                            type="number"
                            value={it.gst_rate}
                            onChange={(v) =>
                              updateItem(idx, {
                                gst_rate: v === "" ? "" : Number(v),
                              })
                            }
                            placeholder="0"
                            align="center"
                          />
                          <span className="text-[10px]">
                            {it.gst_rate !== "" ? "%" : ""}
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-1 text-right font-bold">
                        {formatINR(rowTaxable)}
                      </td>
                    </tr>
                  );
                })}

                {/* Add Item Row Button (hidden on print) */}
                <tr className="print:hidden">
                  <td className="border-r border-black" />
                  <td className="px-2 py-1 border-r border-black" colSpan={5}>
                    <button
                      type="button"
                      onClick={addItemRow}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                    >
                      <Plus className="w-3 h-3" /> Add Item Row
                    </button>
                  </td>
                  <td />
                </tr>

                {/* Spacer Rows matching Reference Tally Height */}
                {Array.from({ length: spacerCount }).map((_, i) => (
                  <tr key={`sp_${i}`} className="h-6">
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td />
                  </tr>
                ))}

                {/* GST Tax Rows inside the table above Total */}
                {draft.isInterState ? (
                  <tr>
                    <td className="border-r border-black" />
                    <td className="px-2 py-1 border-r border-black text-right italic font-medium">
                      Output IGST
                    </td>
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="px-2 py-1 text-right font-semibold">
                      {formatINR(computedTotals.igst_total)}
                    </td>
                  </tr>
                ) : (
                  <>
                    <tr>
                      <td className="border-r border-black" />
                      <td className="px-2 py-0.5 border-r border-black text-right italic font-medium">
                        Output CGST
                      </td>
                      <td className="border-r border-black" />
                      <td className="border-r border-black" />
                      <td className="border-r border-black" />
                      <td className="border-r border-black" />
                      <td className="px-2 py-0.5 text-right font-semibold">
                        {formatINR(computedTotals.cgst_total)}
                      </td>
                    </tr>
                    <tr>
                      <td className="border-r border-black" />
                      <td className="px-2 py-0.5 border-r border-black text-right italic font-medium">
                        Output SGST
                      </td>
                      <td className="border-r border-black" />
                      <td className="border-r border-black" />
                      <td className="border-r border-black" />
                      <td className="border-r border-black" />
                      <td className="px-2 py-0.5 text-right font-semibold">
                        {formatINR(computedTotals.sgst_total)}
                      </td>
                    </tr>
                  </>
                )}

                {Math.abs(computedTotals.round_off) >= 0.01 && (
                  <tr>
                    <td className="border-r border-black" />
                    <td className="px-2 py-0.5 border-r border-black text-right italic">
                      Round Off
                    </td>
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="border-r border-black" />
                    <td className="px-2 py-0.5 text-right">
                      {computedTotals.round_off > 0 ? "+" : ""}
                      {formatINR(computedTotals.round_off)}
                    </td>
                  </tr>
                )}
              </tbody>

              {/* Footer Totals Block matching reference */}
              <tfoot className="border-t border-black">
                <tr>
                  <td className="border-r border-black" />
                  <td className="border-r border-black" />
                  <td className="border-r border-black" />
                  <td className="border-r border-black" />
                  <td className="px-2 py-1.5 border-r border-black text-right font-bold align-top">
                    <div>Total</div>
                    <div className="text-emerald-600 font-semibold mt-0.5">
                      Paid Amount
                    </div>
                    <div className="text-red-600 font-bold mt-0.5">
                      Balance Due
                    </div>
                  </td>
                  <td className="px-2 py-1.5 border-r border-black text-center font-bold align-top">
                    {draft.items.filter(
                      (i) => i.description.trim() !== "" || Number(i.rate) > 0
                    ).length}{" "}
                    Items
                  </td>
                  <td className="px-2 py-1.5 text-right align-top">
                    <div className="font-extrabold text-xs">
                      {formatINR(grandTotal)}
                    </div>
                    <div className="text-emerald-600 font-semibold mt-0.5 flex items-center justify-end gap-0.5">
                      <span>- ₹</span>
                      <div className="w-20">
                        <InlineInput
                          type="number"
                          value={draft.amountPaid}
                          onChange={(v) =>
                            updateField(
                              "amountPaid",
                              v === "" ? "" : Number(v)
                            )
                          }
                          placeholder="0.00"
                          align="right"
                          className="text-emerald-600 font-semibold"
                        />
                      </div>
                    </div>
                    <div className="text-red-600 font-extrabold text-xs mt-0.5">
                      {formatINR(balanceDue)}
                    </div>
                    {draft.dueDate && (
                      <div className="text-[9.5px] text-slate-600 mt-0.5">
                        Due: {draft.dueDate}
                      </div>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>

            {/* Amount Chargeable (in words) */}
            <div className="border-t border-b border-black px-2.5 py-1.5 text-[11px] flex items-center gap-1.5">
              <span className="font-bold shrink-0">
                Amount Chargeable (in words):
              </span>
              <div className="flex-1">
                <InlineInput
                  value={amountWordsValue}
                  onChange={(v) => updateField("amountInWordsOverride", v)}
                  placeholder=""
                />
              </div>
            </div>

            {/* Bottom 2-Column Split: Left (UPI QR + Declaration) | Right (Bank Details + Signatory) */}
            <div className="grid grid-cols-12">
              {/* Left 50%: UPI QR + Declaration */}
              <div className="col-span-6 border-r border-black p-2.5 flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3">
                  {upiQr ? (
                    <div className="border border-black p-1 bg-white text-center shrink-0">
                      <div className="text-[7px] font-bold tracking-tight mb-0.5">
                        {(draft.companyName.split(" ")[0] || "UPI")} Pay
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={upiQr}
                        alt="UPI QR"
                        className="w-20 h-20 object-contain"
                      />
                      <div className="text-[7px] text-slate-600 mt-0.5">
                        Scan to pay
                      </div>
                    </div>
                  ) : (
                    <div className="print:hidden w-20 h-20 border border-dashed border-slate-400 flex items-center justify-center text-[9px] text-slate-500 text-center p-1 shrink-0">
                      Enter UPI ID to generate QR
                    </div>
                  )}
                  <div className="text-[10.5px] pt-1 flex-1 space-y-0.5">
                    <div className="font-bold">Scan to Pay via UPI</div>
                    <div className="flex items-center gap-1">
                      <span className="shrink-0">UPI ID:</span>
                      <InlineInput
                        value={draft.upiId}
                        onChange={(v) => updateField("upiId", v)}
                        placeholder="upi@bank"
                        className="font-mono"
                      />
                    </div>
                    <div className="text-[10px] font-semibold mt-1">
                      Payable: {formatINR(payableForQr)}
                    </div>
                  </div>
                </div>

                <div className="text-[10px] leading-relaxed space-y-1">
                  <div className="font-bold underline">Declaration</div>
                  <InlineTextarea
                    value={draft.declaration}
                    onChange={(v) => updateField("declaration", v)}
                    placeholder="Declaration text..."
                    className="text-black"
                    rows={2}
                  />
                  <InlineTextarea
                    value={draft.terms}
                    onChange={(v) => updateField("terms", v)}
                    placeholder="Terms & Conditions..."
                    className="text-red-600 font-medium"
                    rows={1}
                  />
                </div>
              </div>

              {/* Right 50%: Company's Bank Details (Admin only) + Authorised Signatory */}
              <div className="col-span-6 flex flex-col justify-between">
                {isAdmin ? (
                  <div className="p-2.5 text-[10.5px] leading-relaxed">
                    <div className="font-bold underline mb-1.5">
                      Company&apos;s Bank Details
                    </div>
                    <div className="grid grid-cols-12 gap-y-0.5 items-center">
                      <div className="col-span-5 text-slate-700">
                        A/c Holder&apos;s Name
                      </div>
                      <div className="col-span-7 font-bold flex items-center gap-1">
                        <span>:</span>
                        <InlineInput
                          value={draft.acHolderName}
                          onChange={(v) => updateField("acHolderName", v)}
                          placeholder="Account Holder"
                          className="font-bold"
                        />
                      </div>

                      <div className="col-span-5 text-slate-700">Bank Name</div>
                      <div className="col-span-7 font-bold flex items-center gap-1">
                        <span>:</span>
                        <InlineInput
                          value={draft.bankName}
                          onChange={(v) => updateField("bankName", v)}
                          placeholder="Bank Name"
                          className="font-bold"
                        />
                      </div>

                      <div className="col-span-5 text-slate-700">A/c No.</div>
                      <div className="col-span-7 font-bold font-mono flex items-center gap-1">
                        <span>:</span>
                        <InlineInput
                          value={draft.accountNumber}
                          onChange={(v) => updateField("accountNumber", v)}
                          placeholder="Account Number"
                          className="font-bold font-mono"
                        />
                      </div>

                      <div className="col-span-5 text-slate-700">
                        Branch &amp; IFS Code
                      </div>
                      <div className="col-span-7 font-bold flex items-center gap-1">
                        <span>:</span>
                        <InlineInput
                          value={draft.branchAndIfsc}
                          onChange={(v) => updateField("branchAndIfsc", v)}
                          placeholder="Branch & IFSC"
                          className="font-bold"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="print:hidden p-2.5 text-[10px] text-slate-400 italic">
                    Bank Details hidden (Admin access required)
                  </div>
                )}

                <div className="border-t border-black p-2.5 text-right flex flex-col justify-between min-h-[105px]">
                  <div className="text-[10.5px] font-bold flex items-center justify-end gap-1">
                    <span>for</span>
                    <div className="w-60">
                      <InlineInput
                        value={draft.signatoryCompany}
                        onChange={(v) => updateField("signatoryCompany", v)}
                        placeholder="Company Name"
                        align="right"
                        className="font-bold"
                      />
                    </div>
                  </div>
                  <div className="mt-8 flex justify-end">
                    <div className="w-48">
                      <InlineInput
                        value={draft.signatoryTitle}
                        onChange={(v) => updateField("signatoryTitle", v)}
                        placeholder="Authorised Signatory"
                        align="right"
                        className="text-[10.5px] font-semibold"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Jurisdiction & Computer Generated Footer */}
            <div className="border-t border-black px-2.5 py-1.5 flex items-center justify-between text-[10px]">
              <div className="font-medium uppercase flex items-center gap-1">
                <span>SUBJECT TO</span>
                <div className="w-28">
                  <InlineInput
                    value={draft.jurisdictionCity}
                    onChange={(v) => updateField("jurisdictionCity", v)}
                    placeholder="CITY"
                    align="center"
                    className="font-medium uppercase"
                  />
                </div>
                <span>JURISDICTION</span>
              </div>
              <div className="w-56">
                <InlineInput
                  value={draft.footerNote}
                  onChange={(v) => updateField("footerNote", v)}
                  placeholder="This is a Computer Generated Invoice"
                  align="right"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
