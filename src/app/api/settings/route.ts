import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { logActivity, rejectIfSubAdmin } from "@/lib/rbac-db";
import { extractStateFromGstin } from "@/lib/indian-states";
import type { CompanySettings } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const settings = db
      .prepare("SELECT * FROM company_settings WHERE id = 1")
      .get() as unknown as CompanySettings | undefined;
    return NextResponse.json({ settings: settings ?? null });
  } catch (err) {
    console.error("Settings GET error:", err);
    return NextResponse.json(
      { error: "Failed to load company settings" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const denied = rejectIfSubAdmin(req);
  if (denied) return denied;
  try {
    const db = getDb();
    const body = await req.json();
    const gstin = String(body.gstin || "").trim().toUpperCase();
    const derivedState = extractStateFromGstin(gstin);

    const state = String(body.state || derivedState?.name || "Maharashtra").trim();
    const stateCode = String(
      body.state_code || derivedState?.code || "27"
    )
      .trim()
      .padStart(2, "0");

    const now = new Date().toISOString();

    db.prepare(
      `UPDATE company_settings SET
        company_name = ?,
        legal_name = ?,
        gstin = ?,
        pan = ?,
        address = ?,
        city = ?,
        state = ?,
        state_code = ?,
        pincode = ?,
        phone = ?,
        email = ?,
        website = ?,
        logo_url = ?,
        bank_name = ?,
        account_number = ?,
        ifsc_code = ?,
        branch_name = ?,
        upi_id = ?,
        terms_and_conditions = ?,
        signatory_name = ?,
        invoice_prefix = ?,
        quotation_prefix = ?,
        challan_prefix = ?,
        credit_note_prefix = ?,
        updated_at = ?
      WHERE id = 1`
    ).run(
      String(body.company_name || "").trim(),
      String(body.legal_name || body.company_name || "").trim(),
      gstin,
      String(body.pan || (gstin.length >= 12 ? gstin.slice(2, 12) : "")).trim().toUpperCase(),
      String(body.address || "").trim(),
      String(body.city || "").trim(),
      state,
      stateCode,
      String(body.pincode || "").trim(),
      String(body.phone || "").trim(),
      String(body.email || "").trim(),
      String(body.website || "").trim(),
      String(body.logo_url || ""),
      String(body.bank_name || "").trim(),
      String(body.account_number || "").trim(),
      String(body.ifsc_code || "").trim().toUpperCase(),
      String(body.branch_name || "").trim(),
      String(body.upi_id || "").trim(),
      String(body.terms_and_conditions || ""),
      String(body.signatory_name || "Authorized Signatory").trim(),
      String(body.invoice_prefix || "INV").trim().toUpperCase(),
      String(body.quotation_prefix || "QT").trim().toUpperCase(),
      String(body.challan_prefix || "DC").trim().toUpperCase(),
      String(body.credit_note_prefix || "CN").trim().toUpperCase(),
      now
    );

    const updated = db
      .prepare("SELECT * FROM company_settings WHERE id = 1")
      .get();

    logActivity(db, {
      user_email: req.headers.get("x-user-email") || "admin@portal.com",
      user_name: req.headers.get("x-user-name") || "Admin",
      user_role: req.headers.get("x-user-role") || "admin",
      action: "UPDATE_SETTINGS",
      target: "Company Profile",
      details: "Updated Company Profile, GST & Bank Details",
    });

    return NextResponse.json({ settings: updated });
  } catch (err) {
    console.error("Settings PUT error:", err);
    return NextResponse.json(
      { error: "Failed to save settings" },
      { status: 500 }
    );
  }
}
