import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { ensureAutoBackupScheduler } from "./auto-backup";
import { ensureRbacTables } from "./rbac-db";
import { todayISO, addDaysISO } from "./gst-utils";

function resolveWritableDataDir(): string {
  const localDir = path.join(process.cwd(), "data");
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    const probe = path.join(localDir, ".write_test");
    fs.writeFileSync(probe, "1");
    fs.unlinkSync(probe);
    return localDir;
  } catch {
    const tmpDir = path.join(os.tmpdir(), "seturaksh-crm-data");
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    const bundledDb = path.join(localDir, "gst_billing.db");
    const tmpDb = path.join(tmpDir, "gst_billing.db");
    if (fs.existsSync(bundledDb) && !fs.existsSync(tmpDb)) {
      try {
        fs.copyFileSync(bundledDb, tmpDb);
      } catch {
        // Ignore if bundled DB cannot be copied
      }
    }
    return tmpDir;
  }
}

const DATA_DIR = resolveWritableDataDir();
export const DB_PATH = path.join(DATA_DIR, "gst_billing.db");

declare global {
  // eslint-disable-next-line no-var
  var __gstDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (globalThis.__gstDb) {
    return globalThis.__gstDb;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  initializeSchema(db);
  runMigrations(db);
  ensureRbacTables(db);
  seedInitialDataIfEmpty(db);
  seedItemsAndExpensesIfEmpty(db);

  globalThis.__gstDb = db;
  ensureAutoBackupScheduler(() => db);
  return db;
}

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      company_name TEXT NOT NULL,
      legal_name TEXT NOT NULL,
      gstin TEXT NOT NULL,
      pan TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL,
      state_code TEXT NOT NULL,
      pincode TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      bank_name TEXT NOT NULL DEFAULT '',
      account_number TEXT NOT NULL DEFAULT '',
      ifsc_code TEXT NOT NULL DEFAULT '',
      branch_name TEXT NOT NULL DEFAULT '',
      upi_id TEXT NOT NULL DEFAULT '',
      terms_and_conditions TEXT NOT NULL DEFAULT '',
      signatory_name TEXT NOT NULL DEFAULT '',
      invoice_prefix TEXT NOT NULL DEFAULT 'INV',
      quotation_prefix TEXT NOT NULL DEFAULT 'QT',
      challan_prefix TEXT NOT NULL DEFAULT 'DC',
      credit_note_prefix TEXT NOT NULL DEFAULT 'CN',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      gstin TEXT NOT NULL DEFAULT '',
      legal_name TEXT NOT NULL,
      trade_name TEXT NOT NULL DEFAULT '',
      billing_address TEXT NOT NULL DEFAULT '',
      shipping_address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'Maharashtra',
      state_code TEXT NOT NULL DEFAULT '27',
      pincode TEXT NOT NULL DEFAULT '',
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      gst_verified INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      doc_type TEXT NOT NULL CHECK (doc_type IN ('QUOTATION', 'TAX_INVOICE', 'DELIVERY_CHALLAN', 'CREDIT_NOTE')),
      doc_number TEXT NOT NULL UNIQUE,
      doc_date TEXT NOT NULL,
      due_date TEXT NOT NULL DEFAULT '',
      client_id TEXT NOT NULL,
      client_name TEXT NOT NULL,
      client_gstin TEXT NOT NULL DEFAULT '',
      client_address TEXT NOT NULL DEFAULT '',
      client_shipping_address TEXT NOT NULL DEFAULT '',
      client_state TEXT NOT NULL DEFAULT '',
      client_state_code TEXT NOT NULL DEFAULT '',
      client_pincode TEXT NOT NULL DEFAULT '',
      place_of_supply TEXT NOT NULL DEFAULT '',
      is_inter_state INTEGER NOT NULL DEFAULT 0,
      po_number TEXT NOT NULL DEFAULT '',
      eway_bill_no TEXT NOT NULL DEFAULT '',
      vehicle_no TEXT NOT NULL DEFAULT '',
      subtotal REAL NOT NULL DEFAULT 0,
      total_discount REAL NOT NULL DEFAULT 0,
      taxable_total REAL NOT NULL DEFAULT 0,
      cgst_total REAL NOT NULL DEFAULT 0,
      sgst_total REAL NOT NULL DEFAULT 0,
      igst_total REAL NOT NULL DEFAULT 0,
      round_off REAL NOT NULL DEFAULT 0,
      grand_total REAL NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      balance_due REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PAID', 'PENDING', 'PARTIAL', 'OVERDUE', 'NA')),
      notes TEXT NOT NULL DEFAULT '',
      terms TEXT NOT NULL DEFAULT '',
      converted_from_id TEXT,
      converted_to_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS document_items (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL,
      hsn_sac TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'Nos',
      rate REAL NOT NULL DEFAULT 0,
      discount_percent REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 18,
      taxable_value REAL NOT NULL DEFAULT 0,
      cgst_amount REAL NOT NULL DEFAULT 0,
      sgst_amount REAL NOT NULL DEFAULT 0,
      igst_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      client_id TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL,
      reference_no TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      bank_txn_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bank_transactions (
      id TEXT PRIMARY KEY,
      import_batch_id TEXT NOT NULL,
      txn_date TEXT NOT NULL,
      description TEXT NOT NULL,
      reference_no TEXT NOT NULL DEFAULT '',
      credit_amount REAL NOT NULL DEFAULT 0,
      debit_amount REAL NOT NULL DEFAULT 0,
      balance REAL,
      match_status TEXT NOT NULL DEFAULT 'UNMATCHED' CHECK (match_status IN ('UNMATCHED', 'MATCHED', 'IGNORED')),
      matched_document_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (matched_document_id) REFERENCES documents(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS items_master (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      hsn_sac TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'Nos',
      rate REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 18,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      expense_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Other',
      vendor_name TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      gst_amount REAL NOT NULL DEFAULT 0,
      payment_mode TEXT NOT NULL DEFAULT 'Bank Transfer',
      reference_no TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(doc_type);
    CREATE INDEX IF NOT EXISTS idx_documents_date ON documents(doc_date);
    CREATE INDEX IF NOT EXISTS idx_documents_client ON documents(client_id);
    CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(payment_status);
    CREATE INDEX IF NOT EXISTS idx_doc_items_doc ON document_items(document_id);
    CREATE INDEX IF NOT EXISTS idx_payments_doc ON payments(document_id);
    CREATE INDEX IF NOT EXISTS idx_payments_client ON payments(client_id);
    CREATE INDEX IF NOT EXISTS idx_bank_txns_status ON bank_transactions(match_status);
    CREATE INDEX IF NOT EXISTS idx_items_master_name ON items_master(name);
    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
    CREATE INDEX IF NOT EXISTS idx_expenses_cat ON expenses(category);
  `);
}

function runMigrations(db: DatabaseSync): void {
  // 1. Add credit_note_prefix to company_settings if missing
  const cols = db
    .prepare("PRAGMA table_info(company_settings)")
    .all() as { name: string }[];
  if (!cols.some((c) => c.name === "credit_note_prefix")) {
    db.exec(
      "ALTER TABLE company_settings ADD COLUMN credit_note_prefix TEXT NOT NULL DEFAULT 'CN';"
    );
  }

  // 2. Upgrade documents CHECK constraint to allow CREDIT_NOTE safely
  const docTableInfo = db
    .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='documents'")
    .get() as { sql?: string } | undefined;

  if (docTableInfo?.sql && !docTableInfo.sql.includes("CREDIT_NOTE")) {
    db.exec("PRAGMA foreign_keys = OFF;");
    db.exec("BEGIN IMMEDIATE;");
    try {
      db.exec(`
        CREATE TABLE documents_new (
          id TEXT PRIMARY KEY,
          doc_type TEXT NOT NULL CHECK (doc_type IN ('QUOTATION', 'TAX_INVOICE', 'DELIVERY_CHALLAN', 'CREDIT_NOTE')),
          doc_number TEXT NOT NULL UNIQUE,
          doc_date TEXT NOT NULL,
          due_date TEXT NOT NULL DEFAULT '',
          client_id TEXT NOT NULL,
          client_name TEXT NOT NULL,
          client_gstin TEXT NOT NULL DEFAULT '',
          client_address TEXT NOT NULL DEFAULT '',
          client_shipping_address TEXT NOT NULL DEFAULT '',
          client_state TEXT NOT NULL DEFAULT '',
          client_state_code TEXT NOT NULL DEFAULT '',
          client_pincode TEXT NOT NULL DEFAULT '',
          place_of_supply TEXT NOT NULL DEFAULT '',
          is_inter_state INTEGER NOT NULL DEFAULT 0,
          po_number TEXT NOT NULL DEFAULT '',
          eway_bill_no TEXT NOT NULL DEFAULT '',
          vehicle_no TEXT NOT NULL DEFAULT '',
          subtotal REAL NOT NULL DEFAULT 0,
          total_discount REAL NOT NULL DEFAULT 0,
          taxable_total REAL NOT NULL DEFAULT 0,
          cgst_total REAL NOT NULL DEFAULT 0,
          sgst_total REAL NOT NULL DEFAULT 0,
          igst_total REAL NOT NULL DEFAULT 0,
          round_off REAL NOT NULL DEFAULT 0,
          grand_total REAL NOT NULL DEFAULT 0,
          amount_paid REAL NOT NULL DEFAULT 0,
          balance_due REAL NOT NULL DEFAULT 0,
          payment_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PAID', 'PENDING', 'PARTIAL', 'OVERDUE', 'NA')),
          notes TEXT NOT NULL DEFAULT '',
          terms TEXT NOT NULL DEFAULT '',
          converted_from_id TEXT,
          converted_to_id TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT
        );
        INSERT INTO documents_new SELECT * FROM documents;
        DROP TABLE documents;
        ALTER TABLE documents_new RENAME TO documents;
        CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(doc_type);
        CREATE INDEX IF NOT EXISTS idx_documents_date ON documents(doc_date);
        CREATE INDEX IF NOT EXISTS idx_documents_client ON documents(client_id);
        CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(payment_status);
      `);
      db.exec("COMMIT;");
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    } finally {
      db.exec("PRAGMA foreign_keys = ON;");
    }
  }

  // 3. Upgrade placeholder VerveTech company profile to SETURAKSH SUSTAINABLE EngiSafe Private Limited
  const currCompany = db
    .prepare("SELECT company_name FROM company_settings WHERE id = 1")
    .get() as { company_name?: string } | undefined;

  if (currCompany?.company_name === "VerveTech Solutions Pvt. Ltd.") {
    db.prepare(
      `UPDATE company_settings SET
        company_name = ?,
        legal_name = ?,
        gstin = ?,
        pan = ?,
        address = ?,
        city = ?,
        state = ?,
        state_code = ?,
        pincode = ?,
        phone = ?,
        email = ?,
        website = ?,
        logo_url = ?,
        branch_name = ?,
        upi_id = ?,
        terms_and_conditions = ?,
        updated_at = ?
      WHERE id = 1`
    ).run(
      "SETURAKSH SUSTAINABLE EngiSafe Private Limited",
      "SETURAKSH SUSTAINABLE EngiSafe Private Limited",
      "24ABVCS6319P1ZE",
      "ABVCS6319P",
      "Akshar Paradise, Atladara",
      "Vadodara",
      "Gujarat",
      "24",
      "390012",
      "+91 87808 84947",
      "info@seturaksh.in",
      "https://www.seturaksh.in",
      "/seturaksh-logo.png",
      "Atladara, Vadodara",
      "seturaksh@hdfcbank",
      "1. Goods/Services once delivered will be governed by contract terms.\n2. Interest @ 18% p.a. will be charged on overdue invoices.\n3. Subject to Vadodara, Gujarat Jurisdiction only.",
      new Date().toISOString()
    );
  }
}

function seedInitialDataIfEmpty(db: DatabaseSync): void {
  const settingsRow = db
    .prepare("SELECT COUNT(*) as cnt FROM company_settings")
    .get() as { cnt: number };

  if (settingsRow.cnt > 0) return;

  const now = new Date().toISOString();
  const today = todayISO();

  // Seed Default Company Profile (Gujarat - State Code 24)
  db.prepare(
    `INSERT INTO company_settings (
      id, company_name, legal_name, gstin, pan, address, city, state, state_code,
      pincode, phone, email, website, logo_url, bank_name, account_number,
      ifsc_code, branch_name, upi_id, terms_and_conditions, signatory_name,
      invoice_prefix, quotation_prefix, challan_prefix, credit_note_prefix, updated_at
    ) VALUES (
      1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    )`
  ).run(
    "SETURAKSH SUSTAINABLE EngiSafe Private Limited",
    "SETURAKSH SUSTAINABLE EngiSafe Private Limited",
    "24ABVCS6319P1ZE",
    "ABVCS6319P",
    "Akshar Paradise, Atladara",
    "Vadodara",
    "Gujarat",
    "24",
    "390012",
    "+91 87808 84947",
    "info@seturaksh.in",
    "https://www.seturaksh.in",
    "/seturaksh-logo.png",
    "HDFC Bank Ltd.",
    "50200045891234",
    "HDFC0000142",
    "Atladara, Vadodara",
    "seturaksh@hdfcbank",
    "1. Goods/Services once delivered will be governed by contract terms.\n2. Interest @ 18% p.a. will be charged on overdue invoices.\n3. Subject to Vadodara, Gujarat Jurisdiction only.",
    "Authorized Signatory",
    "INV",
    "QT",
    "DC",
    "CN",
    now
  );

  // Seed 4 realistic clients (2 intra-state Maharashtra, 2 inter-state Karnataka/Delhi)
  const clients = [
    {
      id: "cli_apex",
      gstin: "27AAACA8821B1Z2",
      legal_name: "Apex Industrial Automation Pvt. Ltd.",
      trade_name: "Apex Automation",
      billing_address: "Plot B-14, MIDC Chakan Industrial Area, Phase II",
      shipping_address: "Plot B-14, MIDC Chakan Industrial Area, Phase II",
      city: "Pune",
      state: "Maharashtra",
      state_code: "27",
      pincode: "410501",
      contact_person: "Rajesh Kulkarni",
      phone: "+91 98201 44556",
      email: "finance@apexautomation.in",
      gst_verified: 1,
      notes: "Preferred 30-day credit terms",
    },
    {
      id: "cli_horizon",
      gstin: "29AABCH5542D1Z8",
      legal_name: "Horizon Cloud & Infra Systems LLP",
      trade_name: "Horizon Cloud",
      billing_address: "Level 7, Prestige Meridian II, MG Road",
      shipping_address: "Level 7, Prestige Meridian II, MG Road",
      city: "Bengaluru",
      state: "Karnataka",
      state_code: "29",
      pincode: "560001",
      contact_person: "Ananya Rao",
      phone: "+91 99001 77889",
      email: "ap@horizoncloud.co.in",
      gst_verified: 1,
      notes: "Inter-state IGST billing",
    },
    {
      id: "cli_zenith",
      gstin: "27AAACZ3210F1Z9",
      legal_name: "Zenith Precision Engineering Works",
      trade_name: "Zenith Precision",
      billing_address: "Gala 12, Wagle Industrial Estate, Road No. 16",
      shipping_address: "Unit 4, Rabale MIDC, Navi Mumbai - 400701",
      city: "Thane",
      state: "Maharashtra",
      state_code: "27",
      pincode: "400604",
      contact_person: "Vikram Deshmukh",
      phone: "+91 98212 33445",
      email: "accounts@zenithprecision.in",
      gst_verified: 1,
      notes: "Shipping address differs from registered address",
    },
    {
      id: "cli_bharat",
      gstin: "07AAACB9912K1Z4",
      legal_name: "Bharat MedTech & Diagnostics Pvt. Ltd.",
      trade_name: "Bharat MedTech",
      billing_address: "45 Okhla Industrial Estate, Phase III",
      shipping_address: "45 Okhla Industrial Estate, Phase III",
      city: "New Delhi",
      state: "Delhi",
      state_code: "07",
      pincode: "110020",
      contact_person: "Neha Kapoor",
      phone: "+91 98110 66221",
      email: "billing@bharatmedtech.com",
      gst_verified: 1,
      notes: "Requires PO number on all tax invoices",
    },
  ];

  const insertClient = db.prepare(
    `INSERT INTO clients (
      id, gstin, legal_name, trade_name, billing_address, shipping_address,
      city, state, state_code, pincode, contact_person, phone, email,
      gst_verified, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  for (const c of clients) {
    insertClient.run(
      c.id,
      c.gstin,
      c.legal_name,
      c.trade_name,
      c.billing_address,
      c.shipping_address,
      c.city,
      c.state,
      c.state_code,
      c.pincode,
      c.contact_person,
      c.phone,
      c.email,
      c.gst_verified,
      c.notes,
      now,
      now
    );
  }

  // Seed Sample Documents (1 Quotation, 4 Tax Invoices across Paid/Partial/Pending/Overdue, 1 Delivery Challan)
  const d1 = addDaysISO(today, -28);
  const d2 = addDaysISO(today, -18);
  const d3 = addDaysISO(today, -10);
  const d4 = addDaysISO(today, -45); // overdue
  const d5 = addDaysISO(today, -3);

  const docs = [
    {
      id: "doc_inv_1",
      doc_type: "TAX_INVOICE",
      doc_number: "INV-2026-0001",
      doc_date: d1,
      due_date: addDaysISO(d1, 15),
      client: clients[0],
      is_inter_state: 0,
      po_number: "PO/APEX/2026/089",
      subtotal: 50000,
      total_discount: 0,
      taxable_total: 50000,
      cgst_total: 4500,
      sgst_total: 4500,
      igst_total: 0,
      round_off: 0,
      grand_total: 59000,
      amount_paid: 59000,
      balance_due: 0,
      payment_status: "PAID",
      notes: "Annual ERP & PLC Maintenance Contract",
      items: [
        {
          description: "Enterprise GST & Inventory Software License (Annual)",
          hsn_sac: "998314",
          quantity: 1,
          unit: "Nos",
          rate: 35000,
          discount_percent: 0,
          gst_rate: 18,
          taxable_value: 35000,
          cgst_amount: 3150,
          sgst_amount: 3150,
          igst_amount: 0,
          line_total: 41300,
        },
        {
          description: "On-site PLC Integration & Training",
          hsn_sac: "998313",
          quantity: 3,
          unit: "Days",
          rate: 5000,
          discount_percent: 0,
          gst_rate: 18,
          taxable_value: 15000,
          cgst_amount: 1350,
          sgst_amount: 1350,
          igst_amount: 0,
          line_total: 17700,
        },
      ],
    },
    {
      id: "doc_inv_2",
      doc_type: "TAX_INVOICE",
      doc_number: "INV-2026-0002",
      doc_date: d2,
      due_date: addDaysISO(today, 12),
      client: clients[1],
      is_inter_state: 1,
      po_number: "HZN-PO-441",
      subtotal: 80000,
      total_discount: 4000,
      taxable_total: 76000,
      cgst_total: 0,
      sgst_total: 0,
      igst_total: 13680,
      round_off: 0,
      grand_total: 89680,
      amount_paid: 40000,
      balance_due: 49680,
      payment_status: "PARTIAL",
      notes: "Cloud Server Rack & Security Gateway Supply",
      items: [
        {
          description: "Rackmount Network Security Appliance GW-400",
          hsn_sac: "851762",
          quantity: 2,
          unit: "Nos",
          rate: 40000,
          discount_percent: 5,
          gst_rate: 18,
          taxable_value: 76000,
          cgst_amount: 0,
          sgst_amount: 0,
          igst_amount: 13680,
          line_total: 89680,
        },
      ],
    },
    {
      id: "doc_inv_3",
      doc_type: "TAX_INVOICE",
      doc_number: "INV-2026-0003",
      doc_date: d3,
      due_date: addDaysISO(today, 20),
      client: clients[2],
      is_inter_state: 0,
      po_number: "ZP/26-27/118",
      subtotal: 42000,
      total_discount: 0,
      taxable_total: 42000,
      cgst_total: 3780,
      sgst_total: 3780,
      igst_total: 0,
      round_off: 0,
      grand_total: 49560,
      amount_paid: 0,
      balance_due: 49560,
      payment_status: "PENDING",
      notes: "Industrial Barcode Scanners & Thermal Printers",
      items: [
        {
          description: "Industrial 2D Barcode Scanner Pro",
          hsn_sac: "847160",
          quantity: 6,
          unit: "Pcs",
          rate: 4500,
          discount_percent: 0,
          gst_rate: 18,
          taxable_value: 27000,
          cgst_amount: 2430,
          sgst_amount: 2430,
          igst_amount: 0,
          line_total: 31860,
        },
        {
          description: "Thermal Label Printer 300DPI",
          hsn_sac: "844332",
          quantity: 1,
          unit: "Nos",
          rate: 15000,
          discount_percent: 0,
          gst_rate: 18,
          taxable_value: 15000,
          cgst_amount: 1350,
          sgst_amount: 1350,
          igst_amount: 0,
          line_total: 17700,
        },
      ],
    },
    {
      id: "doc_inv_4",
      doc_type: "TAX_INVOICE",
      doc_number: "INV-2026-0004",
      doc_date: d4,
      due_date: addDaysISO(d4, 15), // Overdue
      client: clients[3],
      is_inter_state: 1,
      po_number: "BMT/DEL/019",
      subtotal: 25000,
      total_discount: 0,
      taxable_total: 25000,
      cgst_total: 0,
      sgst_total: 0,
      igst_total: 3000,
      round_off: 0,
      grand_total: 28000,
      amount_paid: 0,
      balance_due: 28000,
      payment_status: "OVERDUE",
      notes: "Diagnostic Calibration Kit Software",
      items: [
        {
          description: "Medical Device Calibration Utility Suite",
          hsn_sac: "998314",
          quantity: 1,
          unit: "License",
          rate: 25000,
          discount_percent: 0,
          gst_rate: 12,
          taxable_value: 25000,
          cgst_amount: 0,
          sgst_amount: 0,
          igst_amount: 3000,
          line_total: 28000,
        },
      ],
    },
    {
      id: "doc_qt_1",
      doc_type: "QUOTATION",
      doc_number: "QT-2026-0001",
      doc_date: d5,
      due_date: addDaysISO(d5, 30),
      client: clients[0],
      is_inter_state: 0,
      po_number: "",
      subtotal: 120000,
      total_discount: 6000,
      taxable_total: 114000,
      cgst_total: 10260,
      sgst_total: 10260,
      igst_total: 0,
      round_off: 0,
      grand_total: 134520,
      amount_paid: 0,
      balance_due: 0,
      payment_status: "NA",
      notes: "Proposal for Phase-II Warehouse Automation",
      items: [
        {
          description: "WMS Warehouse Management Module",
          hsn_sac: "998314",
          quantity: 1,
          unit: "Nos",
          rate: 90000,
          discount_percent: 5,
          gst_rate: 18,
          taxable_value: 85500,
          cgst_amount: 7695,
          sgst_amount: 7695,
          igst_amount: 0,
          line_total: 100890,
        },
        {
          description: "RFID Handheld Terminal (UHF)",
          hsn_sac: "847190",
          quantity: 1,
          unit: "Nos",
          rate: 30000,
          discount_percent: 5,
          gst_rate: 18,
          taxable_value: 28500,
          cgst_amount: 2565,
          sgst_amount: 2565,
          igst_amount: 0,
          line_total: 33630,
        },
      ],
    },
    {
      id: "doc_dc_1",
      doc_type: "DELIVERY_CHALLAN",
      doc_number: "DC-2026-0001",
      doc_date: d3,
      due_date: "",
      client: clients[2],
      is_inter_state: 0,
      po_number: "ZP/26-27/118",
      subtotal: 42000,
      total_discount: 0,
      taxable_total: 42000,
      cgst_total: 3780,
      sgst_total: 3780,
      igst_total: 0,
      round_off: 0,
      grand_total: 49560,
      amount_paid: 0,
      balance_due: 0,
      payment_status: "NA",
      notes: "Dispatched via BlueDart Surface",
      items: [
        {
          description: "Industrial 2D Barcode Scanner Pro",
          hsn_sac: "847160",
          quantity: 6,
          unit: "Pcs",
          rate: 4500,
          discount_percent: 0,
          gst_rate: 18,
          taxable_value: 27000,
          cgst_amount: 2430,
          sgst_amount: 2430,
          igst_amount: 0,
          line_total: 31860,
        },
        {
          description: "Thermal Label Printer 300DPI",
          hsn_sac: "844332",
          quantity: 1,
          unit: "Nos",
          rate: 15000,
          discount_percent: 0,
          gst_rate: 18,
          taxable_value: 15000,
          cgst_amount: 1350,
          sgst_amount: 1350,
          igst_amount: 0,
          line_total: 17700,
        },
      ],
    },
  ];

  const insertDoc = db.prepare(
    `INSERT INTO documents (
      id, doc_type, doc_number, doc_date, due_date, client_id, client_name,
      client_gstin, client_address, client_shipping_address, client_state,
      client_state_code, client_pincode, place_of_supply, is_inter_state,
      po_number, eway_bill_no, vehicle_no, subtotal, total_discount,
      taxable_total, cgst_total, sgst_total, igst_total, round_off,
      grand_total, amount_paid, balance_due, payment_status, notes, terms,
      converted_from_id, converted_to_id, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    )`
  );

  const insertItem = db.prepare(
    `INSERT INTO document_items (
      id, document_id, sort_order, description, hsn_sac, quantity, unit, rate,
      discount_percent, gst_rate, taxable_value, cgst_amount, sgst_amount,
      igst_amount, line_total
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const defaultTerms =
    "1. Goods once sold will not be taken back.\n2. Interest @ 18% p.a. will be charged on overdue invoices.\n3. Subject to Mumbai Jurisdiction only.";

  for (const doc of docs) {
    insertDoc.run(
      doc.id,
      doc.doc_type,
      doc.doc_number,
      doc.doc_date,
      doc.due_date,
      doc.client.id,
      doc.client.legal_name,
      doc.client.gstin,
      `${doc.client.billing_address}, ${doc.client.city}`,
      `${doc.client.shipping_address}, ${doc.client.city}`,
      doc.client.state,
      doc.client.state_code,
      doc.client.pincode,
      `${doc.client.state} (${doc.client.state_code})`,
      doc.is_inter_state,
      doc.po_number,
      "",
      "",
      doc.subtotal,
      doc.total_discount,
      doc.taxable_total,
      doc.cgst_total,
      doc.sgst_total,
      doc.igst_total,
      doc.round_off,
      doc.grand_total,
      doc.amount_paid,
      doc.balance_due,
      doc.payment_status,
      doc.notes,
      defaultTerms,
      null,
      null,
      now,
      now
    );

    doc.items.forEach((it, idx) => {
      insertItem.run(
        `itm_${crypto.randomUUID().slice(0, 8)}`,
        doc.id,
        idx,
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
        it.line_total
      );
    });
  }

  // Seed Payments for INV-0001 (Paid) & INV-0002 (Partial)
  const insertPayment = db.prepare(
    `INSERT INTO payments (
      id, document_id, client_id, payment_date, amount, payment_mode,
      reference_no, notes, bank_txn_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  insertPayment.run(
    "pay_1",
    "doc_inv_1",
    "cli_apex",
    addDaysISO(d1, 6),
    59000,
    "NEFT/RTGS",
    "HDFCN2608914422",
    "Full settlement against INV-2026-0001",
    null,
    now
  );

  insertPayment.run(
    "pay_2",
    "doc_inv_2",
    "cli_horizon",
    addDaysISO(d2, 5),
    40000,
    "UPI",
    "UPI/419822301994",
    "Advance tranche 1",
    null,
    now
  );
}

function seedItemsAndExpensesIfEmpty(db: DatabaseSync): void {
  const now = new Date().toISOString();
  const today = todayISO();

  const itemCount = (
    db.prepare("SELECT COUNT(*) as c FROM items_master").get() as { c: number }
  ).c;

  if (itemCount === 0) {
    const sampleItems = [
      {
        id: "itm_m_1",
        name: "Enterprise GST & Inventory Software License (Annual)",
        sku: "SW-ERP-01",
        hsn_sac: "998314",
        unit: "Nos",
        rate: 35000,
        gst_rate: 18,
        description: "Annual single-company GST & Inventory Suite license",
      },
      {
        id: "itm_m_2",
        name: "On-site PLC Integration & Training",
        sku: "SVC-PLC-02",
        hsn_sac: "998313",
        unit: "Days",
        rate: 5000,
        gst_rate: 18,
        description: "Engineering consultation & on-site training per day",
      },
      {
        id: "itm_m_3",
        name: "Industrial 2D Barcode Scanner Pro",
        sku: "HW-SCN-2D",
        hsn_sac: "847160",
        unit: "Pcs",
        rate: 4500,
        gst_rate: 18,
        description: "Rugged USB/Wireless 2D industrial scanner",
      },
      {
        id: "itm_m_4",
        name: "Thermal Label Printer 300DPI",
        sku: "HW-PRT-300",
        hsn_sac: "844332",
        unit: "Nos",
        rate: 15000,
        gst_rate: 18,
        description: "High-speed barcode & shipping label thermal printer",
      },
      {
        id: "itm_m_5",
        name: "Rackmount Network Security Appliance GW-400",
        sku: "HW-GW-400",
        hsn_sac: "851762",
        unit: "Nos",
        rate: 40000,
        gst_rate: 18,
        description: "1U Rackmount firewall & SD-WAN appliance",
      },
      {
        id: "itm_m_6",
        name: "Medical Device Calibration Utility Suite",
        sku: "SW-MED-12",
        hsn_sac: "998314",
        unit: "License",
        rate: 25000,
        gst_rate: 12,
        description: "Calibration compliance software suite",
      },
    ];

    const insItem = db.prepare(
      `INSERT INTO items_master (
        id, name, sku, hsn_sac, unit, rate, gst_rate, description, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const it of sampleItems) {
      insItem.run(
        it.id,
        it.name,
        it.sku,
        it.hsn_sac,
        it.unit,
        it.rate,
        it.gst_rate,
        it.description,
        now,
        now
      );
    }
  }

  const expCount = (
    db.prepare("SELECT COUNT(*) as c FROM expenses").get() as { c: number }
  ).c;

  if (expCount === 0) {
    const sampleExpenses = [
      {
        id: "exp_1",
        expense_date: addDaysISO(today, -14),
        category: "Rent",
        vendor_name: "Trade World Commercial Estates",
        description: "Monthly Office Suite Lease — Lower Parel",
        amount: 28000,
        gst_amount: 5040,
        payment_mode: "NEFT/RTGS",
        reference_no: "HDFCR26119002",
        notes: "Monthly office rent",
      },
      {
        id: "exp_2",
        expense_date: addDaysISO(today, -9),
        category: "Purchase",
        vendor_name: "TechDistributors India Pvt. Ltd.",
        description: "Barcode Scanner & Thermal Printer Stock Procurement",
        amount: 31500,
        gst_amount: 5670,
        payment_mode: "NEFT/RTGS",
        reference_no: "UTR8820192831",
        notes: "Hardware stock batch",
      },
      {
        id: "exp_3",
        expense_date: addDaysISO(today, -4),
        category: "Transport",
        vendor_name: "BlueDart Express Logistics",
        description: "Client dispatch & courier freight charges",
        amount: 4200,
        gst_amount: 756,
        payment_mode: "UPI",
        reference_no: "UPI/5521009912",
        notes: "Shipping charges for DC-2026-0001",
      },
      {
        id: "exp_4",
        expense_date: addDaysISO(today, -2),
        category: "Office",
        vendor_name: "Reliance Jio Business",
        description: "Fiber Internet & Cloud Hosting Subscriptions",
        amount: 3800,
        gst_amount: 684,
        payment_mode: "UPI",
        reference_no: "UPI/9012334122",
        notes: "Monthly utility & cloud",
      },
    ];

    const insExp = db.prepare(
      `INSERT INTO expenses (
        id, expense_date, category, vendor_name, description, amount, gst_amount,
        payment_mode, reference_no, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ex of sampleExpenses) {
      insExp.run(
        ex.id,
        ex.expense_date,
        ex.category,
        ex.vendor_name,
        ex.description,
        ex.amount,
        ex.gst_amount,
        ex.payment_mode,
        ex.reference_no,
        ex.notes,
        now,
        now
      );
    }
  }
}

export function generateNextDocNumber(
  db: DatabaseSync,
  docType: "QUOTATION" | "TAX_INVOICE" | "DELIVERY_CHALLAN" | "CREDIT_NOTE"
): string {
  const settings = db
    .prepare(
      "SELECT invoice_prefix, quotation_prefix, challan_prefix, credit_note_prefix FROM company_settings WHERE id = 1"
    )
    .get() as
    | {
        invoice_prefix: string;
        quotation_prefix: string;
        challan_prefix: string;
        credit_note_prefix?: string;
      }
    | undefined;

  const prefix =
    docType === "TAX_INVOICE"
      ? settings?.invoice_prefix || "INV"
      : docType === "QUOTATION"
      ? settings?.quotation_prefix || "QT"
      : docType === "CREDIT_NOTE"
      ? settings?.credit_note_prefix || "CN"
      : settings?.challan_prefix || "DC";

  const year = new Date().getFullYear();
  const base = `${prefix}-${year}-`;

  const rows = db
    .prepare("SELECT doc_number FROM documents WHERE doc_type = ? AND doc_number LIKE ?")
    .all(docType, `${base}%`) as { doc_number: string }[];

  let maxSeq = 0;
  for (const r of rows) {
    const tail = r.doc_number.slice(base.length);
    const num = parseInt(tail, 10);
    if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
  }

  return `${base}${String(maxSeq + 1).padStart(4, "0")}`;
}

export function syncOverdueStatuses(): void {
  const db = getDb();
  const today = todayISO();
  db.prepare(
    `UPDATE documents
     SET payment_status = 'OVERDUE', updated_at = ?
     WHERE doc_type = 'TAX_INVOICE'
       AND balance_due > 0.01
       AND due_date != ''
       AND due_date < ?
       AND payment_status IN ('PENDING', 'PARTIAL')`
  ).run(new Date().toISOString(), today);
}
