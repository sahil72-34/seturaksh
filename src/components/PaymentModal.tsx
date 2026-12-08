"use client";

import React, { useState } from "react";
import { X, IndianRupee, CheckCircle2 } from "lucide-react";
import { formatINR, todayISO } from "@/lib/gst-utils";
import type { BillingDocument, PaymentMode, PaymentStatus } from "@/lib/types";

interface PaymentModalProps {
  doc: BillingDocument;
  onClose: () => void;
  onSaved: () => void;
}

export default function PaymentModal({
  doc,
  onClose,
  onSaved,
}: PaymentModalProps) {
  const [amount, setAmount] = useState<string>(
    doc.balance_due > 0 ? String(doc.balance_due) : "0"
  );
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("NEFT/RTGS");
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [manualStatus, setManualStatus] = useState<PaymentStatus>(
    doc.payment_status
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const numericAmt = parseFloat(amount) || 0;
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: doc.id,
          amount: numericAmt,
          payment_date: paymentDate,
          payment_mode: paymentMode,
          reference_no: referenceNo,
          notes,
          manual_status: numericAmt === 0 ? manualStatus : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to update payment");
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError("Network error while saving payment");
    } finally {
      setSaving(false);
    }
  };

  const numAmt = parseFloat(amount) || 0;
  const newBalance = Math.max(0, doc.balance_due - numAmt);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div>
            <h3 className="font-semibold text-slate-900">
              Record Payment & Status
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {doc.doc_number} • {doc.client_name}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
            <div>
              <div className="text-slate-500">Invoice Total</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {formatINR(doc.grand_total)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Already Paid</div>
              <div className="font-semibold text-[#10B981] mt-0.5">
                {formatINR(doc.amount_paid)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Remaining Due</div>
              <div className="font-semibold text-amber-700 mt-0.5">
                {formatINR(doc.balance_due)}
              </div>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Amount Received (₹)
              </label>
              <div className="relative">
                <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                New balance: <span className="font-semibold">{formatINR(newBalance)}</span>
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Date
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              >
                <option value="NEFT/RTGS">NEFT / RTGS</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reference / UTR / Cheque No
              </label>
              <input
                type="text"
                placeholder="e.g. UTR409281992"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
              />
            </div>
          </div>

          {numAmt === 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Update Payment Status Manually
              </label>
              <select
                value={manualStatus}
                onChange={(e) =>
                  setManualStatus(e.target.value as PaymentStatus)
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="PENDING">Pending</option>
                <option value="PARTIAL">Partial</option>
                <option value="OVERDUE">Overdue</option>
                <option value="PAID">Paid</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Notes
            </label>
            <input
              type="text"
              placeholder="Optional payment remarks"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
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
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? "Saving..." : "Save Payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
