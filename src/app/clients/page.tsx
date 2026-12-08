"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  Plus,
  Search,
  Building2,
  MapPin,
  Phone,
  Pencil,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import { formatINR } from "@/lib/gst-utils";
import type { Client } from "@/lib/types";
import ClientFormModal from "@/components/ClientFormModal";

interface ClientWithStats extends Client {
  total_billed: number;
  total_paid: number;
  pending_balance: number;
  total_documents: number;
}

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientWithStats[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [companyStateCode, setCompanyStateCode] = useState("27");

  const loadClients = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const [cliRes, setRes] = await Promise.all([
        fetch(`/api/clients?q=${encodeURIComponent(q)}`, { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
      ]);
      if (cliRes.ok) {
        const json = await cliRes.json();
        setClients(json.clients || []);
      }
      if (setRes.ok) {
        const sJson = await setRes.json();
        if (sJson.settings?.state_code) {
          setCompanyStateCode(sJson.settings.state_code);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadClients(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, loadClients]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Client Master & GST Directory
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Search clients, verify 15-digit GSTINs, and inspect complete payment ledgers
          </p>
        </div>

        <button
          onClick={() => {
            setEditingClient(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-blue-700 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Add Client
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by client name, GSTIN, city, or phone..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Client Cards / Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Client / Legal Name</th>
                <th className="px-4 py-3 font-semibold">GSTIN & Tax Rule</th>
                <th className="px-4 py-3 font-semibold">Location</th>
                <th className="px-4 py-3 font-semibold text-right">Billed</th>
                <th className="px-4 py-3 font-semibold text-right">Received</th>
                <th className="px-4 py-3 font-semibold text-right">Pending</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Loading clients...
                  </td>
                </tr>
              ) : clients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No clients found.
                  </td>
                </tr>
              ) : (
                clients.map((c) => {
                  const isInter = c.state_code !== companyStateCode;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/clients/${c.id}`}
                          className="font-semibold text-slate-900 hover:text-[#2563EB] flex items-center gap-1.5"
                        >
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{c.legal_name}</span>
                        </Link>
                        {c.trade_name && c.trade_name !== c.legal_name && (
                          <div className="text-xs text-slate-500 ml-5">
                            Trade: {c.trade_name}
                          </div>
                        )}
                        {c.phone && (
                          <div className="text-xs text-slate-400 ml-5 flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3" /> {c.phone}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 font-mono text-xs text-slate-800">
                          <span>{c.gstin || "Unregistered"}</span>
                          {c.gst_verified === 1 && (
                            <CheckCircle2
                              className="w-3.5 h-3.5 text-[#10B981]"
                              aria-label="Verified GSTIN"
                            />
                          )}
                        </div>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                            isInter
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {isInter ? "IGST (Inter-State)" : "CGST+SGST (Intra-State)"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>
                            {c.city ? `${c.city}, ` : ""}
                            {c.state} ({c.state_code})
                          </span>
                        </div>
                        {c.pincode && (
                          <div className="text-slate-400 ml-4">PIN: {c.pincode}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium text-slate-900 whitespace-nowrap">
                        {formatINR(c.total_billed)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium text-[#047857] whitespace-nowrap">
                        {formatINR(c.total_paid)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-amber-700 whitespace-nowrap">
                        {formatINR(c.pending_balance)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/clients/${c.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#2563EB] bg-blue-50 rounded-lg hover:bg-blue-100"
                          >
                            Ledger <ExternalLink className="w-3 h-3" />
                          </Link>
                          <button
                            onClick={() => {
                              setEditingClient(c);
                              setModalOpen(true);
                            }}
                            title="Edit Client"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <ClientFormModal
          initialClient={editingClient}
          companyStateCode={companyStateCode}
          onClose={() => setModalOpen(false)}
          onSaved={() => loadClients(search)}
        />
      )}
    </div>
  );
}
