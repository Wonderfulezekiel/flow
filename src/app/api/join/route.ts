import { NextResponse } from "next/server";
import { addOrGetSignup, updateSignupNotification } from "@/lib/signups";
import { sendJoinNotification } from "@/lib/notify";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Simple in-memory per-IP burst limiter against basic automated spam
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(ip);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 10;
}

export async function POST(request: Request) {
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      {
        ok: false,
        error: "Too many requests from this connection. Please wait a minute and try again.",
      },
      { status: 429 }
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request format. Please enter your email and try again." },
      { status: 400 }
    );
  }

  // Honeypot trap: automated bots filling hidden website field get harmless OK without storing or emailing
  const honeypot =
    typeof payload === "object" && payload !== null && "website" in payload
      ? String((payload as { website?: unknown }).website ?? "").trim()
      : "";
  if (honeypot) {
    return NextResponse.json({
      ok: true,
      email: "",
      duplicate: false,
      message: "Thank you for joining Flow. We will send further information soon.",
    });
  }

  const rawEmail =
    typeof payload === "object" && payload !== null && "email" in payload
      ? (payload as { email?: unknown }).email
      : "";

  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

  if (!email) {
    return NextResponse.json(
      { ok: false, error: "Enter an email address to join Flow Community." },
      { status: 400 }
    );
  }

  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { ok: false, error: "Enter an email address in the format you@example.com." },
      { status: 400 }
    );
  }

  const { record, duplicate, total } = await addOrGetSignup(email);

  if (!duplicate) {
    const notifyResult = await sendJoinNotification({
      memberEmail: record.email,
      joinedAt: record.joinedAt,
      totalSignups: total,
    });
    await updateSignupNotification(
      record.id,
      notifyResult.status,
      notifyResult.detail
    );
  }

  return NextResponse.json({
    ok: true,
    email: record.email,
    duplicate,
    message: duplicate
      ? "You have already registered with this email. We will send further information to your inbox soon."
      : "Thank you for joining Flow. We will send further information to your email soon.",
  });
}
