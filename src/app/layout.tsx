import React, { Suspense } from "react";
import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import AppShell from "@/components/AppShell";

export const metadata: Metadata = {
  title: "SETURAKSH SUSTAINABLE EngiSafe Private Limited — GST Billing & Accounting",
  description:
    "SETURAKSH SUSTAINABLE EngiSafe Private Limited — Tally-ready GST Billing, Tax Invoices, Quotations, Delivery Challans, Bank Reconciliation & Backup Suite",
  icons: {
    icon: "/seturaksh-logo.png",
    apple: "/seturaksh-logo.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Suspense fallback={<div className="min-h-screen bg-[#050816]" />}>
          <AuthProvider>
            <AppShell>{children}</AppShell>
          </AuthProvider>
        </Suspense>
      </body>
    </html>
  );
}
