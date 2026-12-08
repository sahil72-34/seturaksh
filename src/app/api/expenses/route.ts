import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { round2, todayISO } from "@/lib/gst-utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim() || "";
    const category = sp.get("category")?.trim() || "ALL";
    const startDate = sp.get("start_date")?.trim() || "";
    const endDate = sp.get("end_date")?.trim() || "";

    const where: string[] = ["1=1"];
    const params: string[] = [];

    if (category && category !== "ALL") {
      where.push("category = ?");
      params.push(category);
    }
    if (startDate) {
      where.push("expense_date >= ?");
      params.push(startDate);
    }
    if (endDate) {
      where.push("expense_date <= ?");
      params.push(endDate);
    }
    if (q) {
      where.push("(description LIKE ? OR vendor_name LIKE ? OR reference_no LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const expenses = db
      .prepare(
        `SELECT * FROM expenses WHERE ${where.join(" AND ")} ORDER BY expense_date DESC, created_at DESC`
      )
      .all(...params);

    const summary = db
      .prepare(
        `SELECT
          COALESCE(SUM(amount), 0) as totalAmount,
          COALESCE(SUM(gst_amount), 0) as totalGstInput,
          COUNT(*) as count
        FROM expenses WHERE ${where.join(" AND ")}`
      )
      .get(...params);

    return NextResponse.json({ expenses, summary });
  } catch (err) {
    console.error("Expenses GET error:", err);
    return NextResponse.json(
      { error: "Failed to fetch expenses" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const body = await req.json();
    const description = String(body.description || "").trim();
    const amount = round2(Number(body.amount) || 0);

    if (!description || amount <= 0) {
      return NextResponse.json(
        { error: "Description and positive amount are required" },
        { status: 400 }
      );
    }

    const id = `exp_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO expenses (
        id, expense_date, category, vendor_name, description, amount, gst_amount,
        payment_mode, reference_no, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      String(body.expense_date || todayISO()).trim(),
      String(body.category || "Other").trim(),
      String(body.vendor_name || "").trim(),
      description,
      amount,
      round2(Number(body.gst_amount) || 0),
      String(body.payment_mode || "Bank Transfer").trim(),
      String(body.reference_no || "").trim(),
      String(body.notes || "").trim(),
      now,
      now
    );

    const expense = db.prepare("SELECT * FROM expenses WHERE id = ?").get(id);
    return NextResponse.json({ expense }, { status: 201 });
  } catch (err) {
    console.error("Expenses POST error:", err);
    return NextResponse.json(
      { error: "Failed to create expense" },
      { status: 500 }
    );
  }
}
