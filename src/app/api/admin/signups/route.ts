import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getMailConfigState } from "@/lib/notify";
import { listSignups, removeSignup } from "@/lib/signups";

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(request: Request) {
  // Touch request URL so dynamic execution is always fresh
  void request.url;

  const auth = await isAdminAuthorized();
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, passwordRequired: true, error: "Admin unlock required." },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const signups = await listSignups();
  const mail = getMailConfigState();

  return NextResponse.json(
    {
      ok: true,
      passwordRequired: auth.passwordRequired,
      notifyTarget: mail.targetEmail,
      mailConfigured: mail.configured,
      mailProvider: mail.provider,
      total: signups.length,
      signups,
    },
    { headers: NO_CACHE_HEADERS }
  );
}

export async function DELETE(request: Request) {
  const auth = await isAdminAuthorized();
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Admin unlock required." },
      { status: 401, headers: NO_CACHE_HEADERS }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim();
  const email = searchParams.get("email")?.trim();
  if (!id && !email) {
    return NextResponse.json(
      { ok: false, error: "Missing signup id or email." },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }

  const removed = await removeSignup({ id, email });
  if (!removed) {
    return NextResponse.json(
      { ok: false, error: "Signup record not found." },
      { status: 404, headers: NO_CACHE_HEADERS }
    );
  }

  return NextResponse.json({ ok: true }, { headers: NO_CACHE_HEADERS });
}
