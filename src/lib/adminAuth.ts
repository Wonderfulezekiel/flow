import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "flow_admin_session";

function safeCompare(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signToken(email: string, password: string): string {
  return crypto
    .createHmac("sha256", `${email}:${password}`)
    .update("flow-admin-authenticated")
    .digest("hex");
}

function getConfiguredCredentials(): { email: string; password: string } {
  return {
    email: (process.env.ADMIN_EMAIL?.trim() || "workflowafrica100@gmail.com").toLowerCase(),
    password: process.env.ADMIN_PASSWORD?.trim() || "",
  };
}

export function isPasswordConfigured(): boolean {
  return Boolean(getConfiguredCredentials().password);
}

export function verifyAdminCredentials(candidateEmail: string, candidatePassword: string): boolean {
  const { email, password } = getConfiguredCredentials();
  if (!password) return false;

  const normalizedEmail = candidateEmail.trim().toLowerCase();
  return safeCompare(normalizedEmail, email) && safeCompare(candidatePassword, password);
}

export function createSessionValue(): string {
  const { email, password } = getConfiguredCredentials();
  return signToken(email, password || "unconfigured");
}

export async function isAdminAuthorized(): Promise<{
  passwordRequired: boolean;
  authorized: boolean;
}> {
  const { email, password } = getConfiguredCredentials();
  if (!password) {
    return { passwordRequired: true, authorized: false };
  }

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(ADMIN_COOKIE_NAME)?.value || "";
  const expected = signToken(email, password);

  return {
    passwordRequired: true,
    authorized: safeCompare(cookieVal, expected),
  };
}
