import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createSessionValue,
  verifyAdminCredentials,
} from "@/lib/adminAuth";

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request." },
      { status: 400 }
    );
  }

  const email =
    typeof payload === "object" && payload !== null && "email" in payload
      ? String((payload as { email?: unknown }).email ?? "")
      : "";

  const password =
    typeof payload === "object" && payload !== null && "password" in payload
      ? String((payload as { password?: unknown }).password ?? "")
      : "";

  if (!verifyAdminCredentials(email, password)) {
    return NextResponse.json(
      { ok: false, error: "Incorrect admin email or password." },
      { status: 401 }
    );
  }

  const forwardedProto = request.headers.get("x-forwarded-proto");
  const isHttps =
    forwardedProto === "https" || request.url.toLowerCase().startsWith("https://");

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE_NAME, createSessionValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(ADMIN_COOKIE_NAME);
  return response;
}
