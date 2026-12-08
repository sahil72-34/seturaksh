"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, Search, ShieldCheck, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import type { ActivityLog } from "@/lib/rbac";

export default function ActivityLogsPage() {
  const { isAdmin, authHeaders, notifyAccessDenied } = useAuth();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(
    async (q: string) => {
      if (!isAdmin) return;
      setLoading(true);
      try {
        const res = await fetch(
          `/api/activity-logs?q=${encodeURIComponent(q)}`,
          { headers: authHeaders(), cache: "no-store" }
        );
        if (res.status === 403) {
          notifyAccessDenied();
          return;
        }
        if (res.ok) {
          const j = await res.json();
          setLogs(j.logs || []);
        }
      } finally {
        setLoading(false);
      }
    },
    [isAdmin, authHeaders, notifyAccessDenied]
  );

  useEffect(() => {
    const t = setTimeout(() => loadLogs(search), 200);
    return () => clearTimeout(t);
  }, [search, loadLogs]);

  if (!isAdmin) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-purple-600 dark:text-purple-400" />
            System Activity Logs
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Admin-only security &amp; audit trail for logins, user changes, and deletions
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadLogs(search)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Logs
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by user email, action, or details..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
          />
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Loading activity logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No activity logs recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {l.user_name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {l.user_email}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {l.user_role === "admin" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                          <ShieldCheck className="w-3 h-3" /> ADMIN
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-100 text-cyan-800">
                          SUB-ADMIN
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs font-mono font-semibold text-slate-700 dark:text-slate-200">
                        {l.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-600 dark:text-slate-300">
                      {l.target || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {l.details || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
