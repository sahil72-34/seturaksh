import React from "react";
import type { DocumentType, PaymentStatus } from "@/lib/types";

export function StatusBadge({ status }: { status: PaymentStatus }) {
  switch (status) {
    case "PAID":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          <span className="w-1.5 h-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100" />
          Paid
        </span>
      );
    case "PARTIAL":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-300">
          <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 dark:bg-zinc-400" />
          Partial
        </span>
      );
    case "PENDING":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
          <span className="w-1.5 h-1.5 rounded-full border border-zinc-500 dark:border-zinc-400" />
          Pending
        </span>
      );
    case "OVERDUE":
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-black dark:text-white underline underline-offset-4">
          <span className="w-1.5 h-1.5 rounded-full bg-black dark:bg-white" />
          Overdue
        </span>
      );
    default:
      return (
        <span className="text-xs font-normal text-zinc-400 dark:text-zinc-500">
          —
        </span>
      );
  }
}

export function DocTypeBadge({ type }: { type: DocumentType }) {
  switch (type) {
    case "TAX_INVOICE":
      return (
        <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
          Tax Invoice
        </span>
      );
    case "QUOTATION":
      return (
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
          Quotation
        </span>
      );
    case "DELIVERY_CHALLAN":
      return (
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
          Delivery Challan
        </span>
      );
    case "CREDIT_NOTE":
      return (
        <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          Credit Note
        </span>
      );
  }
}
