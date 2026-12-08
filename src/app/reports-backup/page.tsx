"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  FileSpreadsheet,
  DownloadCloud,
  UploadCloud,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  HardDrive,
  RefreshCw,
  Clock,
  FolderOpen,
  Download,
  RotateCcw,
} from "lucide-react";
import type { Client, FullBackupPayload } from "@/lib/types";

interface AutoBackupConfig {
  enabled: boolean;
  interval_hours: number;
  backup_dir: string;
  last_backup_at: string;
  last_backup_file: string;
  last_backup_status: "OK" | "ERROR" | "NEVER";
  last_backup_error: string;
}

interface BackupSnapshotInfo {
  filename: string;
  type: "json" | "sqlite";
  sizeBytes: number;
  modifiedAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ReportsAndBackupPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [reportType, setReportType] = useState("ALL_BILLS");
  const [clientId, setClientId] = useState("ALL");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [pendingBackup, setPendingBackup] = useState<FullBackupPayload | null>(
    null
  );
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState("");
  const [error, setError] = useState("");

  // Auto-backup & separate storage state
  const [backupConfig, setBackupConfig] = useState<AutoBackupConfig | null>(
    null
  );
  const [snapshots, setSnapshots] = useState<BackupSnapshotInfo[]>([]);
  const [cloudDirSuggestion, setCloudDirSuggestion] = useState<string | null>(
    null
  );
  const [dbPath, setDbPath] = useState("");
  const [enabledInput, setEnabledInput] = useState(true);
  const [intervalInput, setIntervalInput] = useState(6);
  const [backupDirInput, setBackupDirInput] = useState("");
  const [autoMsg, setAutoMsg] = useState("");
  const [autoBusy, setAutoBusy] = useState(false);

  const loadBackupStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/backup?action=status", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = await res.json();
      if (json.config) {
        setBackupConfig(json.config);
        setEnabledInput(Boolean(json.config.enabled));
        setIntervalInput(json.config.interval_hours || 6);
        setBackupDirInput(json.config.backup_dir || "");
      }
      setSnapshots(json.snapshots || []);
      setCloudDirSuggestion(json.cloudDirSuggestion || null);
      setDbPath(json.dbPath || "");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetch("/api/clients", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setClients(j.clients || []))
      .catch(() => {});
    loadBackupStatus();
  }, [loadBackupStatus]);

  const handleExportExcel = () => {
    const qs = new URLSearchParams();
    qs.set("report_type", reportType);
    if (clientId !== "ALL") qs.set("client_id", clientId);
    if (paymentStatus !== "ALL") qs.set("payment_status", paymentStatus);
    if (
      (reportType === "ALL_BILLS" || reportType === "CLIENT_WISE") &&
      (startDate || endDate)
    ) {
      qs.set("date_preset", "CUSTOM");
      if (startDate) qs.set("start_date", startDate);
      if (endDate) qs.set("end_date", endDate);
    }
    window.location.href = `/api/reports/export?${qs.toString()}`;
  };

  const handleBackupFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setError("");
    setRestoreResult("");
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullBackupPayload;
      if (
        !parsed?.data ||
        !Array.isArray(parsed.data.clients) ||
        !Array.isArray(parsed.data.documents)
      ) {
        setError("Invalid backup JSON file structure.");
        setPendingBackup(null);
        return;
      }
      setPendingBackup(parsed);
    } catch {
      setError(
        "Could not parse backup file. Ensure it is a valid .json backup."
      );
      setPendingBackup(null);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    setRestoring(true);
    setError("");
    setRestoreResult("");
    try {
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pendingBackup),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Restore failed");
        return;
      }
      setRestoreResult(
        `Restored 100% of data: ${json.counts.clients} clients, ${json.counts.documents} documents, ${json.counts.payments} payments.`
      );
      setPendingBackup(null);
    } catch {
      setError("Network error during backup restore");
    } finally {
      setRestoring(false);
    }
  };

  const handleSaveAutoConfig = async () => {
    setAutoBusy(true);
    setAutoMsg("");
    setError("");
    try {
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_config",
          enabled: enabledInput,
          interval_hours: intervalInput,
          backup_dir: backupDirInput,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to update backup settings");
        return;
      }
      setBackupConfig(json.config);
      setSnapshots(json.snapshots || []);
      setAutoMsg("Auto-backup folder and schedule saved.");
    } finally {
      setAutoBusy(false);
    }
  };

  const handleRunAutoBackupNow = async () => {
    setAutoBusy(true);
    setAutoMsg("");
    setError("");
    try {
      // Save latest dir/schedule first, then run snapshot immediately
      await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_config",
          enabled: enabledInput,
          interval_hours: intervalInput,
          backup_dir: backupDirInput,
        }),
      });
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_now" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Backup failed");
        return;
      }
      setBackupConfig(json.config);
      setSnapshots(json.snapshots || []);
      setAutoMsg(
        `Separate-location JSON + SQLite .db backup saved: ${json.snapshotFile}`
      );
    } finally {
      setAutoBusy(false);
    }
  };

  const handleRestoreSnapshot = async (filename: string) => {
    if (
      !confirm(
        `Restore database from "${filename}"? Current records will be replaced by this snapshot.`
      )
    ) {
      return;
    }
    setAutoBusy(true);
    setError("");
    setRestoreResult("");
    try {
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_snapshot", filename }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to restore snapshot");
        return;
      }
      setRestoreResult(
        `Restored from "${filename}": ${json.counts.clients} clients, ${json.counts.documents} documents, ${json.counts.payments} payments.`
      );
    } finally {
      setAutoBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Excel Reports, Auto-Backup &amp; Recovery Vault
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Export formatted GST Excel sheets, configure automatic separate-drive backups, and restore 100% of data
        </p>
      </div>

      {/* Section 1: Formatted Excel Export */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-[#10B981] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-slate-900">
              Export Formatted GST Reports &amp; Complete Data (.xlsx)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Export vendor-wise, monthly, 6-monthly, yearly GST reports, or export the entire database into a multi-sheet Excel workbook
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Report Format
            </label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL_BILLS">All Bills Register</option>
              <option value="CLIENT_WISE">Client / Vendor-wise Summary</option>
              <option value="MONTHLY">Monthly Report (Current Month)</option>
              <option value="SIX_MONTHLY">6-Monthly Report</option>
              <option value="YEARLY">Yearly (Financial Year Apr–Mar)</option>
              <option value="FULL_EXCEL_BACKUP">
                Complete Database Workbook (All Sheets)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Client / Vendor Filter
            </label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              disabled={reportType === "FULL_EXCEL_BACKUP"}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:opacity-50"
            >
              <option value="ALL">All Clients</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.legal_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Payment Status
            </label>
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value)}
              disabled={reportType === "FULL_EXCEL_BACKUP"}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:opacity-50"
            >
              <option value="ALL">All Statuses</option>
              <option value="PAID">Paid</option>
              <option value="PENDING">Pending</option>
              <option value="PARTIAL">Partial</option>
              <option value="OVERDUE">Overdue</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={handleExportExcel}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#10B981] rounded-lg hover:bg-emerald-600 shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel (.xlsx)
            </button>
          </div>
        </div>

        {(reportType === "ALL_BILLS" || reportType === "CLIENT_WISE") && (
          <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-100">
            <div className="text-xs text-slate-600 font-medium">
              Optional Date Range:
            </div>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        )}
      </div>

      {/* Section 2: Automatic Backup to Separate Drive / Cloud Folder */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-900">
                Automatic Backup &amp; Separate Storage Location
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically saves both JSON recovery snapshots and binary SQLite (.db) backups in a separate drive or OneDrive/Google Drive folder outside the main database
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={autoBusy}
            onClick={handleRunAutoBackupNow}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${autoBusy ? "animate-spin" : ""}`} />
            Run Backup Now
          </button>
        </div>

        {autoMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{autoMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-6">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Separate Backup Folder Path (External Drive / OneDrive / Local Folder)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={backupDirInput}
                onChange={(e) => setBackupDirInput(e.target.value)}
                placeholder="e.g. D:\\Seturaksh-Backups"
                className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
              {cloudDirSuggestion && (
                <button
                  type="button"
                  onClick={() => setBackupDirInput(cloudDirSuggestion)}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 shrink-0"
                  title="Store automatic backups in your OneDrive folder for cloud sync"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Use OneDrive
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Auto-Backup
            </label>
            <select
              value={enabledInput ? "ON" : "OFF"}
              onChange={(e) => setEnabledInput(e.target.value === "ON")}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ON">Enabled</option>
              <option value="OFF">Paused</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Frequency
            </label>
            <select
              value={intervalInput}
              onChange={(e) => setIntervalInput(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value={1}>Every 1 Hour</option>
              <option value={6}>Every 6 Hours</option>
              <option value={24}>Daily (24 Hours)</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <button
              type="button"
              disabled={autoBusy}
              onClick={handleSaveAutoConfig}
              className="w-full px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
            >
              Save Settings
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div>
            <span className="text-slate-500">Main Database File:</span>{" "}
            <span className="font-mono text-slate-800 break-all">{dbPath || "data/gst_billing.db"}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="text-slate-500">Last Auto-Backup:</span>{" "}
            <span className="font-semibold text-slate-900">
              {backupConfig?.last_backup_at
                ? new Date(backupConfig.last_backup_at).toLocaleString("en-IN")
                : "Not run yet"}
            </span>
          </div>
        </div>

        {snapshots.length > 0 && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
              Saved Snapshots in Separate Backup Vault ({snapshots.length})
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
              {snapshots.slice(0, 12).map((snap) => (
                <div
                  key={snap.filename}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold uppercase ${
                        snap.type === "sqlite"
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {snap.type}
                    </span>
                    <span className="font-mono text-slate-800">
                      {snap.filename}
                    </span>
                    <span className="text-slate-400">
                      {formatBytes(snap.sizeBytes)} •{" "}
                      {new Date(snap.modifiedAt).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/backup?action=download&file=${encodeURIComponent(
                        snap.filename
                      )}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
                    >
                      <Download className="w-3 h-3" /> Download
                    </a>
                    {snap.type === "json" && (
                      <button
                        type="button"
                        disabled={autoBusy}
                        onClick={() => handleRestoreSnapshot(snap.filename)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100"
                      >
                        <RotateCcw className="w-3 h-3" /> Restore
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Section 3: Manual Full Backup Download & Upload Restore */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                <DownloadCloud className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-semibold text-slate-900">
                  Download Full Backup File
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Download 100% of your database (Clients, Tax Invoices, Quotations, Delivery Challans, Payments, Expenses, Items &amp; Company Settings) to save on USB drive or cloud storage.
                </p>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0" />
              <span>
                Data stays safe even if the app closes or you switch computers.
              </span>
            </div>
          </div>

          <a
            href="/api/backup"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 shadow-sm"
          >
            <DownloadCloud className="w-4 h-4" />
            Download Full Backup (.json)
          </a>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-900">
                Restore Backup From File (100% Recovery)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload any previously saved .json backup file to recover all billing records cleanly.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {restoreResult && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{restoreResult}</span>
            </div>
          )}

          <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors">
            <UploadCloud className="w-6 h-6 text-slate-400 mb-1.5" />
            <span className="text-xs font-semibold text-slate-700">
              Choose Full Backup (.json) file
            </span>
            <span className="text-[11px] text-slate-400 mt-0.5">
              Validates integrity before replacing current records
            </span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleBackupFileSelect}
              className="hidden"
            />
          </label>

          {pendingBackup && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Ready to Restore Backup</span>
              </div>
              <div className="text-xs text-amber-800 grid grid-cols-2 gap-1.5">
                <div>Clients: {pendingBackup.data.clients.length}</div>
                <div>Documents: {pendingBackup.data.documents.length}</div>
                <div>Line Items: {pendingBackup.data.document_items.length}</div>
                <div>Payments: {(pendingBackup.data.payments || []).length}</div>
                <div>Master Items: {(pendingBackup.data.items_master || []).length}</div>
                <div>Expenses: {(pendingBackup.data.expenses || []).length}</div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingBackup(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={restoring}
                  onClick={handleConfirmRestore}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50"
                >
                  {restoring ? "Restoring..." : "Confirm & Restore 100% Data"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
