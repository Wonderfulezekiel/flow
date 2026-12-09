import { NextResponse } from "next/server";
import { isAdminAuthorized } from "@/lib/adminAuth";

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

function getApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
}

function getBackendAdminToken(): string {
  return (process.env.ADMIN_ACCESS_TOKEN || process.env.ADMIN_PASSWORD || "").trim();
}

export async function POST(request: Request) {
  const auth = await isAdminAuthorized();
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Admin login required." },
      { status: 401, headers: NO_CACHE_HEADERS },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400, headers: NO_CACHE_HEADERS });
  }

  const action = String(body.action || "");
  let targetPath = "";
  let forwardBody: Record<string, unknown> | undefined = undefined;

  if (action === "config") {
    targetPath = "/api/v1/admin/bot/config";
    forwardBody = {
      target_chat_id: body.target_chat_id,
      target_chat_title: body.target_chat_title || "",
      target_chat_type: body.target_chat_type || "",
      send_test_message: body.send_test_message ?? true,
    };
  } else if (action === "webhook") {
    targetPath = "/api/v1/admin/bot/webhook";
    forwardBody = {
      action: body.webhook_action,
      webhook_url: body.webhook_url || "",
    };
  } else if (action === "message") {
    targetPath = "/api/v1/admin/bot/message";
    forwardBody = {
      text: body.text,
      telegram_user_id: body.telegram_user_id || null,
    };
  } else if (action === "expiry_sweep") {
    targetPath = "/api/v1/admin/bot/expiry-sweep";
  } else if (action === "kick") {
    const membershipId = Number(body.membershipId);
    if (!Number.isInteger(membershipId) || membershipId <= 0) {
      return NextResponse.json({ ok: false, error: "Invalid membershipId." }, { status: 400 });
    }
    targetPath = `/api/v1/admin/members/${membershipId}/kick`;
  } else {
    return NextResponse.json({ ok: false, error: "Unsupported bot action." }, { status: 400 });
  }

  try {
    const res = await fetch(`${getApiBaseUrl()}${targetPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": getBackendAdminToken(),
      },
      body: forwardBody ? JSON.stringify(forwardBody) : undefined,
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status, headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json(
      { ok: false, error: "FastAPI backend unreachable." },
      { status: 503, headers: NO_CACHE_HEADERS },
    );
  }
}
