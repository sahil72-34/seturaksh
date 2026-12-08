export type DocumentType =
  | "QUOTATION"
  | "TAX_INVOICE"
  | "DELIVERY_CHALLAN"
  | "CREDIT_NOTE";

export type PaymentStatus = "PAID" | "PENDING" | "PARTIAL" | "OVERDUE" | "NA";

export type PaymentMode = "NEFT/RTGS" | "UPI" | "Cash" | "Cheque" | "Bank Transfer";

export type DatePreset =
  | "ALL"
  | "CURRENT_MONTH"
  | "LAST_6_MONTHS"
  | "FINANCIAL_YEAR"
  | "CUSTOM";

export interface CompanySettings {
  id: number;
  company_name: string;
  legal_name: string;
  gstin: string;
  pan: string;
  address: string;
  city: string;
  state: string;
  state_code: string;
  pincode: string;
  phone: string;
  email: string;
  website: string;
  logo_url: string;
  bank_name: string;
  account_number: string;
  ifsc_code: string;
  branch_name: string;
  upi_id: string;
  terms_and_conditions: string;
  signatory_name: string;
  invoice_prefix: string;
  quotation_prefix: string;
  challan_prefix: string;
  credit_note_prefix?: string;
  updated_at: string;
}

export interface MasterItem {
  id: string;
  name: string;
  sku: string;
  hsn_sac: string;
  unit: string;
  rate: number;
  gst_rate: number;
  description: string;
  created_at: string;
  updated_at: string;
}

export type ExpenseCategory =
  | "Rent"
  | "Transport"
  | "Purchase"
  | "Office"
  | "Utilities"
  | "Salaries"
  | "Marketing"
  | "Other";

export interface ExpenseRecord {
  id: string;
  expense_date: string;
  category: ExpenseCategory;
  vendor_name: string;
  description: string;
  amount: number;
  gst_amount: number;
  payment_mode: PaymentMode;
  reference_no: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Client {
  id: string;
  gstin: string;
  legal_name: string;
  trade_name: string;
  billing_address: string;
  shipping_address: string;
  city: string;
  state: string;
  state_code: string;
  pincode: string;
  contact_person: string;
  phone: string;
  email: string;
  gst_verified: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentItem {
  id?: string;
  document_id?: string;
  sort_order: number;
  description: string;
  hsn_sac: string;
  quantity: number;
  unit: string;
  rate: number;
  discount_percent: number;
  gst_rate: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  line_total: number;
}

export interface BillingDocument {
  id: string;
  doc_type: DocumentType;
  doc_number: string;
  doc_date: string;
  due_date: string;
  client_id: string;
  client_name: string;
  client_gstin: string;
  client_address: string;
  client_shipping_address: string;
  client_state: string;
  client_state_code: string;
  client_pincode: string;
  place_of_supply: string;
  is_inter_state: number;
  po_number: string;
  eway_bill_no: string;
  vehicle_no: string;
  subtotal: number;
  total_discount: number;
  taxable_total: number;
  cgst_total: number;
  sgst_total: number;
  igst_total: number;
  round_off: number;
  grand_total: number;
  amount_paid: number;
  balance_due: number;
  payment_status: PaymentStatus;
  notes: string;
  terms: string;
  converted_from_id: string | null;
  converted_from_number?: string | null;
  converted_to_id: string | null;
  created_at: string;
  updated_at: string;
  items?: DocumentItem[];
  payments?: PaymentRecord[];
}

export interface PaymentRecord {
  id: string;
  document_id: string;
  doc_number?: string;
  client_id: string;
  client_name?: string;
  payment_date: string;
  amount: number;
  payment_mode: PaymentMode;
  reference_no: string;
  notes: string;
  bank_txn_id: string | null;
  created_at: string;
}

export interface BankTransaction {
  id: string;
  import_batch_id: string;
  txn_date: string;
  description: string;
  reference_no: string;
  credit_amount: number;
  debit_amount: number;
  balance: number | null;
  match_status: "UNMATCHED" | "MATCHED" | "IGNORED";
  matched_document_id: string | null;
  matched_doc_number?: string | null;
  matched_client_name?: string | null;
  suggested_document_id?: string | null;
  suggested_doc_number?: string | null;
  suggested_client_name?: string | null;
  suggested_confidence?: "HIGH" | "MEDIUM" | "LOW" | null;
  suggested_reason?: string | null;
  created_at: string;
}

export interface DashboardMonthlyPoint {
  monthKey: string;
  label: string;
  billed: number;
  received: number;
}

export interface DashboardTopClient {
  id: string;
  legal_name: string;
  state: string;
  total_billed: number;
  total_paid: number;
  pending_balance: number;
}

export interface DashboardSummary {
  totalSales: number;
  amountReceived: number;
  pendingBalance: number;
  overdueAmount: number;
  overdueCount: number;
  totalExpenses?: number;
  monthExpenses?: number;
  netProfit?: number;
  creditNotesTotal?: number;
  totalInvoicesCount: number;
  totalQuotationsCount: number;
  totalChallansCount: number;
  totalCreditNotesCount?: number;
  totalClientsCount: number;
  unmatchedBankCount?: number;
  company?: {
    company_name: string;
    gstin: string;
    state: string;
    state_code: string;
    upi_id?: string;
  } | null;
  gstSummary?: {
    taxableTotal: number;
    cgstTotal: number;
    sgstTotal: number;
    igstTotal: number;
  };
  monthlyGstSummary?: {
    monthLabel: string;
    taxableTotal: number;
    cgstTotal: number;
    sgstTotal: number;
    igstTotal: number;
  };
  statusBreakdown?: {
    status: PaymentStatus;
    count: number;
    amount: number;
  }[];
  monthlySeries?: DashboardMonthlyPoint[];
  topClients?: DashboardTopClient[];
  recentInvoices?: (BillingDocument & { client_phone?: string })[];
  recentBills: (BillingDocument & { client_phone?: string })[];
}

export interface FullBackupPayload {
  version: string;
  app: string;
  exported_at: string;
  counts: {
    clients: number;
    documents: number;
    document_items: number;
    payments: number;
    bank_transactions: number;
    items_master?: number;
    expenses?: number;
  };
  data: {
    company_settings: CompanySettings[];
    clients: Client[];
    documents: BillingDocument[];
    document_items: DocumentItem[];
    payments: PaymentRecord[];
    bank_transactions: BankTransaction[];
    items_master?: MasterItem[];
    expenses?: ExpenseRecord[];
  };
}
