import { NextResponse } from "next/server";
import { addOrGetSignup, updateSignupNotification } from "@/lib/signups";
import { sendJoinNotification } from "@/lib/notify";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function POST(request: Request) {
  let payload: unknown;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request format. Please enter your email and try again." },
      { status: 400 }
    );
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
      ? "Thank you for joining Flow. Your email is already registered and we will send further information soon."
      : "Thank you for joining Flow. We will send further information to your email soon.",
  });
}
