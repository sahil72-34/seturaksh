import type { DatePreset, DocumentItem, DocumentType, PaymentStatus } from "./types";

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number | null | undefined): string {
  const val = Number(amount ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatDateIN(isoDate: string | null | undefined): string {
  if (!isoDate) return "-";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseIso: string, days: number): string {
  const d = new Date(baseIso || todayISO());
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function calculateLineItem(
  item: Pick<
    DocumentItem,
    "description" | "hsn_sac" | "quantity" | "unit" | "rate" | "discount_percent" | "gst_rate" | "sort_order"
  >,
  isInterState: boolean
): DocumentItem {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const rate = Math.max(0, Number(item.rate) || 0);
  const discPct = Math.min(100, Math.max(0, Number(item.discount_percent) || 0));
  const gstRate = Math.max(0, Number(item.gst_rate) || 0);

  const gross = qty * rate;
  const discountAmt = (gross * discPct) / 100;
  const taxable = round2(gross - discountAmt);
  const totalTax = round2((taxable * gstRate) / 100);

  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (isInterState) {
    igst = totalTax;
  } else {
    cgst = round2(totalTax / 2);
    sgst = round2(totalTax - cgst);
  }

  const lineTotal = round2(taxable + cgst + sgst + igst);

  return {
    ...item,
    quantity: qty,
    rate,
    discount_percent: discPct,
    gst_rate: gstRate,
    taxable_value: taxable,
    cgst_amount: cgst,
    sgst_amount: sgst,
    igst_amount: igst,
    line_total: lineTotal,
  };
}

export function calculateDocumentTotals(
  items: DocumentItem[],
  isInterState: boolean
) {
  const computed = items.map((item, idx) =>
    calculateLineItem({ ...item, sort_order: idx }, isInterState)
  );

  let subtotal = 0;
  let totalDiscount = 0;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  for (const row of computed) {
    const gross = round2(row.quantity * row.rate);
    const disc = round2(gross - row.taxable_value);
    subtotal = round2(subtotal + gross);
    totalDiscount = round2(totalDiscount + disc);
    taxableTotal = round2(taxableTotal + row.taxable_value);
    cgstTotal = round2(cgstTotal + row.cgst_amount);
    sgstTotal = round2(sgstTotal + row.sgst_amount);
    igstTotal = round2(igstTotal + row.igst_amount);
  }

  const exactTotal = round2(taxableTotal + cgstTotal + sgstTotal + igstTotal);
  const roundedTotal = Math.round(exactTotal);
  const roundOff = round2(roundedTotal - exactTotal);

  return {
    items: computed,
    subtotal,
    total_discount: totalDiscount,
    taxable_total: taxableTotal,
    cgst_total: cgstTotal,
    sgst_total: sgstTotal,
    igst_total: igstTotal,
    round_off: roundOff,
    grand_total: roundedTotal,
  };
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return `${TENS[ten]}${one ? " " + ONES[one] : ""}`.trim();
}

function integerToIndianWords(num: number): string {
  if (num === 0) return "Zero";
  let n = Math.floor(Math.abs(num));
  const parts: string[] = [];

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = Math.floor(n / 100);
  const remainder = n % 100;

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (remainder > 0) parts.push(twoDigitsToWords(remainder));

  return parts.join(" ").trim();
}

export function amountInWordsINR(amount: number): string {
  const val = round2(Math.max(0, Number(amount) || 0));
  const rupees = Math.floor(val);
  const paise = Math.round((val - rupees) * 100);

  const rupeeWords = `Indian Rupees ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeeWords} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `${rupeeWords} Only`;
}

export function getDateRangeForPreset(
  preset: DatePreset,
  customStart?: string,
  customEnd?: string,
  fyStartYear?: number
): { startDate?: string; endDate?: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth(); // 0-indexed

  if (preset === "CURRENT_MONTH") {
    const start = `${y}-${String(m + 1).padStart(2, "0")}-01`;
    const lastDay = new Date(y, m + 1, 0).getDate();
    const end = `${y}-${String(m + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    return { startDate: start, endDate: end };
  }

  if (preset === "LAST_6_MONTHS") {
    const startDt = new Date(y, m - 5, 1);
    const start = `${startDt.getFullYear()}-${String(startDt.getMonth() + 1).padStart(2, "0")}-01`;
    const end = todayISO();
    return { startDate: start, endDate: end };
  }

  if (preset === "FINANCIAL_YEAR") {
    // Indian FY: April 1 to March 31
    const baseYear = fyStartYear ?? (m >= 3 ? y : y - 1);
    return {
      startDate: `${baseYear}-04-01`,
      endDate: `${baseYear + 1}-03-31`,
    };
  }

  if (preset === "CUSTOM") {
    return {
      startDate: customStart || undefined,
      endDate: customEnd || undefined,
    };
  }

  return {};
}

export function computeInvoiceStatus(
  docType: DocumentType,
  grandTotal: number,
  amountPaid: number,
  dueDate: string
): PaymentStatus {
  if (docType !== "TAX_INVOICE") return "NA";
  const balance = round2(grandTotal - amountPaid);
  if (balance <= 0.01 && grandTotal > 0) return "PAID";
  if (amountPaid > 0 && balance > 0.01) {
    if (dueDate && dueDate < todayISO()) return "OVERDUE";
    return "PARTIAL";
  }
  if (dueDate && dueDate < todayISO() && balance > 0) {
    return "OVERDUE";
  }
  return "PENDING";
}

export function docTypeLabel(docType: DocumentType): string {
  switch (docType) {
    case "TAX_INVOICE":
      return "Tax Invoice";
    case "QUOTATION":
      return "Quotation";
    case "DELIVERY_CHALLAN":
      return "Delivery Challan";
    case "CREDIT_NOTE":
      return "Credit Note";
  }
}
