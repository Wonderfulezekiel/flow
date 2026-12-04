import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "flow_admin_session";

function signToken(secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update("flow-admin-authenticated")
    .digest("hex");
}

export function isPasswordConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD?.trim());
}

export function verifyPassword(candidate: string): boolean {
  const configured = process.env.ADMIN_PASSWORD?.trim();
  if (!configured) return true;
  const a = Buffer.from(candidate);
  const b = Buffer.from(configured);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionValue(): string {
  const secret = process.env.ADMIN_PASSWORD?.trim() || "open";
  return signToken(secret);
}

export async function isAdminAuthorized(): Promise<{
  passwordRequired: boolean;
  authorized: boolean;
}> {
  const configured = process.env.ADMIN_PASSWORD?.trim();
  if (!configured) {
    return { passwordRequired: false, authorized: true };
  }

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(ADMIN_COOKIE_NAME)?.value || "";
  const expected = signToken(configured);

  const a = Buffer.from(cookieVal);
  const b = Buffer.from(expected);
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);

  return { passwordRequired: true, authorized: valid };
}
