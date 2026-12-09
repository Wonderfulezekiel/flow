import type { MembershipPlan, MembershipStatus, PlanSlug } from "@/lib/plans";

export interface MemberProfile {
  id: string;
  full_name: string;
  email: string;
  whatsapp_phone: string;
  created_at?: string;
  updated_at?: string;
}

export interface MembershipRecord {
  id: number;
  user_id: string;
  order_code?: string | null;
  plan_slug: PlanSlug;
  plan_name?: string;
  duration_label?: string;
  status: MembershipStatus;
  amount_ngn: number;
  payment_provider: string | null;
  payment_reference: string | null;
  paid_at: string | null;
  activated_at: string | null;
  expires_at: string | null;
  expiry_warning_sent_at?: string | null;
  telegram_removed_at?: string | null;
  created_at: string;
  updated_at?: string;
  telegram_user_id?: number | null;
  telegram_username?: string | null;
  invite_status?: string | null;
  invite_link?: string | null;
}

export interface TelegramActivationInfo {
  eligible: boolean;
  reason?: string;
  order_code?: string;
  plan_slug?: PlanSlug;
  plan_name?: string;
  amount_ngn?: number;
  expires_at?: string;
  activation_token?: string;
  token_expires_at?: string;
  activation_url?: string | null;
  bot_username?: string;
  telegram_linked?: boolean;
  bot_chat_configured?: boolean;
  telegram_username?: string | null;
  telegram_user_id?: number | null;
  invite_status?: string | null;
  invite_link?: string | null;
}

export interface MembershipRenewalInfo {
  warning_hours: number;
  expires_soon: boolean;
  is_expired: boolean;
  expires_at: string | null;
  server_now: string;
}

export type PaymentMethod = "banktransfer" | "card";

export interface MemberMeResponse {
  user: { id: string; email: string };
  profile: MemberProfile | null;
  membership: MembershipRecord | null;
  plan: MembershipPlan | null;
  plans: MembershipPlan[];
  telegram_activation?: TelegramActivationInfo | null;
  renewal?: MembershipRenewalInfo | null;
}

export interface AdminMemberRecord {
  id: string;
  full_name: string;
  email: string;
  whatsapp_phone: string;
  created_at: string;
  membership: MembershipRecord | null;
}

export interface AdminFinanceSummary {
  total_revenue_ngn: number;
  active_revenue_ngn: number;
  pending_revenue_ngn: number;
  paid_orders_count: number;
  active_count: number;
  pending_payment_count: number;
  payment_submitted_count: number;
  expired_count: number;
  total_profiles: number;
  telegram_linked_count: number;
  telegram_joined_count: number;
}

export interface AdminPlanBreakdown {
  slug: PlanSlug;
  name: string;
  price_ngn: number;
  duration_label: string;
  active_count: number;
  pending_count: number;
  revenue_ngn: number;
}

export interface AdminBotStatus {
  configured: boolean;
  username: string;
  first_name: string;
  bot_id?: number;
  mode: string;
  webhook_url: string;
  pending_update_count: number;
  target_chat_id: string;
  target_chat_title: string;
  target_chat_type: string;
  detected_chats: Array<{ id: string; title: string; type: string }>;
  last_expiry_sweep_at?: string | null;
  expiry_warning_hours: number;
}

export interface AdminInviteAudit {
  id: number;
  order_code: string;
  full_name: string;
  telegram_user_id: number;
  status: string;
  expires_at: string;
  approved_at?: string | null;
  created_at: string;
}

export interface AdminOverviewResponse {
  configured: boolean;
  flw_mode?: string;
  members: AdminMemberRecord[];
  finance?: AdminFinanceSummary;
  plan_breakdown?: AdminPlanBreakdown[];
  recent_invites?: AdminInviteAudit[];
  bot_status?: AdminBotStatus;
  message?: string;
}

export interface FlutterwaveInitResponse {
  checkout_url: string;
  tx_ref: string;
  mode: string;
  plan: MembershipPlan;
}

export interface FlutterwaveVerifyResponse {
  verified: boolean;
  mode: string;
  membership: MembershipRecord;
  plan: MembershipPlan;
  telegram_activation?: TelegramActivationInfo | null;
}

function getApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH";
    accessToken?: string;
    body?: unknown;
    sameOrigin?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  const url = options.sameOrigin ? path : `${getApiBaseUrl()}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      signal: options.signal,
    });
  } catch {
    throw new Error("Could not reach the Flow backend server. Make sure the FastAPI server is running.");
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail =
      (typeof data?.detail === "string" && data.detail) ||
      (typeof data?.error === "string" && data.error) ||
      (typeof data?.message === "string" && data.message) ||
      "Request failed. Please try again.";
    throw new Error(detail);
  }

  return data as T;
}

export function fetchActivePlans(): Promise<{ plans: MembershipPlan[] }> {
  return apiRequest<{ plans: MembershipPlan[] }>("/api/v1/plans");
}

export function fetchMemberMe(accessToken: string, signal?: AbortSignal): Promise<MemberMeResponse> {
  return apiRequest<MemberMeResponse>("/api/v1/members/me", { accessToken, signal });
}

export function fetchTelegramActivation(accessToken: string): Promise<TelegramActivationInfo> {
  return apiRequest<TelegramActivationInfo>("/api/v1/telegram/activation", { accessToken });
}

export function completeMemberOnboarding(
  accessToken: string,
  payload: { full_name: string; whatsapp_phone: string; plan_slug: PlanSlug },
): Promise<{ profile: MemberProfile; membership: MembershipRecord; plan: MembershipPlan }> {
  return apiRequest("/api/v1/members/onboarding", {
    method: "POST",
    accessToken,
    body: payload,
  });
}

export function updateMemberProfile(
  accessToken: string,
  payload: { full_name: string; whatsapp_phone: string },
): Promise<{ profile: MemberProfile }> {
  return apiRequest("/api/v1/members/profile", {
    method: "PATCH",
    accessToken,
    body: payload,
  });
}

export function changePendingPlan(
  accessToken: string,
  plan_slug: PlanSlug,
): Promise<{ membership: MembershipRecord; plan: MembershipPlan }> {
  return apiRequest("/api/v1/members/plan", {
    method: "PATCH",
    accessToken,
    body: { plan_slug },
  });
}

export function submitPaymentNotice(
  accessToken: string,
  payload: { plan_slug?: PlanSlug; payment_reference?: string },
): Promise<{ membership: MembershipRecord; plan: MembershipPlan }> {
  return apiRequest("/api/v1/members/payment-notice", {
    method: "POST",
    accessToken,
    body: payload,
  });
}

export function initializeFlutterwavePayment(
  accessToken: string,
  plan_slug?: PlanSlug,
  payment_method: PaymentMethod = "banktransfer",
): Promise<FlutterwaveInitResponse> {
  return apiRequest("/api/v1/payments/flutterwave/initialize", {
    method: "POST",
    accessToken,
    body: { plan_slug, payment_method },
  });
}

export function verifyFlutterwavePayment(
  accessToken: string,
  payload: { transaction_id: string; tx_ref?: string },
): Promise<FlutterwaveVerifyResponse> {
  return apiRequest("/api/v1/payments/flutterwave/verify", {
    method: "POST",
    accessToken,
    body: payload,
  });
}

export function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  return apiRequest("/api/admin/overview", { sameOrigin: true });
}

export function updateAdminMemberStatus(
  membershipId: number,
  status: MembershipStatus,
): Promise<{ membership: MembershipRecord }> {
  return apiRequest("/api/admin/members", {
    method: "PATCH",
    sameOrigin: true,
    body: { membershipId, status },
  });
}

export function adminBotAction<T = Record<string, unknown>>(payload: Record<string, unknown>): Promise<T> {
  return apiRequest<T>("/api/admin/bot", {
    method: "POST",
    sameOrigin: true,
    body: payload,
  });
}
