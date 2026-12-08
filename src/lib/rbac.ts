export type UserRole = "admin" | "subadmin";
export type UserStatus = "active" | "blocked";

export interface PortalUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  created_at: string;
  updated_at?: string;
}

export interface AuthSession {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  loginAt: string;
}

export interface ActivityLog {
  id: string;
  user_email: string;
  user_name: string;
  user_role: UserRole | string;
  action: string;
  target: string;
  details: string;
  created_at: string;
}

export const SESSION_STORAGE_KEY = "portal_rbac_session";
export const ACCESS_DENIED_MSG = "Access Denied: Admin permission required.";

export const ADMIN_ONLY_PATHS = ["/settings", "/users", "/activity-logs"];

export function isAdminRestrictedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return ADMIN_ONLY_PATHS.some((p) => pathname.startsWith(p));
}

export function getAuthHeaders(session: AuthSession | null): Record<string, string> {
  if (!session) return {};
  return {
    "x-user-role": session.role,
    "x-user-email": session.email,
    "x-user-name": session.name,
  };
}
