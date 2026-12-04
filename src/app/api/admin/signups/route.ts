import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getMailConfigState } from "@/lib/notify";
import { listSignups, removeSignupById } from "@/lib/signups";

export async function GET() {
  const auth = await isAdminAuthorized();
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, passwordRequired: true, error: "Admin unlock required." },
      { status: 401 }
    );
  }

  const signups = await listSignups();
  const mail = getMailConfigState();

  return NextResponse.json({
    ok: true,
    passwordRequired: auth.passwordRequired,
    notifyTarget: mail.targetEmail,
    mailConfigured: mail.configured,
    mailProvider: mail.provider,
    total: signups.length,
    signups,
  });
}

export async function DELETE(request: Request) {
  const auth = await isAdminAuthorized();
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Admin unlock required." },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json(
      { ok: false, error: "Missing signup id." },
      { status: 400 }
    );
  }

  const removed = await removeSignupById(id);
  if (!removed) {
    return NextResponse.json(
      { ok: false, error: "Signup record not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
