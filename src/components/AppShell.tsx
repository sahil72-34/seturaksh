"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  FileSpreadsheet,
  Truck,
  Files,
  Users,
  Landmark,
  DownloadCloud,
  Settings,
  Menu,
  X,
  IndianRupee,
  Plus,
  ShieldCheck,
  Search,
  Sun,
  Moon,
  Package,
  ReceiptIndianRupee,
  FileMinus2,
  ArrowRight,
  Sparkles,
  LogOut,
  UserCog,
  Activity,
} from "lucide-react";
import { formatINR } from "@/lib/gst-utils";
import AiChatWidget from "./AiChatWidget";
import { useAuth } from "./AuthProvider";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  matchType?: string;
  adminOnly?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface SearchResults {
  documents: {
    id: string;
    doc_type: string;
    doc_number: string;
    client_name: string;
    client_gstin: string;
    grand_total: number;
  }[];
  clients: {
    id: string;
    legal_name: string;
    gstin: string;
    city: string;
    state: string;
  }[];
  items: {
    id: string;
    name: string;
    hsn_sac: string;
    rate: number;
    gst_rate: number;
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Overview",
    items: [{ label: "Dashboard", href: "/", icon: LayoutDashboard }],
  },
  {
    title: "Billing & Documents",
    items: [
      {
        label: "Tax Invoices",
        href: "/documents?type=TAX_INVOICE",
        icon: FileText,
        matchType: "TAX_INVOICE",
      },
      {
        label: "Quotations",
        href: "/documents?type=QUOTATION",
        icon: FileSpreadsheet,
        matchType: "QUOTATION",
      },
      {
        label: "Delivery Challans",
        href: "/documents?type=DELIVERY_CHALLAN",
        icon: Truck,
        matchType: "DELIVERY_CHALLAN",
      },
      {
        label: "Credit Notes",
        href: "/documents?type=CREDIT_NOTE",
        icon: FileMinus2,
        matchType: "CREDIT_NOTE",
      },
      { label: "All Bills", href: "/documents", icon: Files, matchType: "ALL" },
    ],
  },
  {
    title: "Accounting & Tools",
    items: [
      { label: "Items & Inventory", href: "/items", icon: Package },
      { label: "Clients & Ledgers", href: "/clients", icon: Users },
      { label: "Expenses", href: "/expenses", icon: ReceiptIndianRupee },
      { label: "Bank Reconciliation", href: "/reconciliation", icon: Landmark },
      { label: "Reports & Backup", href: "/reports-backup", icon: DownloadCloud },
      { label: "Company Settings", href: "/settings", icon: Settings, adminOnly: true },
    ],
  },
  {
    title: "Administration",
    items: [
      { label: "Manage Sub-Admins", href: "/users", icon: UserCog, adminOnly: true },
      { label: "Activity Logs", href: "/activity-logs", icon: Activity, adminOnly: true },
    ],
  },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { session, isAdmin, logout } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  // Global Quick Search (Ctrl+K)
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResults>({
    documents: [],
    clients: [],
    items: [],
  });
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  const isPrintPage = pathname?.endsWith("/print");
  const isLoginPage = pathname === "/login";

  useEffect(() => {
    if (isPrintPage) {
      document.documentElement.classList.remove("dark");
      return;
    }
    const saved = localStorage.getItem("vyaparbooks-theme");
    const isDark = saved === "dark";
    setDarkMode(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, [isPrintPage]);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    localStorage.setItem("vyaparbooks-theme", next ? "dark" : "light");
    document.documentElement.classList.toggle("dark", next);
  };

  // Ctrl+K / Cmd+K global shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Close search dropdown on outside click
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  // Debounced search fetch
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults({ documents: [], clients: [], items: [] });
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const json = await res.json();
          setSearchResults({
            documents: json.documents || [],
            clients: json.clients || [],
            items: json.items || [],
          });
        }
      } finally {
        setSearching(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  if (isLoginPage) {
    return <>{children}</>;
  }

  if (isPrintPage) {
    return <div className="min-h-screen bg-white text-black">{children}</div>;
  }

  const currentTypeParam = searchParams?.get("type");

  const isActive = (item: NavItem) => {
    if (item.href === "/") return pathname === "/";
    if (item.matchType && pathname === "/documents") {
      if (item.matchType === "ALL") return !currentTypeParam;
      return currentTypeParam === item.matchType;
    }
    const base = item.href.split("?")[0];
    if (base === "/documents") return false;
    return pathname?.startsWith(base);
  };

  const navigateSearchResult = (href: string) => {
    setSearchOpen(false);
    setSearchQuery("");
    router.push(href);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      if (searchResults.documents.length > 0) {
        e.preventDefault();
        navigateSearchResult(`/documents/${searchResults.documents[0].id}`);
      } else if (searchResults.clients.length > 0) {
        e.preventDefault();
        navigateSearchResult(`/clients/${searchResults.clients[0].id}`);
      } else if (searchResults.items.length > 0) {
        e.preventDefault();
        navigateSearchResult("/items");
      }
    }
  };

  const hasAnyResults =
    searchResults.documents.length > 0 ||
    searchResults.clients.length > 0 ||
    searchResults.items.length > 0;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-slate-100">
      {/* Backdrop for mobile */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Deep Navy Sidebar — fixed 250px width with safe padding */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[250px] min-w-[250px] shrink-0 bg-[#0F172A] text-slate-200 flex flex-col border-r border-slate-800/90 transition-transform duration-200 no-print ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800/80 shrink-0">
          <Link href="/" className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shadow-md shadow-blue-950/50 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/seturaksh-logo.png"
                alt="SETURAKSH Logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-white text-sm tracking-wide truncate">
                SETURAKSH
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                Sustainable EngiSafe Pvt. Ltd.
              </div>
            </div>
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-4 pb-1 shrink-0">
          <Link
            href="/documents/new?type=TAX_INVOICE"
            onClick={() => setMobileOpen(false)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#2563EB] hover:bg-blue-600 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Quick Create Invoice</span>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-3 space-y-5">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.adminOnly || isAdmin
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.title}>
                <div className="px-2 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.title}
                </div>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item);
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-all ${
                        active
                          ? "bg-slate-800 text-white shadow-sm ring-1 ring-slate-700/70"
                          : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
                      }`}
                    >
                      <span
                        className={`w-1 h-4 rounded-full shrink-0 transition-colors ${
                          active
                            ? "bg-[#2563EB]"
                            : "bg-transparent group-hover:bg-slate-600"
                        }`}
                      />
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active
                            ? "text-blue-400"
                            : "text-slate-400 group-hover:text-slate-200"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-3.5 mx-4 mb-4 rounded-xl bg-slate-800/70 border border-slate-700/70 text-xs shrink-0">
          <div className="flex items-center gap-2 font-semibold text-slate-100">
            <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
            <span className="truncate">Local SQLite Vault</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400 leading-relaxed">
            Auto-saved locally •{" "}
            <Link
              href="/reports-backup"
              className="text-blue-400 hover:underline font-medium"
            >
              Backup Data
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Content Area with Sticky Frosted Glass Top Header */}
      <div className="flex-1 min-w-0 flex flex-col bg-[radial-gradient(ellipse_at_top_right,_rgba(37,99,235,0.08),_transparent_48%),radial-gradient(ellipse_at_bottom_left,_rgba(16,185,129,0.07),_transparent_52%)] dark:bg-[radial-gradient(ellipse_at_top_right,_rgba(37,99,235,0.16),_transparent_50%),radial-gradient(ellipse_at_bottom_left,_rgba(16,185,129,0.1),_transparent_52%)]">
        <header className="sticky top-0 z-20 h-16 bg-white/75 dark:bg-slate-900/75 backdrop-blur-xl border-b border-white/60 dark:border-slate-800/80 shadow-xs px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Global Quick Search Bar (Ctrl+K) */}
            <div
              ref={searchContainerRef}
              className="relative flex-1 max-w-xl"
            >
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Quick search invoice #, client name, GSTIN, or item..."
                  className="w-full pl-9 pr-16 py-2 text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
                <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded absolute right-2.5 pointer-events-none">
                  Ctrl+K
                </kbd>
              </div>

              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50 max-h-[420px] overflow-y-auto">
                  {searching ? (
                    <div className="p-4 text-xs text-slate-400 text-center">
                      Searching bills, clients &amp; items...
                    </div>
                  ) : !hasAnyResults ? (
                    <div className="p-4 text-xs text-slate-400 text-center">
                      No matches found for &quot;{searchQuery}&quot;
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {searchResults.documents.length > 0 && (
                        <div className="p-2">
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Bills &amp; Documents
                          </div>
                          {searchResults.documents.map((doc) => (
                            <button
                              key={doc.id}
                              type="button"
                              onClick={() =>
                                navigateSearchResult(`/documents/${doc.id}`)
                              }
                              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                                  <span>{doc.doc_number}</span>
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                    {doc.doc_type.replace("_", " ")}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {doc.client_name}
                                  {doc.client_gstin ? ` • ${doc.client_gstin}` : ""}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0 pl-3">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {formatINR(doc.grand_total)}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.clients.length > 0 && (
                        <div className="p-2">
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Clients
                          </div>
                          {searchResults.clients.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() =>
                                navigateSearchResult(`/clients/${c.id}`)
                              }
                              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {c.legal_name}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {c.gstin || "Unregistered"} • {c.city}, {c.state}
                                </div>
                              </div>
                              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.items.length > 0 && (
                        <div className="p-2">
                          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Product / Service Master
                          </div>
                          {searchResults.items.map((it) => (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => navigateSearchResult("/items")}
                              className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {it.name}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  HSN: {it.hsn_sac || "—"} • GST {it.gst_rate}%
                                </div>
                              </div>
                              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                {formatINR(it.rate)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Header Controls: Ask AI + Dark Mode + User Role Badge + Logout */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAiOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-gradient-to-r from-[#0F172A] to-[#2563EB] text-white text-xs font-semibold shadow-sm hover:opacity-95 transition-opacity"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
              <span className="hidden sm:inline">Ask AI</span>
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </button>

            {session && (
              <div className="flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-700">
                <div className="hidden md:flex flex-col items-end leading-tight">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white truncate max-w-[140px]">
                    {session.name}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                    {session.email}
                  </span>
                </div>

                {session.role === "admin" ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-gradient-to-r from-amber-500/20 via-purple-500/25 to-purple-600/25 text-amber-700 dark:text-amber-300 border border-amber-400/50 dark:border-purple-400/50 shadow-xs whitespace-nowrap">
                    ADMIN (Full Access)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-gradient-to-r from-cyan-500/20 to-blue-600/20 text-cyan-700 dark:text-cyan-300 border border-cyan-400/50 shadow-xs whitespace-nowrap">
                    SUB-ADMIN (Limited Access)
                  </span>
                )}

                <button
                  type="button"
                  onClick={logout}
                  title="Logout"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/50 dark:hover:bg-red-900/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60 text-xs font-semibold transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 min-w-0">
          <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
        </main>
      </div>

      <AiChatWidget open={aiOpen} onOpenChange={setAiOpen} />
    </div>
  );
}
