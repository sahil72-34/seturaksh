import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import type {
  BankTransaction,
  BillingDocument,
  Client,
  CompanySettings,
  DocumentItem,
  ExpenseRecord,
  FullBackupPayload,
  MasterItem,
  PaymentRecord,
} from "./types";

export interface AutoBackupConfig {
  id: number;
  enabled: boolean;
  interval_hours: number;
  backup_dir: string;
  last_backup_at: string;
  last_backup_file: string;
  last_backup_status: "OK" | "ERROR" | "NEVER";
  last_backup_error: string;
  updated_at: string;
}

export interface BackupSnapshotInfo {
  filename: string;
  type: "json" | "sqlite";
  sizeBytes: number;
  modifiedAt: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __gstBackupTimer: ReturnType<typeof setInterval> | undefined;
}

export function getDefaultSeparateBackupDir(): string {
  return path.join(os.homedir(), "Seturaksh-CRM-Backups");
}

export function getDetectedCloudBackupDir(): string | null {
  const oneDrive = path.join(os.homedir(), "OneDrive");
  if (fs.existsSync(oneDrive)) {
    return path.join(oneDrive, "Seturaksh-CRM-Backups");
  }
  return null;
}

function ensureBackupConfigTable(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS backup_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER NOT NULL DEFAULT 1,
      interval_hours INTEGER NOT NULL DEFAULT 6,
      backup_dir TEXT NOT NULL,
      last_backup_at TEXT NOT NULL DEFAULT '',
      last_backup_file TEXT NOT NULL DEFAULT '',
      last_backup_status TEXT NOT NULL DEFAULT 'NEVER',
      last_backup_error TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);

  const row = db
    .prepare("SELECT id FROM backup_config WHERE id = 1")
    .get() as { id: number } | undefined;

  if (!row) {
    db.prepare(
      `INSERT INTO backup_config (
        id, enabled, interval_hours, backup_dir, last_backup_at,
        last_backup_file, last_backup_status, last_backup_error, updated_at
      ) VALUES (1, 1, 6, ?, '', '', 'NEVER', '', ?)`
    ).run(getDefaultSeparateBackupDir(), new Date().toISOString());
  }
}

export function getAutoBackupConfig(db: DatabaseSync): AutoBackupConfig {
  ensureBackupConfigTable(db);
  const row = db
    .prepare("SELECT * FROM backup_config WHERE id = 1")
    .get() as Record<string, unknown>;

  return {
    id: 1,
    enabled: Number(row.enabled) === 1,
    interval_hours: Math.max(1, Number(row.interval_hours) || 6),
    backup_dir: String(row.backup_dir || getDefaultSeparateBackupDir()),
    last_backup_at: String(row.last_backup_at || ""),
    last_backup_file: String(row.last_backup_file || ""),
    last_backup_status:
      (row.last_backup_status as AutoBackupConfig["last_backup_status"]) || "NEVER",
    last_backup_error: String(row.last_backup_error || ""),
    updated_at: String(row.updated_at || ""),
  };
}

export function updateAutoBackupConfig(
  db: DatabaseSync,
  updates: { enabled?: boolean; interval_hours?: number; backup_dir?: string }
): AutoBackupConfig {
  const current = getAutoBackupConfig(db);
  const nextDir =
    updates.backup_dir !== undefined && updates.backup_dir.trim() !== ""
      ? path.resolve(updates.backup_dir.trim())
      : current.backup_dir;
  const nextInterval =
    updates.interval_hours !== undefined
      ? Math.max(1, Math.min(168, Number(updates.interval_hours) || 6))
      : current.interval_hours;
  const nextEnabled =
    updates.enabled !== undefined ? Boolean(updates.enabled) : current.enabled;

  db.prepare(
    `UPDATE backup_config
     SET enabled = ?, interval_hours = ?, backup_dir = ?, updated_at = ?
     WHERE id = 1`
  ).run(
    nextEnabled ? 1 : 0,
    nextInterval,
    nextDir,
    new Date().toISOString()
  );

  return getAutoBackupConfig(db);
}

export function buildFullBackupPayload(db: DatabaseSync): FullBackupPayload {
  const company_settings = db
    .prepare("SELECT * FROM company_settings")
    .all() as unknown as CompanySettings[];
  const clients = db
    .prepare("SELECT * FROM clients")
    .all() as unknown as Client[];
  const documents = db
    .prepare("SELECT * FROM documents")
    .all() as unknown as BillingDocument[];
  const document_items = db
    .prepare("SELECT * FROM document_items")
    .all() as unknown as DocumentItem[];
  const payments = db
    .prepare("SELECT * FROM payments")
    .all() as unknown as PaymentRecord[];
  const bank_transactions = db
    .prepare("SELECT * FROM bank_transactions")
    .all() as unknown as BankTransaction[];
  const items_master = db
    .prepare("SELECT * FROM items_master")
    .all() as unknown as MasterItem[];
  const expenses = db
    .prepare("SELECT * FROM expenses")
    .all() as unknown as ExpenseRecord[];

  return {
    version: "1.1.0",
    app: "GST-Billing-Accounting-CRM",
    exported_at: new Date().toISOString(),
    counts: {
      clients: clients.length,
      documents: documents.length,
      document_items: document_items.length,
      payments: payments.length,
      bank_transactions: bank_transactions.length,
      items_master: items_master.length,
      expenses: expenses.length,
    },
    data: {
      company_settings,
      clients,
      documents,
      document_items,
      payments,
      bank_transactions,
      items_master,
      expenses,
    },
  };
}

export function restoreFullBackupPayload(
  db: DatabaseSync,
  payload: FullBackupPayload
) {
  const {
    company_settings = [],
    clients = [],
    documents = [],
    document_items = [],
    payments = [],
    bank_transactions = [],
    items_master = [],
    expenses = [],
  } = payload.data;

  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec("PRAGMA foreign_keys = OFF;");
    db.exec("DELETE FROM bank_transactions;");
    db.exec("DELETE FROM payments;");
    db.exec("DELETE FROM document_items;");
    db.exec("DELETE FROM documents;");
    db.exec("DELETE FROM clients;");
    if (Array.isArray(payload.data.items_master)) {
      db.exec("DELETE FROM items_master;");
    }
    if (Array.isArray(payload.data.expenses)) {
      db.exec("DELETE FROM expenses;");
    }

    if (company_settings.length > 0) {
      db.exec("DELETE FROM company_settings;");
      const cs = company_settings[0];
      db.prepare(
        `INSERT INTO company_settings (
          id, company_name, legal_name, gstin, pan, address, city, state,
          state_code, pincode, phone, email, website, logo_url, bank_name,
          account_number, ifsc_code, branch_name, upi_id,
          terms_and_conditions, signatory_name, invoice_prefix,
          quotation_prefix, challan_prefix, credit_note_prefix, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        cs.company_name,
        cs.legal_name,
        cs.gstin,
        cs.pan,
        cs.address,
        cs.city || "",
        cs.state,
        cs.state_code,
        cs.pincode,
        cs.phone || "",
        cs.email || "",
        cs.website || "",
        cs.logo_url || "",
        cs.bank_name || "",
        cs.account_number || "",
        cs.ifsc_code || "",
        cs.branch_name || "",
        cs.upi_id || "",
        cs.terms_and_conditions || "",
        cs.signatory_name || "Authorized Signatory",
        cs.invoice_prefix || "INV",
        cs.quotation_prefix || "QT",
        cs.challan_prefix || "DC",
        cs.credit_note_prefix || "CN",
        cs.updated_at || new Date().toISOString()
      );
    }

    const insClient = db.prepare(
      `INSERT INTO clients (
        id, gstin, legal_name, trade_name, billing_address, shipping_address,
        city, state, state_code, pincode, contact_person, phone, email,
        gst_verified, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const c of clients) {
      insClient.run(
        c.id,
        c.gstin || "",
        c.legal_name,
        c.trade_name || "",
        c.billing_address || "",
        c.shipping_address || "",
        c.city || "",
        c.state || "Maharashtra",
        c.state_code || "27",
        c.pincode || "",
        c.contact_person || "",
        c.phone || "",
        c.email || "",
        c.gst_verified ? 1 : 0,
        c.notes || "",
        c.created_at || new Date().toISOString(),
        c.updated_at || new Date().toISOString()
      );
    }

    const insDoc = db.prepare(
      `INSERT INTO documents (
        id, doc_type, doc_number, doc_date, due_date, client_id, client_name,
        client_gstin, client_address, client_shipping_address, client_state,
        client_state_code, client_pincode, place_of_supply, is_inter_state,
        po_number, eway_bill_no, vehicle_no, subtotal, total_discount,
        taxable_total, cgst_total, sgst_total, igst_total, round_off,
        grand_total, amount_paid, balance_due, payment_status, notes, terms,
        converted_from_id, converted_to_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const d of documents) {
      insDoc.run(
        d.id,
        d.doc_type,
        d.doc_number,
        d.doc_date,
        d.due_date || "",
        d.client_id,
        d.client_name,
        d.client_gstin || "",
        d.client_address || "",
        d.client_shipping_address || "",
        d.client_state || "",
        d.client_state_code || "",
        d.client_pincode || "",
        d.place_of_supply || "",
        d.is_inter_state ? 1 : 0,
        d.po_number || "",
        d.eway_bill_no || "",
        d.vehicle_no || "",
        d.subtotal || 0,
        d.total_discount || 0,
        d.taxable_total || 0,
        d.cgst_total || 0,
        d.sgst_total || 0,
        d.igst_total || 0,
        d.round_off || 0,
        d.grand_total || 0,
        d.amount_paid || 0,
        d.balance_due || 0,
        d.payment_status || "PENDING",
        d.notes || "",
        d.terms || "",
        d.converted_from_id || null,
        d.converted_to_id || null,
        d.created_at || new Date().toISOString(),
        d.updated_at || new Date().toISOString()
      );
    }

    const insItem = db.prepare(
      `INSERT INTO document_items (
        id, document_id, sort_order, description, hsn_sac, quantity, unit,
        rate, discount_percent, gst_rate, taxable_value, cgst_amount,
        sgst_amount, igst_amount, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const it of document_items) {
      insItem.run(
        it.id!,
        it.document_id!,
        it.sort_order || 0,
        it.description,
        it.hsn_sac || "",
        it.quantity || 1,
        it.unit || "Nos",
        it.rate || 0,
        it.discount_percent || 0,
        it.gst_rate || 0,
        it.taxable_value || 0,
        it.cgst_amount || 0,
        it.sgst_amount || 0,
        it.igst_amount || 0,
        it.line_total || 0
      );
    }

    const insPay = db.prepare(
      `INSERT INTO payments (
        id, document_id, client_id, payment_date, amount, payment_mode,
        reference_no, notes, bank_txn_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of payments) {
      insPay.run(
        p.id,
        p.document_id,
        p.client_id,
        p.payment_date,
        p.amount,
        p.payment_mode,
        p.reference_no || "",
        p.notes || "",
        p.bank_txn_id || null,
        p.created_at || new Date().toISOString()
      );
    }

    const insBank = db.prepare(
      `INSERT INTO bank_transactions (
        id, import_batch_id, txn_date, description, reference_no,
        credit_amount, debit_amount, balance, match_status,
        matched_document_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const b of bank_transactions) {
      insBank.run(
        b.id,
        b.import_batch_id,
        b.txn_date,
        b.description,
        b.reference_no || "",
        b.credit_amount || 0,
        b.debit_amount || 0,
        b.balance ?? null,
        b.match_status || "UNMATCHED",
        b.matched_document_id || null,
        b.created_at || new Date().toISOString()
      );
    }

    const insMaster = db.prepare(
      `INSERT INTO items_master (
        id, name, sku, hsn_sac, unit, rate, gst_rate, description,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const m of items_master) {
      insMaster.run(
        m.id,
        m.name,
        m.sku || "",
        m.hsn_sac || "",
        m.unit || "Nos",
        m.rate || 0,
        m.gst_rate ?? 18,
        m.description || "",
        m.created_at || new Date().toISOString(),
        m.updated_at || new Date().toISOString()
      );
    }

    const insExpense = db.prepare(
      `INSERT INTO expenses (
        id, expense_date, category, vendor_name, description, amount,
        gst_amount, payment_mode, reference_no, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ex of expenses) {
      insExpense.run(
        ex.id,
        ex.expense_date,
        ex.category || "Other",
        ex.vendor_name || "",
        ex.description,
        ex.amount || 0,
        ex.gst_amount || 0,
        ex.payment_mode || "NEFT/RTGS",
        ex.reference_no || "",
        ex.notes || "",
        ex.created_at || new Date().toISOString(),
        ex.updated_at || new Date().toISOString()
      );
    }

    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return {
    clients: clients.length,
    documents: documents.length,
    payments: payments.length,
    items_master: items_master.length,
    expenses: expenses.length,
  };
}

function pruneOldBackups(backupDir: string, maxKeep = 20): void {
  try {
    const entries = fs
      .readdirSync(backupDir, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => {
        const full = path.join(backupDir, e.name);
        return {
          name: e.name,
          full,
          mtime: fs.statSync(full).mtimeMs,
        };
      });

    for (const ext of [".json", ".db"]) {
      const subset = entries
        .filter((f) => f.name.endsWith(ext) && f.name.startsWith("auto-backup-"))
        .sort((a, b) => b.mtime - a.mtime);
      for (const old of subset.slice(maxKeep)) {
        fs.unlinkSync(old.full);
      }
    }
  } catch {
    // Non-fatal cleanup
  }
}

export function listBackupSnapshots(backupDir: string): BackupSnapshotInfo[] {
  try {
    if (!fs.existsSync(backupDir)) return [];
    return fs
      .readdirSync(backupDir, { withFileTypes: true })
      .filter(
        (e) =>
          e.isFile() &&
          (e.name.endsWith(".json") || e.name.endsWith(".db"))
      )
      .map((e) => {
        const st = fs.statSync(path.join(backupDir, e.name));
        return {
          filename: e.name,
          type: e.name.endsWith(".db") ? ("sqlite" as const) : ("json" as const),
          sizeBytes: st.size,
          modifiedAt: st.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  } catch {
    return [];
  }
}

export function runAutoBackupSnapshot(
  db: DatabaseSync,
  force = false
): { ran: boolean; config: AutoBackupConfig; snapshotFile?: string; error?: string } {
  const cfg = getAutoBackupConfig(db);
  if (!force && !cfg.enabled) {
    return { ran: false, config: cfg };
  }

  if (!force && cfg.last_backup_at) {
    const elapsedMs = Date.now() - new Date(cfg.last_backup_at).getTime();
    const intervalMs = cfg.interval_hours * 60 * 60 * 1000;
    if (!Number.isNaN(elapsedMs) && elapsedMs < intervalMs) {
      return { ran: false, config: cfg };
    }
  }

  try {
    fs.mkdirSync(cfg.backup_dir, { recursive: true });
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, "-")
      .slice(0, 23);
    const jsonFilename = `auto-backup-${stamp}.json`;
    const dbFilename = `auto-backup-${stamp}.db`;
    const jsonPath = path.join(cfg.backup_dir, jsonFilename);
    const sqlitePath = path.join(cfg.backup_dir, dbFilename);

    const payload = buildFullBackupPayload(db);
    fs.writeFileSync(jsonPath, JSON.stringify(payload, null, 2), "utf-8");

    if (fs.existsSync(sqlitePath)) {
      fs.unlinkSync(sqlitePath);
    }
    const escapedSqlitePath = sqlitePath.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escapedSqlitePath}';`);

    pruneOldBackups(cfg.backup_dir, 20);

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE backup_config
       SET last_backup_at = ?, last_backup_file = ?, last_backup_status = 'OK',
           last_backup_error = '', updated_at = ?
       WHERE id = 1`
    ).run(now, jsonFilename, now);

    return {
      ran: true,
      config: getAutoBackupConfig(db),
      snapshotFile: jsonFilename,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Auto-backup write failed";
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE backup_config
       SET last_backup_status = 'ERROR', last_backup_error = ?, updated_at = ?
       WHERE id = 1`
    ).run(msg, now);
    return {
      ran: false,
      config: getAutoBackupConfig(db),
      error: msg,
    };
  }
}

export function ensureAutoBackupScheduler(getDbFn: () => DatabaseSync): void {
  if (globalThis.__gstBackupTimer) return;

  // Trigger an initial background check shortly after startup without blocking SSR/API calls
  setTimeout(() => {
    try {
      runAutoBackupSnapshot(getDbFn(), false);
    } catch {
      // Ignore startup check error
    }
  }, 2000).unref();

  globalThis.__gstBackupTimer = setInterval(() => {
    try {
      runAutoBackupSnapshot(getDbFn(), false);
    } catch {
      // Ignore interval error
    }
  }, 15 * 60 * 1000);
  globalThis.__gstBackupTimer.unref();
}
