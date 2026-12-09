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

export async function GET(request: Request) {
  void request.url;
  const auth = await isAdminAuthorized();
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, passwordRequired: true, error: "Admin login required." },
      { status: 401, headers: NO_CACHE_HEADERS },
    );
  }

  try {
    const res = await fetch(`${getApiBaseUrl()}/api/v1/admin/members`, {
      headers: {
        "X-Admin-Token": getBackendAdminToken(),
      },
      cache: "no-store",
    });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status, headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json(
      {
        configured: false,
        members: [],
        message: "Start the FastAPI backend to load live Supabase members.",
      },
      { status: 503, headers: NO_CACHE_HEADERS },
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await isAdminAuthorized();
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Admin login required." },
      { status: 401, headers: NO_CACHE_HEADERS },
    );
  }

  let body: { membershipId?: unknown; status?: unknown };
  try {
    body = (await request.json()) as { membershipId?: unknown; status?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request payload." },
      { status: 400, headers: NO_CACHE_HEADERS },
    );
  }

  const membershipId = Number(body.membershipId);
  const status = String(body.status || "");
  if (!Number.isInteger(membershipId) || membershipId <= 0 || !status) {
    return NextResponse.json(
      { ok: false, error: "Invalid membership update request." },
      { status: 400, headers: NO_CACHE_HEADERS },
    );
  }

  try {
    const res = await fetch(`${getApiBaseUrl()}/api/v1/admin/members/${membershipId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": getBackendAdminToken(),
      },
      body: JSON.stringify({ status }),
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
