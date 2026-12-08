"use client";

import React, { useState, useEffect } from "react";
import { X, MessageCircle, Copy, Check, ExternalLink } from "lucide-react";
import { formatDateIN, formatINR } from "@/lib/gst-utils";
import type { BillingDocument } from "@/lib/types";

type ReminderDoc = BillingDocument & { client_phone?: string };

interface WhatsAppReminderModalProps {
  docs: ReminderDoc[];
  initialDocId?: string;
  companyName?: string;
  upiId?: string;
  onClose: () => void;
}

function normalizeWhatsAppPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `91${digits.slice(1)}`;
  return digits;
}

function buildReminderMessage(
  doc: ReminderDoc,
  companyName: string,
  upiId: string
): string {
  const dueText = doc.due_date ? ` (Due Date: ${formatDateIN(doc.due_date)})` : "";
  const upiText = upiId ? `\nUPI ID for instant payment: ${upiId}` : "";
  return `Hello ${doc.client_name},\n\nThis is a gentle payment reminder from ${companyName} regarding Invoice *${doc.doc_number}* dated ${formatDateIN(doc.doc_date)}${dueText}.\n\nPending Amount: *${formatINR(doc.balance_due)}*${upiText}\n\nKindly arrange the payment at your earliest convenience and share the UTR/reference.\n\nThank you,\n${companyName}`;
}

export default function WhatsAppReminderModal({
  docs,
  initialDocId,
  companyName = "VyaparBooks GST",
  upiId = "",
  onClose,
}: WhatsAppReminderModalProps) {
  const unpaidDocs = docs.filter(
    (d) => d.doc_type === "TAX_INVOICE" && d.balance_due > 0.01
  );
  const [selectedId, setSelectedId] = useState(
    initialDocId || unpaidDocs[0]?.id || ""
  );
  const activeDoc =
    unpaidDocs.find((d) => d.id === selectedId) || unpaidDocs[0] || null;

  const [phone, setPhone] = useState(activeDoc?.client_phone || "");
  const [message, setMessage] = useState(
    activeDoc ? buildReminderMessage(activeDoc, companyName, upiId) : ""
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!activeDoc) return;
    setPhone(activeDoc.client_phone || "");
    setMessage(buildReminderMessage(activeDoc, companyName, upiId));
  }, [selectedId, activeDoc, companyName, upiId]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleOpenWhatsApp = () => {
    const cleanPhone = normalizeWhatsAppPhone(phone);
    const encoded = encodeURIComponent(message);
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#10B981] text-white flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                WhatsApp Payment Reminder
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                1-click pre-filled follow-up for overdue &amp; pending invoices
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!activeDoc ? (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              All invoices are paid! There are no pending balances to follow up on.
            </div>
          ) : (
            <>
              {unpaidDocs.length > 1 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Select Unpaid / Overdue Invoice
                  </label>
                  <select
                    value={activeDoc.id}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {unpaidDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.doc_number} — {d.client_name} (Due:{" "}
                        {formatINR(d.balance_due)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Invoice</div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {activeDoc.doc_number}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Client</div>
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {activeDoc.client_name}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Due Amount</div>
                  <div className="font-bold text-red-600 dark:text-red-400">
                    {formatINR(activeDoc.balance_due)}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Client WhatsApp / Mobile Number
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reminder Message
                </label>
                <textarea
                  rows={6}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#10B981]" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy Text
                    </>
                  )}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenWhatsApp}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#10B981] rounded-lg hover:bg-emerald-600 shadow-sm"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Send on WhatsApp
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
