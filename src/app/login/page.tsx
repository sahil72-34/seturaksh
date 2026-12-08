"use client";

import React, { useState } from "react";
import {
  Lock,
  Mail,
  User,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  UserCheck,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";

export default function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    const res = await login(email, password);
    setSubmitting(false);
    if (!res.ok) setError(res.error);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    const res = await register(name, email, password);
    setSubmitting(false);
    if (!res.ok) setError(res.error);
  };

  const fillDemoCredentials = (role: "admin" | "subadmin") => {
    setMode("login");
    setError("");
    if (role === "admin") {
      setEmail("admin@portal.com");
      setPassword("Admin@2026");
    } else {
      setEmail("subadmin@portal.com");
      setPassword("Staff@2026");
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 bg-[#050816] text-slate-100 overflow-hidden">
      {/* Dark-Glass / Neon Ambient Glows */}
      <div className="pointer-events-none fixed -top-32 -left-24 w-96 h-96 rounded-full bg-purple-600/20 blur-[120px]" />
      <div className="pointer-events-none fixed -bottom-32 -right-24 w-96 h-96 rounded-full bg-cyan-500/20 blur-[120px]" />
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.06),transparent_60%)]" />

      <div className="relative z-10 w-full max-w-md space-y-5">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/95 p-2 shadow-lg shadow-cyan-500/15 border border-white/20 mx-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/seturaksh-logo.png"
              alt="SETURAKSH Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-white via-cyan-200 to-purple-300 bg-clip-text text-transparent">
            SETURAKSH GST PORTAL
          </h1>
          <p className="text-xs text-slate-400">
            Role-Based Billing, Accounting &amp; Financial Command Center
          </p>
        </div>

        {/* Frosted Dark-Glass Card */}
        <div className="rounded-2xl bg-slate-900/75 backdrop-blur-2xl border border-white/15 shadow-2xl shadow-black/60 p-6 sm:p-7 space-y-5">
          {/* Sign In / Register Switcher */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-950/80 border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                mode === "login"
                  ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md shadow-cyan-500/25"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-all ${
                mode === "register"
                  ? "bg-gradient-to-r from-purple-500 to-indigo-600 text-white shadow-md shadow-purple-500/25"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Register Account
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@portal.com"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-slate-950/70 border border-white/15 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-950/70 border border-white/15 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-white"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-purple-600 hover:opacity-95 text-white text-sm font-semibold shadow-lg shadow-cyan-500/20 disabled:opacity-50 transition-all"
              >
                <span>{submitting ? "Signing In..." : "Sign In to Dashboard"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your Full Name"
                    className="w-full pl-10 pr-3.5 py-2 text-sm bg-slate-950/70 border border-white/15 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@company.com"
                    className="w-full pl-10 pr-3.5 py-2 text-sm bg-slate-950/70 border border-white/15 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 chars"
                    className="w-full px-3 py-2 text-sm bg-slate-950/70 border border-white/15 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password"
                    className="w-full px-3 py-2 text-sm bg-slate-950/70 border border-white/15 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-400/40 focus:border-purple-400"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-[11px] text-cyan-200 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>
                  New sign-ups automatically receive the{" "}
                  <strong>SUB-ADMIN (Limited Access)</strong> role unless upgraded by Admin.
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-purple-500 via-indigo-600 to-cyan-500 hover:opacity-95 text-white text-sm font-semibold shadow-lg shadow-purple-500/20 disabled:opacity-50 transition-all"
              >
                <span>{submitting ? "Creating Account..." : "Register & Enter Portal"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          {/* Demo Login Credentials & One-Click Demo Fill Bar */}
          <div className="pt-4 border-t border-white/10 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1 font-medium">
                <Sparkles className="w-3 h-3 text-cyan-400" />
                Demo Login &amp; Password
              </span>
              <span className="text-[10px] text-slate-500">
                Remove before production
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-2.5 space-y-2">
                <div className="text-[10.5px] leading-relaxed text-amber-100">
                  <div className="font-bold text-amber-300 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Admin Demo
                  </div>
                  <div className="font-mono text-[10px] text-slate-200 mt-0.5">
                    admin@portal.com
                  </div>
                  <div className="font-mono text-[10px] text-amber-200">
                    Pass: Admin@2026
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => fillDemoCredentials("admin")}
                    className="flex-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-500/20 border border-amber-400/40 text-amber-200 hover:bg-amber-500/30 transition-colors"
                  >
                    Fill Admin
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={async () => {
                      fillDemoCredentials("admin");
                      setSubmitting(true);
                      const res = await login("admin@portal.com", "Admin@2026");
                      setSubmitting(false);
                      if (!res.ok) setError(res.error);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:opacity-50 transition-colors"
                  >
                    Login
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/30 p-2.5 space-y-2">
                <div className="text-[10.5px] leading-relaxed text-cyan-100">
                  <div className="font-bold text-cyan-300 flex items-center gap-1">
                    <User className="w-3.5 h-3.5" />
                    Sub-Admin Demo
                  </div>
                  <div className="font-mono text-[10px] text-slate-200 mt-0.5">
                    subadmin@portal.com
                  </div>
                  <div className="font-mono text-[10px] text-cyan-200">
                    Pass: Staff@2026
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => fillDemoCredentials("subadmin")}
                    className="flex-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 transition-colors"
                  >
                    Fill Sub-Admin
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={async () => {
                      fillDemoCredentials("subadmin");
                      setSubmitting(true);
                      const res = await login("subadmin@portal.com", "Staff@2026");
                      setSubmitting(false);
                      if (!res.ok) setError(res.error);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-cyan-400 text-slate-950 hover:bg-cyan-300 disabled:opacity-50 transition-colors"
                  >
                    Login
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
