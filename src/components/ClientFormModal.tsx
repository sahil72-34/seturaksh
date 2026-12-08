"use client";

import React, { useState } from "react";
import { X, Sparkles, CheckCircle2, Loader2, AlertCircle } from "lucide-react";
import { INDIAN_STATES } from "@/lib/indian-states";
import type { Client } from "@/lib/types";

interface ClientFormModalProps {
  initialClient?: Client | null;
  companyStateCode?: string;
  onClose: () => void;
  onSaved: (client: Client) => void;
}

export default function ClientFormModal({
  initialClient,
  companyStateCode = "27",
  onClose,
  onSaved,
}: ClientFormModalProps) {
  const isEdit = Boolean(initialClient?.id);
  const [gstin, setGstin] = useState(initialClient?.gstin || "");
  const [legalName, setLegalName] = useState(initialClient?.legal_name || "");
  const [tradeName, setTradeName] = useState(initialClient?.trade_name || "");
  const [billingAddress, setBillingAddress] = useState(
    initialClient?.billing_address || ""
  );
  const [shippingAddress, setShippingAddress] = useState(
    initialClient?.shipping_address || ""
  );
  const [city, setCity] = useState(initialClient?.city || "");
  const [state, setState] = useState(initialClient?.state || "Maharashtra");
  const [stateCode, setStateCode] = useState(
    initialClient?.state_code || "27"
  );
  const [pincode, setPincode] = useState(initialClient?.pincode || "");
  const [contactPerson, setContactPerson] = useState(
    initialClient?.contact_person || ""
  );
  const [phone, setPhone] = useState(initialClient?.phone || "");
  const [email, setEmail] = useState(initialClient?.email || "");
  const [notes, setNotes] = useState(initialClient?.notes || "");
  const [gstVerified, setGstVerified] = useState(
    Boolean(initialClient?.gst_verified)
  );

  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupMessage, setLookupMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleGstinFetch = async (val: string) => {
    const clean = val.trim().toUpperCase();
    setGstin(clean);
    setLookupMessage("");
    setError("");

    if (clean.length !== 15) {
      setGstVerified(false);
      return;
    }

    setLookupLoading(true);
    try {
      const res = await fetch(`/api/gstin/${encodeURIComponent(clean)}`);
      const json = await res.json();
      if (!res.ok || !json.valid) {
        setGstVerified(false);
        setLookupMessage(json.error || "Invalid GSTIN");
        return;
      }
      const d = json.data;
      setLegalName(d.legal_name || legalName);
      setTradeName(d.trade_name || d.legal_name || tradeName);
      setBillingAddress(d.billing_address || billingAddress);
      if (!shippingAddress || shippingAddress === billingAddress) {
        setShippingAddress(d.billing_address || "");
      }
      setCity(d.city || city);
      setState(d.state || state);
      setStateCode(d.state_code || stateCode);
      setPincode(d.pincode || pincode);
      setGstVerified(true);
      setLookupMessage(
        `Autofilled via ${
          d.source === "live_api"
            ? "Live GST Portal"
            : d.source === "mock_registry"
            ? "GST Registry"
            : "GSTIN Decoder"
        } (${d.state})`
      );
    } catch {
      setLookupMessage("Could not verify GSTIN automatically");
    } finally {
      setLookupLoading(false);
    }
  };

  const handleStateChange = (newStateName: string) => {
    setState(newStateName);
    const found = INDIAN_STATES.find((s) => s.name === newStateName);
    if (found) setStateCode(found.code);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!legalName.trim()) {
      setError("Legal Name is required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const url = isEdit ? `/api/clients/${initialClient!.id}` : "/api/clients";
      const method = isEdit ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gstin,
          legal_name: legalName,
          trade_name: tradeName,
          billing_address: billingAddress,
          shipping_address: shippingAddress || billingAddress,
          city,
          state,
          state_code: stateCode,
          pincode,
          contact_person: contactPerson,
          phone,
          email,
          gst_verified: gstVerified,
          notes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to save client");
        return;
      }
      onSaved(json.client);
      onClose();
    } catch {
      setError("Network error while saving client");
    } finally {
      setSaving(false);
    }
  };

  const isInterState = stateCode !== companyStateCode;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl my-8 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="font-semibold text-slate-900">
              {isEdit ? "Edit Client Profile" : "Add New Client (GSTIN Autofill)"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter a 15-digit GSTIN to auto-populate legal name, address & tax type
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* GSTIN Auto-Fetch Box */}
          <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200/80 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-800">
                15-Digit GSTIN
              </label>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  isInterState
                    ? "bg-amber-100 text-amber-800"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {isInterState
                  ? "Inter-State → IGST"
                  : "Intra-State → CGST + SGST"}
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={15}
                placeholder="e.g. 24AAACS4421E1Z7 or 29AABCH5542D1Z8"
                value={gstin}
                onChange={(e) => handleGstinFetch(e.target.value)}
                className="flex-1 px-3 py-2 text-sm uppercase font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
              <button
                type="button"
                onClick={() => handleGstinFetch(gstin)}
                disabled={lookupLoading || gstin.length !== 15}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {lookupLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Fetch Details
              </button>
            </div>

            {lookupMessage && (
              <div
                className={`flex items-center gap-1.5 text-xs ${
                  gstVerified ? "text-emerald-700" : "text-amber-700"
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{lookupMessage}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                GST Holder Legal Name *
              </label>
              <input
                type="text"
                required
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Registered Legal Name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Business / Trade Name
              </label>
              <input
                type="text"
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                placeholder="Trade Name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Registered / Billing Address
              </label>
              <textarea
                rows={2}
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
                placeholder="Street, Industrial Area, Building"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">
                  Shipping Address (Edit if different)
                </label>
                <button
                  type="button"
                  onClick={() => setShippingAddress(billingAddress)}
                  className="text-[11px] font-medium text-[#2563EB] hover:underline"
                >
                  Copy Billing Address
                </button>
              </div>
              <textarea
                rows={2}
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                placeholder="Leave blank to use billing address"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                State *
              </label>
              <select
                value={state}
                onChange={(e) => handleStateChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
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
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Pincode
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="400001"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contact Person
              </label>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="accounts@client.in"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Payment terms or internal notes"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : isEdit ? "Update Client" : "Save Client"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
