"use client";

import React, { useEffect, useState } from "react";
import { Save, Building2, Landmark, Upload, CheckCircle2 } from "lucide-react";
import { INDIAN_STATES } from "@/lib/indian-states";
import type { CompanySettings } from "@/lib/types";
import { useAuth } from "@/components/AuthProvider";

export default function SettingsPage() {
  const { isAdmin, authHeaders, notifyAccessDenied } = useAuth();
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setSettings(j.settings || null))
      .finally(() => setLoading(false));
  }, []);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSettings({ ...settings, logo_url: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    if (!isAdmin) {
      notifyAccessDenied();
      return;
    }
    setSaving(true);
    setSavedMsg("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(settings),
      });
      if (res.status === 403) {
        notifyAccessDenied();
        return;
      }
      if (res.ok) {
        const j = await res.json();
        setSettings(j.settings);
        setSavedMsg("Company profile & Tally print settings saved!");
      }
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) return null;

  if (loading || !settings) {
    return <div className="py-12 text-center text-slate-500">Loading settings...</div>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Company Profile &amp; Tally Settings
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Logo, GSTIN, Origin State (determines CGST+SGST vs IGST), Bank Details, UPI &amp; Terms
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 shadow-sm disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* Business Identity & Logo */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm border-b border-slate-100 pb-3">
          <Building2 className="w-4 h-4 text-[#2563EB]" />
          Company Identity &amp; GST Registration
        </div>

        <div className="flex flex-wrap items-center gap-4 pb-2">
          {settings.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={settings.logo_url}
              alt="Logo"
              className="w-16 h-16 object-contain rounded-lg border border-slate-200 p-1"
            />
          ) : (
            <div className="w-16 h-16 rounded-lg bg-[#0F172A] text-white flex items-center justify-center font-bold text-xl">
              {settings.company_name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="space-y-1">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload Company Logo
              <input
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </label>
            {settings.logo_url && (
              <button
                type="button"
                onClick={() => setSettings({ ...settings, logo_url: "" })}
                className="block text-[11px] text-red-600 hover:underline"
              >
                Remove logo
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Display Company Name *
            </label>
            <input
              type="text"
              required
              value={settings.company_name}
              onChange={(e) =>
                setSettings({ ...settings, company_name: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Legal Entity Name
            </label>
            <input
              type="text"
              value={settings.legal_name}
              onChange={(e) =>
                setSettings({ ...settings, legal_name: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Company GSTIN *
            </label>
            <input
              type="text"
              maxLength={15}
              required
              value={settings.gstin}
              onChange={(e) =>
                setSettings({ ...settings, gstin: e.target.value.toUpperCase() })
              }
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              PAN
            </label>
            <input
              type="text"
              maxLength={10}
              value={settings.pan}
              onChange={(e) =>
                setSettings({ ...settings, pan: e.target.value.toUpperCase() })
              }
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Registered Address
            </label>
            <input
              type="text"
              value={settings.address}
              onChange={(e) =>
                setSettings({ ...settings, address: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Home State (Tax Origin)
            </label>
            <select
              value={settings.state}
              onChange={(e) => {
                const st = INDIAN_STATES.find((s) => s.name === e.target.value);
                setSettings({
                  ...settings,
                  state: e.target.value,
                  state_code: st?.code || settings.state_code,
                });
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                City
              </label>
              <input
                type="text"
                value={settings.city}
                onChange={(e) =>
                  setSettings({ ...settings, city: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pincode
              </label>
              <input
                type="text"
                value={settings.pincode}
                onChange={(e) =>
                  setSettings({ ...settings, pincode: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Phone
            </label>
            <input
              type="text"
              value={settings.phone}
              onChange={(e) =>
                setSettings({ ...settings, phone: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Email
            </label>
            <input
              type="email"
              value={settings.email}
              onChange={(e) =>
                setSettings({ ...settings, email: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Bank Details & UPI QR */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm border-b border-slate-100 pb-3">
          <Landmark className="w-4 h-4 text-[#2563EB]" />
          Bank Details, UPI QR &amp; Document Defaults
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Bank Name
            </label>
            <input
              type="text"
              value={settings.bank_name}
              onChange={(e) =>
                setSettings({ ...settings, bank_name: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Account Number
            </label>
            <input
              type="text"
              value={settings.account_number}
              onChange={(e) =>
                setSettings({ ...settings, account_number: e.target.value })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              IFSC Code
            </label>
            <input
              type="text"
              value={settings.ifsc_code}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  ifsc_code: e.target.value.toUpperCase(),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Branch Name
            </label>
            <input
              type="text"
              value={settings.branch_name}
              onChange={(e) =>
                setSettings({ ...settings, branch_name: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              UPI ID (Generates QR on Invoices)
            </label>
            <input
              type="text"
              placeholder="business@hdfcbank"
              value={settings.upi_id}
              onChange={(e) =>
                setSettings({ ...settings, upi_id: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Signatory Title
            </label>
            <input
              type="text"
              value={settings.signatory_name}
              onChange={(e) =>
                setSettings({ ...settings, signatory_name: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Invoice Prefix
            </label>
            <input
              type="text"
              value={settings.invoice_prefix}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  invoice_prefix: e.target.value.toUpperCase(),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Quotation Prefix
            </label>
            <input
              type="text"
              value={settings.quotation_prefix}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  quotation_prefix: e.target.value.toUpperCase(),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Challan Prefix
            </label>
            <input
              type="text"
              value={settings.challan_prefix}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  challan_prefix: e.target.value.toUpperCase(),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Credit Note Prefix
            </label>
            <input
              type="text"
              value={settings.credit_note_prefix || "CN"}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  credit_note_prefix: e.target.value.toUpperCase(),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Default Terms &amp; Conditions
          </label>
          <textarea
            rows={4}
            value={settings.terms_and_conditions}
            onChange={(e) =>
              setSettings({ ...settings, terms_and_conditions: e.target.value })
            }
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>
    </form>
  );
}
