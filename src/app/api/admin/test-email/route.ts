import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";
import { getMailConfigState, sendJoinNotification } from "@/lib/notify";
import { listSignups } from "@/lib/signups";

export async function POST() {
  const auth = await isAdminAuthorized();
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Admin unlock required." },
      { status: 401 }
    );
  }

  const mail = getMailConfigState();
  const signups = await listSignups();
  const result = await sendJoinNotification({
    memberEmail: mail.targetEmail,
    joinedAt: new Date().toISOString(),
    totalSignups: signups.length,
    isTest: true,
  });

  return NextResponse.json({
    ok: result.status === "sent",
    status: result.status,
    detail: result.detail,
    target: mail.targetEmail,
  });
}
