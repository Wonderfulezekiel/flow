import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createSessionValue,
  verifyPassword,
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

  const password =
    typeof payload === "object" && payload !== null && "password" in payload
      ? String((payload as { password?: unknown }).password ?? "")
      : "";

  if (!verifyPassword(password)) {
    return NextResponse.json(
      { ok: false, error: "Incorrect admin password." },
      { status: 401 }
    );
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE_NAME, createSessionValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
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
