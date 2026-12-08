import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { rejectIfSubAdmin } from "@/lib/rbac-db";
import { round2 } from "@/lib/gst-utils";

export const dynamic = "force-dynamic";

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getDb();
    const { id } = await context.params;
    const body = await req.json();
    const description = String(body.description || "").trim();
    const amount = round2(Number(body.amount) || 0);
    if (!description || amount <= 0) {
      return NextResponse.json(
        { error: "Description and positive amount are required" },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE expenses SET
        expense_date = ?, category = ?, vendor_name = ?, description = ?,
        amount = ?, gst_amount = ?, payment_mode = ?, reference_no = ?, notes = ?, updated_at = ?
      WHERE id = ?`
    ).run(
      String(body.expense_date || "").trim(),
      String(body.category || "Other").trim(),
      String(body.vendor_name || "").trim(),
      description,
      amount,
      round2(Number(body.gst_amount) || 0),
      String(body.payment_mode || "Bank Transfer").trim(),
      String(body.reference_no || "").trim(),
      String(body.notes || "").trim(),
      now,
      id
    );

    const expense = db.prepare("SELECT * FROM expenses WHERE id = ?").get(id);
    if (!expense) {
      return NextResponse.json({ error: "Expense not found" }, { status: 404 });
    }
    return NextResponse.json({ expense });
  } catch (err) {
    console.error("Expense PUT error:", err);
    return NextResponse.json(
      { error: "Failed to update expense" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = rejectIfSubAdmin(req);
  if (denied) return denied;
  try {
    const db = getDb();
    const { id } = await context.params;
    db.prepare("DELETE FROM expenses WHERE id = ?").run(id);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error("Expense DELETE error:", err);
    return NextResponse.json(
      { error: "Failed to delete expense" },
      { status: 500 }
    );
  }
}
