import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { ActivityLog, PortalUser, UserRole, UserStatus } from "./rbac";

const initializedDbs = new WeakSet<DatabaseSync>();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== "string") return false;
  if (!storedHash.includes(":")) {
    return password === storedHash;
  }
  const [salt, key] = storedHash.split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function ensureRbacTables(db: DatabaseSync): void {
  if (!initializedDbs.has(db)) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'subadmin' CHECK (role IN ('admin', 'subadmin')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id TEXT PRIMARY KEY,
        user_email TEXT NOT NULL,
        user_name TEXT NOT NULL,
        user_role TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL DEFAULT '',
        details TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
    `);
    initializedDbs.add(db);
  }

  // Always ensure the two default RBAC accounts exist if missing
  const adminRow = db
    .prepare("SELECT id, password_hash FROM users WHERE LOWER(email) = 'admin@portal.com' LIMIT 1")
    .get() as { id: string; password_hash: string } | undefined;
  const subAdminRow = db
    .prepare("SELECT id, password_hash FROM users WHERE LOWER(email) = 'subadmin@portal.com' LIMIT 1")
    .get() as { id: string; password_hash: string } | undefined;

  const now = new Date().toISOString();
  if (!adminRow) {
    db.prepare(
      `INSERT OR IGNORE INTO users (id, name, email, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 'active', ?, ?)`
    ).run("usr_admin_default", "Portal Admin", "admin@portal.com", hashPassword("Admin@2026"), now, now);
  }
  if (!subAdminRow) {
    db.prepare(
      `INSERT OR IGNORE INTO users (id, name, email, password_hash, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'subadmin', 'active', ?, ?)`
    ).run("usr_subadmin_default", "Staff Sub-Admin", "subadmin@portal.com", hashPassword("Staff@2026"), now, now);
  }
}

export function logActivity(
  db: DatabaseSync,
  entry: {
    user_email: string;
    user_name: string;
    user_role: string;
    action: string;
    target?: string;
    details?: string;
  }
): void {
  ensureRbacTables(db);
  db.prepare(
    `INSERT INTO activity_logs (id, user_email, user_name, user_role, action, target, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `log_${crypto.randomUUID().slice(0, 10)}`,
    entry.user_email,
    entry.user_name,
    entry.user_role,
    entry.action,
    entry.target || "",
    entry.details || "",
    new Date().toISOString()
  );
}

export function authenticateUser(
  db: DatabaseSync,
  rawEmail: string,
  password: string
): { ok: true; user: PortalUser } | { ok: false; status: number; error: string } {
  ensureRbacTables(db);
  const email = rawEmail.trim().toLowerCase();
  if (!email || !password) {
    return { ok: false, status: 400, error: "Email and password are required." };
  }

  const row = db
    .prepare("SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1")
    .get(email) as
    | (PortalUser & { password_hash: string })
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    return { ok: false, status: 401, error: "Invalid email or password." };
  }

  if (row.status === "blocked") {
    return {
      ok: false,
      status: 403,
      error: "Account blocked. Contact your Admin for access.",
    };
  }

  const safeUser: PortalUser = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  try {
    logActivity(db, {
      user_email: safeUser.email,
      user_name: safeUser.name,
      user_role: safeUser.role,
      action: "LOGIN",
      target: "Portal Session",
      details: `Signed in as ${safeUser.role.toUpperCase()}`,
    });
  } catch {
    // Non-fatal audit log failure
  }

  return { ok: true, user: safeUser };
}

export function registerSubAdminUser(
  db: DatabaseSync,
  name: string,
  rawEmail: string,
  password: string
): { ok: true; user: PortalUser } | { ok: false; status: number; error: string } {
  ensureRbacTables(db);
  const cleanName = name.trim();
  const email = rawEmail.trim().toLowerCase();

  if (!cleanName) {
    return { ok: false, status: 400, error: "Full name is required." };
  }
  if (!email || !email.includes("@")) {
    return { ok: false, status: 400, error: "Valid email address is required." };
  }
  if (!password || password.length < 6) {
    return {
      ok: false,
      status: 400,
      error: "Password must be at least 6 characters.",
    };
  }

  const existing = db
    .prepare("SELECT id FROM users WHERE LOWER(email) = ?")
    .get(email) as { id: string } | undefined;
  if (existing) {
    return { ok: false, status: 409, error: "An account with this email already exists." };
  }

  const id = `usr_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  // Registration always assigns "subadmin" by default unless upgraded by Admin
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'subadmin', 'active', ?, ?)`
  ).run(id, cleanName, email, hashPassword(password), now, now);

  const created: PortalUser = {
    id,
    name: cleanName,
    email,
    role: "subadmin",
    status: "active",
    created_at: now,
    updated_at: now,
  };

  logActivity(db, {
    user_email: created.email,
    user_name: created.name,
    user_role: created.role,
    action: "REGISTER",
    target: created.email,
    details: "New registration assigned default subadmin role",
  });

  return { ok: true, user: created };
}

export function listPortalUsers(db: DatabaseSync): PortalUser[] {
  ensureRbacTables(db);
  return db
    .prepare(
      `SELECT id, name, email, role, status, created_at, updated_at
       FROM users
       ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, created_at ASC`
    )
    .all() as unknown as PortalUser[];
}

export function createPortalUserByAdmin(
  db: DatabaseSync,
  data: { name: string; email: string; password: string; role?: UserRole },
  actor: { email: string; name: string }
): { ok: true; user: PortalUser } | { ok: false; status: number; error: string } {
  ensureRbacTables(db);
  const cleanName = data.name.trim();
  const email = data.email.trim().toLowerCase();
  const role: UserRole = data.role === "admin" ? "admin" : "subadmin";

  if (!cleanName || !email || !data.password || data.password.length < 6) {
    return {
      ok: false,
      status: 400,
      error: "Name, valid email, and password (min 6 chars) are required.",
    };
  }

  const existing = db
    .prepare("SELECT id FROM users WHERE LOWER(email) = ?")
    .get(email) as { id: string } | undefined;
  if (existing) {
    return { ok: false, status: 409, error: "Email already exists." };
  }

  const id = `usr_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`
  ).run(id, cleanName, email, hashPassword(data.password), role, now, now);

  logActivity(db, {
    user_email: actor.email,
    user_name: actor.name,
    user_role: "admin",
    action: "CREATE_USER",
    target: email,
    details: `Created ${role} account (${cleanName})`,
  });

  return {
    ok: true,
    user: { id, name: cleanName, email, role, status: "active", created_at: now, updated_at: now },
  };
}

export function updatePortalUserByAdmin(
  db: DatabaseSync,
  userId: string,
  updates: { status?: UserStatus; role?: UserRole; newPassword?: string; name?: string },
  actor: { email: string; name: string }
): { ok: true; user: PortalUser } | { ok: false; status: number; error: string } {
  ensureRbacTables(db);
  const target = db
    .prepare("SELECT id, name, email, role, status, created_at, updated_at FROM users WHERE id = ?")
    .get(userId) as unknown as PortalUser | undefined;

  if (!target) {
    return { ok: false, status: 404, error: "User not found." };
  }

  if (target.email === "admin@portal.com" && (updates.status === "blocked" || updates.role === "subadmin")) {
    return {
      ok: false,
      status: 400,
      error: "Primary default Admin account cannot be blocked or demoted.",
    };
  }

  const nextStatus: UserStatus =
    updates.status === "blocked" || updates.status === "active"
      ? updates.status
      : target.status;
  const nextRole: UserRole =
    updates.role === "admin" || updates.role === "subadmin"
      ? updates.role
      : target.role;
  const nextName = updates.name?.trim() || target.name;
  const now = new Date().toISOString();

  if (updates.newPassword !== undefined) {
    if (updates.newPassword.length < 6) {
      return { ok: false, status: 400, error: "New password must be at least 6 characters." };
    }
    db.prepare(
      `UPDATE users SET name = ?, role = ?, status = ?, password_hash = ?, updated_at = ? WHERE id = ?`
    ).run(nextName, nextRole, nextStatus, hashPassword(updates.newPassword), now, userId);
  } else {
    db.prepare(
      `UPDATE users SET name = ?, role = ?, status = ?, updated_at = ? WHERE id = ?`
    ).run(nextName, nextRole, nextStatus, now, userId);
  }

  const actions: string[] = [];
  if (updates.status && updates.status !== target.status) actions.push(`status->${nextStatus}`);
  if (updates.role && updates.role !== target.role) actions.push(`role->${nextRole}`);
  if (updates.newPassword) actions.push("password reset");

  logActivity(db, {
    user_email: actor.email,
    user_name: actor.name,
    user_role: "admin",
    action: "UPDATE_USER",
    target: target.email,
    details: actions.join(", ") || "Updated user profile",
  });

  const updated = db
    .prepare("SELECT id, name, email, role, status, created_at, updated_at FROM users WHERE id = ?")
    .get(userId) as unknown as PortalUser;
  return { ok: true, user: updated };
}

export function deletePortalUserByAdmin(
  db: DatabaseSync,
  userId: string,
  actor: { email: string; name: string }
): { ok: true } | { ok: false; status: number; error: string } {
  ensureRbacTables(db);
  const target = db
    .prepare("SELECT id, email FROM users WHERE id = ?")
    .get(userId) as { id: string; email: string } | undefined;

  if (!target) {
    return { ok: false, status: 404, error: "User not found." };
  }
  if (target.email === "admin@portal.com" || target.email === actor.email.toLowerCase()) {
    return {
      ok: false,
      status: 400,
      error: "Primary Admin or currently active Admin cannot be deleted.",
    };
  }

  db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  logActivity(db, {
    user_email: actor.email,
    user_name: actor.name,
    user_role: "admin",
    action: "DELETE_USER",
    target: target.email,
    details: "Permanently deleted user account",
  });
  return { ok: true };
}

export function listActivityLogs(db: DatabaseSync, limit = 120): ActivityLog[] {
  ensureRbacTables(db);
  return db
    .prepare("SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT ?")
    .all(limit) as unknown as ActivityLog[];
}

export function rejectIfSubAdmin(req: NextRequest): NextResponse | null {
  const role = req.headers.get("x-user-role")?.trim().toLowerCase();
  if (role === "subadmin") {
    return NextResponse.json(
      { error: "Access Denied: Admin permission required." },
      { status: 403 }
    );
  }
  return null;
}

export function requireStrictAdmin(req: NextRequest): NextResponse | null {
  const role = req.headers.get("x-user-role")?.trim().toLowerCase();
  if (role !== "admin") {
    return NextResponse.json(
      { error: "Access Denied: Admin permission required." },
      { status: 403 }
    );
  }
  return null;
}
