"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlert, X } from "lucide-react";
import {
  ACCESS_DENIED_MSG,
  type AuthSession,
  getAuthHeaders,
  isAdminRestrictedPath,
  SESSION_STORAGE_KEY,
} from "@/lib/rbac";

interface AuthContextValue {
  session: AuthSession | null;
  ready: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isSubAdmin: boolean;
  login: (
    email: string,
    password: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  register: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => Promise<void>;
  notifyAccessDenied: (customMsg?: string) => void;
  authHeaders: () => Record<string, string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [session, setSession] = useState<AuthSession | null>(null);
  const [ready, setReady] = useState(false);
  const [toastMsg, setToastMsg] = useState("");

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AuthSession;
        if (parsed?.email && (parsed.role === "admin" || parsed.role === "subadmin")) {
          setSession(parsed);
        } else {
          localStorage.removeItem(SESSION_STORAGE_KEY);
        }
      }
    } catch {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } finally {
      setReady(true);
    }
  }, []);

  const notifyAccessDenied = useCallback((customMsg?: string) => {
    setToastMsg(customMsg || ACCESS_DENIED_MSG);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(""), 4000);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Protect routes on authentication and role boundaries
  useEffect(() => {
    if (!ready) return;
    const onLoginPage = pathname === "/login";

    if (!session && !onLoginPage) {
      router.replace("/login");
      return;
    }

    if (session && onLoginPage) {
      router.replace("/");
      return;
    }

    if (session && session.role === "subadmin" && isAdminRestrictedPath(pathname)) {
      notifyAccessDenied();
      router.replace("/");
    }
  }, [ready, session, pathname, router, notifyAccessDenied]);

  const persistSession = (user: {
    id: string;
    name: string;
    email: string;
    role: "admin" | "subadmin";
  }) => {
    const next: AuthSession = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      loginAt: new Date().toISOString(),
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    setSession(next);
  };

  const login = async (
    email: string,
    password: string
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", email, password }),
      });
      const json = await res.json();
      if (!res.ok || !json.user) {
        return { ok: false, error: json.error || "Invalid credentials" };
      }
      persistSession(json.user);
      router.replace("/");
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error while signing in." };
    }
  };

  const register = async (
    name: string,
    email: string,
    password: string
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register", name, email, password }),
      });
      const json = await res.json();
      if (!res.ok || !json.user) {
        return { ok: false, error: json.error || "Registration failed" };
      }
      persistSession(json.user);
      router.replace("/");
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error while creating account." };
    }
  };

  const logout = async () => {
    const current = session;
    localStorage.removeItem(SESSION_STORAGE_KEY);
    setSession(null);
    if (current) {
      fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "logout",
          email: current.email,
          name: current.name,
          role: current.role,
        }),
      }).catch(() => {});
    }
    router.replace("/login");
  };

  const authHeaders = useCallback(() => getAuthHeaders(session), [session]);

  const onLoginPage = pathname === "/login";
  const blockedRender =
    !ready ||
    (!session && !onLoginPage) ||
    (session?.role === "subadmin" && isAdminRestrictedPath(pathname));

  return (
    <AuthContext.Provider
      value={{
        session,
        ready,
        isAuthenticated: Boolean(session),
        isAdmin: session?.role === "admin",
        isSubAdmin: session?.role === "subadmin",
        login,
        register,
        logout,
        notifyAccessDenied,
        authHeaders,
      }}
    >
      {/* Global Access Denied / RBAC Toast */}
      {toastMsg && (
        <div
          role="alert"
          className="no-print fixed top-5 right-5 z-[100] flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-950/95 text-white border border-red-500/50 shadow-2xl shadow-red-950/40 backdrop-blur-md text-xs font-semibold animate-in fade-in"
        >
          <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg("")}
            className="p-0.5 rounded hover:bg-white/10 text-slate-400 hover:text-white"
            aria-label="Dismiss alert"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {blockedRender ? (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#050816] text-slate-300 gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
          <div className="text-xs font-medium tracking-wide text-slate-400">
            Verifying portal session...
          </div>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
