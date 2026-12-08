"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import DocumentEditor from "@/components/DocumentEditor";
import type { DocumentType } from "@/lib/types";

function NewDocumentInner() {
  const sp = useSearchParams();
  const rawType = sp.get("type") || "TAX_INVOICE";
  const docType: DocumentType = [
    "QUOTATION",
    "TAX_INVOICE",
    "DELIVERY_CHALLAN",
    "CREDIT_NOTE",
  ].includes(rawType)
    ? (rawType as DocumentType)
    : "TAX_INVOICE";
  const clientId = sp.get("client_id") || "";

  return (
    <DocumentEditor
      mode="create"
      initialType={docType}
      initialClientId={clientId}
    />
  );
}

export default function NewDocumentPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-slate-500">Loading editor...</div>}>
      <NewDocumentInner />
    </Suspense>
  );
}
