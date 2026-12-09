"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { FlowWordmark } from "./FlowWordmark";
import {
  CheckIcon,
  ClockIcon,
  EyeIcon,
  EyeSlashIcon,
  ShieldCheckIcon,
  SignOutIcon,
  UsersIcon,
  WarningCircleIcon,
} from "./Icons";
import {
  adminBotAction,
  fetchAdminOverview,
  updateAdminMemberStatus,
  type AdminMemberRecord,
  type AdminOverviewResponse,
} from "@/lib/flowApi";
import { formatNaira, type MembershipStatus } from "@/lib/plans";
import type { SignupRecord } from "@/lib/signups";

interface LegacyAdminPayload {
  ok: boolean;
  passwordRequired?: boolean;
  notifyTarget?: string;
  mailConfigured?: boolean;
  mailProvider?: string;
  total?: number;
  signups?: SignupRecord[];
}

type AdminTab = "finance" | "members" | "bot";
type StatusFilter = "all" | "active" | "pending_payment" | "payment_submitted" | "expired";

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-NG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function escapeCsvCell(value: string): string {
  const safe = String(value ?? "").replace(/"/g, '""');
  return `"${safe}"`;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");

  const [activeTab, setActiveTab] = useState<AdminTab>("finance");
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [legacyData, setLegacyData] = useState<LegacyAdminPayload | null>(null);

  // Filters
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  // Actions feedback
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Bot controls
  const [chatIdInput, setChatIdInput] = useState("");
  const [chatTitleInput, setChatTitleInput] = useState("");
  const [webhookUrlInput, setWebhookUrlInput] = useState("");
  const [botMessageText, setBotMessageText] = useState("");
  const [botTargetTgId, setBotTargetTgId] = useState<string>("");

  const reloadAll = async () => {
    try {
      const [signupsRes, ovRes] = await Promise.all([
        fetch(`/api/admin/signups?t=${Date.now()}`, { cache: "no-store" }),
        fetchAdminOverview().catch(() => null),
      ]);

      const signupsJson = (await signupsRes.json()) as LegacyAdminPayload;
      if (signupsRes.status === 401 && signupsJson.passwordRequired) {
        setNeedsPassword(true);
        setLegacyData(null);
        setOverview(null);
        return;
      }

      if (signupsRes.ok && signupsJson.ok) {
        setNeedsPassword(false);
        setLegacyData(signupsJson);
      }

      if (ovRes) {
        setOverview(ovRes);
        if (ovRes.bot_status?.target_chat_id && !chatIdInput) {
          setChatIdInput(ovRes.bot_status.target_chat_id);
        }
        if (ovRes.bot_status?.target_chat_title && !chatTitleInput) {
          setChatTitleInput(ovRes.bot_status.target_chat_title);
        }
        if (ovRes.bot_status?.webhook_url && !webhookUrlInput) {
          setWebhookUrlInput(ovRes.bot_status.webhook_url);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const initialLoad = async () => {
      try {
        const signupsRes = await fetch(`/api/admin/signups?t=${Date.now()}`, { cache: "no-store" });
        const signupsJson = (await signupsRes.json()) as LegacyAdminPayload;
        if (cancelled) return;

        if (signupsRes.status === 401 && signupsJson.passwordRequired) {
          setNeedsPassword(true);
          setLegacyData(null);
          setLoading(false);
          return;
        }

        if (signupsRes.ok && signupsJson.ok) {
          setNeedsPassword(false);
          setLegacyData(signupsJson);
        }

        const ovRes = await fetchAdminOverview().catch(() => null);
        if (cancelled || !ovRes) return;
        setOverview(ovRes);
        if (ovRes.bot_status?.target_chat_id) {
          setChatIdInput(ovRes.bot_status.target_chat_id);
        }
        if (ovRes.bot_status?.target_chat_title) {
          setChatTitleInput(ovRes.bot_status.target_chat_title);
        }
        if (ovRes.bot_status?.webhook_url) {
          setWebhookUrlInput(ovRes.bot_status.webhook_url);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void initialLoad();

    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void fetchAdminOverview()
          .then((ov) => {
            if (!cancelled && ov) setOverview(ov);
          })
          .catch(() => {});
      }
    }, 10000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    const res = await fetch("/api/admin/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emailInput, password: passwordInput }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setAuthError(json.error || "Incorrect admin email or password.");
      return;
    }
    setPasswordInput("");
    setLoading(true);
    await reloadAll();
  };

  const handleSignOut = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setNeedsPassword(true);
    setOverview(null);
    setLegacyData(null);
  };

  const handleMemberStatus = async (membershipId: number, status: MembershipStatus) => {
    setBusyKey(`status-${membershipId}`);
    setNotice(null);
    try {
      await updateAdminMemberStatus(membershipId, status);
      await reloadAll();
      setNotice({ ok: true, text: `Membership updated to ${status}.` });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Failed updating membership." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleKickMember = async (membershipId: number, name: string) => {
    setBusyKey(`kick-${membershipId}`);
    setNotice(null);
    try {
      const res = await adminBotAction<{ kicked_from_telegram?: boolean }>({
        action: "kick",
        membershipId,
      });
      await reloadAll();
      setNotice({
        ok: true,
        text: res.kicked_from_telegram
          ? `${name} was removed from the private Telegram group and marked expired.`
          : `${name} was marked expired.`,
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Failed removing member." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveBotChat = async (e?: React.FormEvent, overrideId?: string, overrideTitle?: string, overrideType?: string) => {
    if (e) e.preventDefault();
    const cid = (overrideId ?? chatIdInput).trim();
    if (!cid) {
      setNotice({ ok: false, text: "Enter a Telegram Group or Channel ID (e.g. -1001234567890)." });
      return;
    }
    setBusyKey("bot-config");
    setNotice(null);
    try {
      const res = await adminBotAction<{ test_ok?: boolean; test_error?: string; invites_issued?: number }>({
        action: "config",
        target_chat_id: cid,
        target_chat_title: (overrideTitle ?? chatTitleInput).trim(),
        target_chat_type: overrideType || "",
        send_test_message: true,
      });
      setChatIdInput(cid);
      if (overrideTitle) setChatTitleInput(overrideTitle);
      await reloadAll();
      setNotice({
        ok: res.test_ok !== false,
        text:
          res.test_ok === false
            ? `Saved chat ID, but test post failed: ${res.test_error || "Ensure the bot is an Administrator in that chat."}`
            : `Private Telegram group/channel connected and verified.${res.invites_issued ? ` Automatically issued ${res.invites_issued} pending member invite(s).` : ""}`,
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Could not save Telegram chat." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleWebhookAction = async (action: "set" | "delete") => {
    setBusyKey(`webhook-${action}`);
    setNotice(null);
    try {
      await adminBotAction({
        action: "webhook",
        webhook_action: action,
        webhook_url: webhookUrlInput.trim(),
      });
      await reloadAll();
      setNotice({
        ok: true,
        text: action === "set" ? "Telegram webhook registered." : "Webhook removed; local polling active.",
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Webhook operation failed." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRunExpirySweep = async () => {
    setBusyKey("expiry-sweep");
    setNotice(null);
    try {
      const res = await adminBotAction<{ warnings_sent: number; expired_removed: number }>({
        action: "expiry_sweep",
      });
      await reloadAll();
      setNotice({
        ok: true,
        text: `Expiry sweep finished: ${res.warnings_sent} warning(s) sent, ${res.expired_removed} expired member(s) removed.`,
      });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Expiry sweep failed." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendBotMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!botMessageText.trim()) return;
    setBusyKey("bot-msg");
    setNotice(null);
    try {
      const targetId = botTargetTgId.trim() ? Number(botTargetTgId.trim()) : undefined;
      const res = await adminBotAction<{ sent: number }>({
        action: "message",
        text: botMessageText.trim(),
        telegram_user_id: Number.isFinite(targetId) ? targetId : null,
      });
      setBotMessageText("");
      setNotice({ ok: true, text: `Delivered via @flowcommunitybot to ${res.sent} recipient(s).` });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "Could not send bot message." });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSendTestEmail = async () => {
    setBusyKey("test-email");
    setNotice(null);
    try {
      const res = await fetch("/api/admin/test-email", { method: "POST" });
      const json = (await res.json()) as { ok?: boolean; detail?: string; error?: string };
      setNotice({
        ok: Boolean(json.ok),
        text: json.detail || json.error || "Check Gmail configuration.",
      });
    } catch {
      setNotice({ ok: false, text: "Failed sending test Gmail alert." });
    } finally {
      setBusyKey(null);
    }
  };

  const members: AdminMemberRecord[] = overview?.members || [];
  const filteredMembers = members.filter((member) => {
    const m = member.membership;
    if (statusFilter !== "all") {
      if (!m || m.status !== statusFilter) return false;
    }
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [
      member.full_name,
      member.email,
      member.whatsapp_phone,
      m?.order_code ?? "",
      m?.plan_name ?? "",
      m?.telegram_username ?? "",
      m?.payment_reference ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  const handleExportMembersCsv = () => {
    const rows: string[][] = [
      [
        "Order ID",
        "Full Name",
        "Email",
        "WhatsApp",
        "Plan",
        "Amount (NGN)",
        "Status",
        "Provider",
        "Payment Reference",
        "Telegram Username",
        "Telegram User ID",
        "Invite Status",
        "Paid At",
        "Expires At",
        "Registered At",
      ],
      ...filteredMembers.map((member) => {
        const m = member.membership;
        return [
          m?.order_code || "",
          member.full_name,
          member.email,
          member.whatsapp_phone,
          m?.plan_name || m?.plan_slug || "",
          String(m?.amount_ngn ?? 0),
          m?.status || "unassigned",
          m?.payment_provider || "",
          m?.payment_reference || "",
          m?.telegram_username ? `@${m.telegram_username}` : "",
          m?.telegram_user_id ? String(m.telegram_user_id) : "",
          m?.invite_status || "",
          m?.paid_at || "",
          m?.expires_at || "",
          member.created_at,
        ];
      }),
    ];
    downloadCsv("flow-community-members.csv", rows);
  };

  const handleExportFinanceCsv = () => {
    const rows: string[][] = [
      [
        "Order ID",
        "Member Name",
        "Email",
        "Plan",
        "Duration",
        "Amount (NGN)",
        "Status",
        "Payment Provider",
        "Reference",
        "Paid At",
        "Activated At",
        "Expires At",
      ],
      ...members
        .filter((item) => item.membership)
        .map((item) => {
          const m = item.membership!;
          return [
            m.order_code || `#${m.id}`,
            item.full_name,
            item.email,
            m.plan_name || m.plan_slug,
            m.duration_label || "",
            String(m.amount_ngn),
            m.status,
            m.payment_provider || "",
            m.payment_reference || "",
            m.paid_at || "",
            m.activated_at || "",
            m.expires_at || "",
          ];
        }),
    ];
    downloadCsv("flow-community-finance.csv", rows);
  };

  if (needsPassword) {
    return (
      <div className="min-h-dvh bg-[#000000] px-4 py-12 text-[#FFFFFF] flex flex-col justify-center">
        <div className="mx-auto w-full max-w-md rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8">
          <Link href="/" aria-label="Return to FLOW Community home">
            <FlowWordmark className="h-5 w-auto text-[#FFFFFF]" />
          </Link>

          <h1 className="font-display mt-6 text-2xl font-bold text-[#FFFFFF]">
            Flow admin login
          </h1>
          <p className="mt-2 text-base leading-6 text-[#C7C7C7]">
            Sign in with your authorized Flow admin email and password to access
            finance analytics, member records, and Telegram bot controls.
          </p>

          <form onSubmit={handleUnlock} className="mt-6 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label htmlFor="admin-email" className="text-sm font-semibold text-[#FFFFFF]">
                Admin email
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                required
                placeholder="workflowafrica100@gmail.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="min-h-12 rounded-lg border border-[#313131] bg-[#000000] px-4 py-3 text-base text-[#FFFFFF] placeholder:text-[#767676]"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="admin-password" className="text-sm font-semibold text-[#FFFFFF]">
                Admin password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="min-h-12 w-full rounded-lg border border-[#313131] bg-[#000000] px-4 py-3 pr-12 text-base text-[#FFFFFF]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[#C7C7C7] hover:text-[#FFFFFF]"
                >
                  {showPassword ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {authError ? (
              <p role="alert" className="flex items-center gap-2 text-sm text-[#FFFFFF]">
                <WarningCircleIcon className="h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </p>
            ) : null}

            <button
              type="submit"
              className="min-h-12 rounded-lg border border-[#FFFFFF] bg-[#FFFFFF] px-4 py-3 text-base font-semibold text-[#000000] hover-invert-btn active:scale-[0.97]"
            >
              Sign in to admin
            </button>
          </form>
        </div>
      </div>
    );
  }

  const finance = overview?.finance;
  const planBreakdown = overview?.plan_breakdown || [];
  const bot = overview?.bot_status;
  const invites = overview?.recent_invites || [];

  return (
    <div className="min-h-dvh bg-[#000000] px-4 sm:px-6 py-8 sm:py-10 text-[#FFFFFF]">
      <div className="mx-auto max-w-6xl">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#1F1F1F]">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="Return to FLOW Community home">
              <FlowWordmark className="h-5 w-auto text-[#FFFFFF]" />
            </Link>
            <span className="rounded-full border border-[#313131] bg-[#181818] px-3 py-1 text-xs font-semibold text-[#C7C7C7]">
              Operations &amp; Finance
            </span>
            {overview?.flw_mode ? (
              <span className="rounded-full border border-[#313131] bg-[#000000] px-3 py-1 text-xs font-semibold uppercase text-[#FFFFFF]">
                Flutterwave: {overview.flw_mode}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportFinanceCsv}
              disabled={!members.length}
              className="inline-flex min-h-10 items-center rounded-lg border border-[#313131] bg-[#181818] px-3 py-2 text-xs sm:text-sm font-semibold text-[#FFFFFF] hover-surface-dark disabled:opacity-40"
            >
              Export Finance CSV
            </button>
            <button
              type="button"
              onClick={handleExportMembersCsv}
              disabled={!filteredMembers.length}
              className="inline-flex min-h-10 items-center rounded-lg border border-[#313131] bg-[#181818] px-3 py-2 text-xs sm:text-sm font-semibold text-[#FFFFFF] hover-surface-dark disabled:opacity-40"
            >
              Export Members CSV
            </button>
            <button
              type="button"
              onClick={() => void reloadAll()}
              className="inline-flex min-h-10 items-center rounded-lg bg-[#FFFFFF] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#000000] hover:bg-[#E5E5E5]"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#313131] bg-[#181818] px-3 py-2 text-xs sm:text-sm font-semibold text-[#C7C7C7] hover-surface-dark"
            >
              <SignOutIcon className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          </div>
        </header>

        {/* Sub-navigation Tabs */}
        <nav aria-label="Admin sections" className="mt-6 flex flex-wrap gap-2">
          {[
            { id: "finance" as AdminTab, label: "Overview & Finance" },
            { id: "members" as AdminTab, label: `Members & Plans (${members.length})` },
            { id: "bot" as AdminTab, label: "Telegram Bot Control" },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-10 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                  active
                    ? "bg-[#FFFFFF] text-[#000000]"
                    : "border border-[#313131] bg-[#181818] text-[#C7C7C7] hover:text-[#FFFFFF]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {notice ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 flex items-center gap-2.5 rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-sm text-[#FFFFFF]"
          >
            {notice.ok ? <CheckIcon className="h-4 w-4 shrink-0" /> : <WarningCircleIcon className="h-4 w-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        ) : null}

        {loading && !overview ? (
          <div className="mt-8 grid gap-4 sm:grid-cols-4">
            <div className="h-28 rounded-2xl border border-[#1F1F1F] bg-[#181818]" />
            <div className="h-28 rounded-2xl border border-[#1F1F1F] bg-[#181818]" />
            <div className="h-28 rounded-2xl border border-[#1F1F1F] bg-[#181818]" />
            <div className="h-28 rounded-2xl border border-[#1F1F1F] bg-[#181818]" />
          </div>
        ) : null}

        {/* TAB 1: OVERVIEW & FINANCE */}
        {activeTab === "finance" && overview ? (
          <div className="mt-6 flex flex-col gap-6">
            {/* KPI Row */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#C7C7C7]">
                  Total Revenue Collected
                </p>
                <p className="font-display mt-2 text-3xl font-bold tabular-nums text-[#FFFFFF]">
                  {formatNaira(finance?.total_revenue_ngn ?? 0)}
                </p>
                <p className="mt-1 text-xs text-[#C7C7C7]">
                  {finance?.paid_orders_count ?? 0} verified paid order(s)
                </p>
              </div>

              <div data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#C7C7C7]">
                  Active Subscription Value
                </p>
                <p className="font-display mt-2 text-3xl font-bold tabular-nums text-[#FFFFFF]">
                  {formatNaira(finance?.active_revenue_ngn ?? 0)}
                </p>
                <p className="mt-1 text-xs text-[#C7C7C7]">
                  {finance?.active_count ?? 0} active member(s)
                </p>
              </div>

              <div data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#C7C7C7]">
                  Pending Checkout Value
                </p>
                <p className="font-display mt-2 text-3xl font-bold tabular-nums text-[#FFFFFF]">
                  {formatNaira(finance?.pending_revenue_ngn ?? 0)}
                </p>
                <p className="mt-1 text-xs text-[#C7C7C7]">
                  {(finance?.pending_payment_count ?? 0) + (finance?.payment_submitted_count ?? 0)} awaiting payment
                </p>
              </div>

              <div data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#C7C7C7]">
                  Telegram Adoption
                </p>
                <p className="font-display mt-2 text-3xl font-bold tabular-nums text-[#FFFFFF]">
                  {finance?.telegram_joined_count ?? 0} / {finance?.active_count ?? 0}
                </p>
                <p className="mt-1 text-xs text-[#C7C7C7]">
                  {finance?.telegram_linked_count ?? 0} linked · {finance?.expired_count ?? 0} expired
                </p>
              </div>
            </div>

            {/* Revenue By Plan Table */}
            <section data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#FFFFFF]">
                    Plan performance &amp; pricing tiers
                  </h2>
                  <p className="mt-1 text-sm text-[#C7C7C7]">
                    Active subscribers, pending conversions, and cumulative Naira revenue per tier.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportFinanceCsv}
                  className="rounded-lg border border-[#FFFFFF] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-[#E5E5E5]"
                >
                  Download Finance CSV
                </button>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#313131] text-xs uppercase text-[#C7C7C7]">
                      <th className="py-2.5 pr-4">Plan Tier</th>
                      <th className="py-2.5 pr-4">Duration</th>
                      <th className="py-2.5 pr-4">Unit Price</th>
                      <th className="py-2.5 pr-4">Active Members</th>
                      <th className="py-2.5 pr-4">Pending</th>
                      <th className="py-2.5">Total Revenue</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planBreakdown.map((tier) => (
                      <tr key={tier.slug} className="border-b border-[#272727] text-[#FFFFFF]">
                        <td className="py-3 pr-4 font-semibold">{tier.name}</td>
                        <td className="py-3 pr-4 text-[#C7C7C7]">{tier.duration_label}</td>
                        <td className="py-3 pr-4 tabular-nums">{formatNaira(tier.price_ngn)}</td>
                        <td className="py-3 pr-4 tabular-nums font-semibold">{tier.active_count}</td>
                        <td className="py-3 pr-4 tabular-nums text-[#C7C7C7]">{tier.pending_count}</td>
                        <td className="py-3 tabular-nums font-bold">{formatNaira(tier.revenue_ngn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Email Notifications Summary */}
            <section data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#FFFFFF]">
                    Operational Email Alerts ({legacyData?.notifyTarget || "workflowafrica100@gmail.com"})
                  </h2>
                  <p className="mt-1 text-sm text-[#C7C7C7]">
                    Gmail SMTP status: {legacyData?.mailConfigured ? "Active (real-time payment & expiry alerts enabled)" : "Waiting on GMAIL_APP_PASSWORD"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyKey === "test-email"}
                  onClick={() => void handleSendTestEmail()}
                  className="inline-flex min-h-10 items-center rounded-xl border border-[#313131] bg-[#000000] px-4 py-2 text-sm font-semibold text-[#FFFFFF] hover-surface-dark disabled:opacity-50"
                >
                  {busyKey === "test-email" ? "Sending..." : "Send test email"}
                </button>
              </div>
            </section>
          </div>
        ) : null}

        {/* TAB 2: MEMBERS & PAYMENTS */}
        {activeTab === "members" ? (
          <section data-hc-border className="mt-6 rounded-2xl border border-[#313131] bg-[#181818] p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "active", label: "Active" },
                    { id: "pending_payment", label: "Pending" },
                    { id: "payment_submitted", label: "Proof submitted" },
                    { id: "expired", label: "Expired" },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                      statusFilter === pill.id
                        ? "bg-[#FFFFFF] text-[#000000]"
                        : "border border-[#313131] bg-[#000000] text-[#C7C7C7] hover:text-[#FFFFFF]"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, email, WhatsApp, @tg, order..."
                className="min-h-10 w-full sm:w-72 rounded-xl border border-[#313131] bg-[#000000] px-3.5 py-2 text-sm text-[#FFFFFF] placeholder:text-[#767676]"
              />
            </div>

            {filteredMembers.length === 0 ? (
              <p className="mt-6 rounded-xl border border-[#313131] bg-[#000000] p-6 text-center text-sm text-[#C7C7C7]">
                No members match your current filter.
              </p>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#313131] text-xs uppercase text-[#C7C7C7]">
                      <th className="py-2.5 pr-4">Order / Joined</th>
                      <th className="py-2.5 pr-4">Member</th>
                      <th className="py-2.5 pr-4">WhatsApp</th>
                      <th className="py-2.5 pr-4">Plan &amp; Amount</th>
                      <th className="py-2.5 pr-4">Telegram</th>
                      <th className="py-2.5 pr-4">Status &amp; Expiry</th>
                      <th className="py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.map((member) => {
                      const m = member.membership;
                      return (
                        <tr key={member.id} className="border-b border-[#272727] align-top text-[#FFFFFF]">
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            <p className="font-mono text-xs font-bold">{m?.order_code || "—"}</p>
                            <p className="mt-1 text-xs text-[#C7C7C7]">{formatDate(member.created_at)}</p>
                          </td>
                          <td className="py-3.5 pr-4">
                            <p className="font-semibold">{member.full_name}</p>
                            <p className="text-xs text-[#C7C7C7]">{member.email}</p>
                          </td>
                          <td className="py-3.5 pr-4 whitespace-nowrap font-medium">{member.whatsapp_phone}</td>
                          <td className="py-3.5 pr-4">
                            {m ? (
                              <>
                                <p className="font-semibold">
                                  {m.plan_name || m.plan_slug} · {formatNaira(m.amount_ngn)}
                                </p>
                                <p className="text-xs text-[#C7C7C7]">
                                  {m.payment_provider || "pending"}
                                  {m.payment_reference ? ` · ${m.payment_reference}` : ""}
                                </p>
                              </>
                            ) : (
                              <span className="text-xs text-[#C7C7C7]">No plan</span>
                            )}
                          </td>
                          <td className="py-3.5 pr-4">
                            {m?.telegram_user_id ? (
                              <>
                                <p className="font-medium">
                                  {m.telegram_username ? `@${m.telegram_username}` : `ID ${m.telegram_user_id}`}
                                </p>
                                <p className="text-xs text-[#C7C7C7]">
                                  Invite: {m.invite_status || "linked"}
                                </p>
                              </>
                            ) : (
                              <span className="text-xs text-[#C7C7C7]">Not linked</span>
                            )}
                          </td>
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            <span className="inline-block rounded-full border border-[#313131] bg-[#000000] px-2.5 py-0.5 text-xs font-semibold">
                              {m ? m.status : "unassigned"}
                            </span>
                            {m?.expires_at ? (
                              <p className="mt-1 text-xs text-[#C7C7C7]">Exp: {formatDate(m.expires_at)}</p>
                            ) : null}
                          </td>
                          <td className="py-3.5 whitespace-nowrap">
                            {m ? (
                              <div className="flex flex-wrap gap-1.5">
                                {m.status !== "active" ? (
                                  <button
                                    type="button"
                                    disabled={busyKey === `status-${m.id}`}
                                    onClick={() => void handleMemberStatus(m.id, "active")}
                                    className="rounded-lg bg-[#FFFFFF] px-2.5 py-1 text-xs font-semibold text-[#000000] hover:bg-[#E5E5E5] disabled:opacity-50"
                                  >
                                    Activate
                                  </button>
                                ) : null}
                                {m.telegram_user_id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBotTargetTgId(String(m.telegram_user_id));
                                      setActiveTab("bot");
                                    }}
                                    className="rounded-lg border border-[#313131] bg-[#000000] px-2.5 py-1 text-xs font-semibold text-[#FFFFFF] hover-surface-dark"
                                  >
                                    Message
                                  </button>
                                ) : null}
                                {m.status === "active" ? (
                                  <button
                                    type="button"
                                    disabled={busyKey === `kick-${m.id}`}
                                    onClick={() => void handleKickMember(m.id, member.full_name)}
                                    className="rounded-lg border border-[#313131] bg-[#000000] px-2.5 py-1 text-xs font-semibold text-[#C7C7C7] hover:text-[#FFFFFF] disabled:opacity-50"
                                  >
                                    Revoke &amp; Kick
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : null}

        {/* TAB 3: TELEGRAM BOT CONTROL */}
        {activeTab === "bot" ? (
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            {/* Left column: Connection & Chat binding */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              <section data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#C7C7C7]">
                      Bot identity
                    </p>
                    <h2 className="font-display mt-1 text-2xl font-bold text-[#FFFFFF]">
                      @{bot?.username || "flowcommunitybot"}
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFFFF] px-3 py-1 text-xs font-bold uppercase text-[#000000]">
                    <ShieldCheckIcon className="h-3.5 w-3.5" />
                    <span>{bot?.configured ? `Connected (${bot.mode})` : "Token needed"}</span>
                  </span>
                </div>

                <dl className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-[#272727] pt-4 text-sm">
                  <div>
                    <dt className="text-xs text-[#C7C7C7]">Target Community Chat</dt>
                    <dd className="mt-1 font-semibold text-[#FFFFFF] break-all">
                      {bot?.target_chat_title || bot?.target_chat_id || "Not connected yet"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#C7C7C7]">Webhook</dt>
                    <dd className="mt-1 font-semibold text-[#FFFFFF] break-all">
                      {bot?.webhook_url ? "Registered" : "Local polling"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#C7C7C7]">Last Expiry Check</dt>
                    <dd className="mt-1 font-semibold text-[#FFFFFF]">
                      {formatDate(bot?.last_expiry_sweep_at)}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Target Private Group / Channel Binding */}
              <section data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-6">
                <h2 className="font-display text-xl font-bold text-[#FFFFFF]">
                  Connect private Telegram group or channel
                </h2>
                <p className="mt-1 text-sm leading-6 text-[#C7C7C7]">
                  Add <span className="font-semibold text-[#FFFFFF]">@{bot?.username || "flowcommunitybot"}</span> as an
                  Administrator in your private group or channel with{" "}
                  <span className="font-semibold text-[#FFFFFF]">Invite Users via Link</span> and{" "}
                  <span className="font-semibold text-[#FFFFFF]">Ban Users</span> permissions. Then send{" "}
                  <code className="text-[#FFFFFF]">/bind</code> in the group (or forward any channel post directly to the bot) to link it automatically, or enter its <code className="text-[#FFFFFF]">-100...</code> ID below.
                </p>

                {bot?.detected_chats?.length ? (
                  <div className="mt-4 flex flex-col gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#C7C7C7]">
                      Auto-detected Telegram chats
                    </p>
                    {bot.detected_chats.map((chat) => (
                      <div
                        key={chat.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#313131] bg-[#000000] px-4 py-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#FFFFFF]">{chat.title}</p>
                          <p className="text-xs text-[#C7C7C7]">
                            ID: {chat.id} · {chat.type}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSaveBotChat(undefined, chat.id, chat.title, chat.type)}
                          className="rounded-lg bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#000000] hover:bg-[#E5E5E5]"
                        >
                          Use this chat
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}

                <form onSubmit={(e) => void handleSaveBotChat(e)} className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="tg-chat-id" className="block text-xs font-semibold uppercase text-[#C7C7C7]">
                      Target Chat ID
                    </label>
                    <input
                      id="tg-chat-id"
                      type="text"
                      value={chatIdInput}
                      onChange={(e) => setChatIdInput(e.target.value)}
                      placeholder="-1001234567890"
                      className="mt-1.5 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-3.5 py-2 text-sm text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="tg-chat-title" className="block text-xs font-semibold uppercase text-[#C7C7C7]">
                      Label (optional)
                    </label>
                    <input
                      id="tg-chat-title"
                      type="text"
                      value={chatTitleInput}
                      onChange={(e) => setChatTitleInput(e.target.value)}
                      placeholder="Flow Builders Private"
                      className="mt-1.5 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-3.5 py-2 text-sm text-[#FFFFFF]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={busyKey === "bot-config"}
                      className="inline-flex min-h-11 items-center rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#000000] hover:bg-[#E5E5E5] disabled:opacity-50"
                    >
                      {busyKey === "bot-config" ? "Testing..." : "Save Chat ID & Send Verification"}
                    </button>
                  </div>
                </form>
              </section>

              {/* Webhook vs Polling + Expiry Control */}
              <section data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-6">
                <h2 className="font-display text-xl font-bold text-[#FFFFFF]">
                  Expiry enforcement &amp; production webhook
                </h2>
                <p className="mt-1 text-sm text-[#C7C7C7]">
                  The FastAPI scheduler runs automatically every 5 minutes, warning members{" "}
                  {bot?.expiry_warning_hours || 48}h before expiration and locking out expired accounts.
                </p>

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={busyKey === "expiry-sweep"}
                    onClick={() => void handleRunExpirySweep()}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#000000] hover:bg-[#E5E5E5] disabled:opacity-50"
                  >
                    <ClockIcon className="h-4 w-4" />
                    <span>{busyKey === "expiry-sweep" ? "Running..." : "Run Expiry & Lockout Sweep Now"}</span>
                  </button>
                </div>

                <div className="mt-6 border-t border-[#272727] pt-5">
                  <label htmlFor="tg-webhook-url" className="block text-xs font-semibold uppercase text-[#C7C7C7]">
                    Production Webhook URL (HTTPS only)
                  </label>
                  <div className="mt-2 flex flex-col sm:flex-row gap-2">
                    <input
                      id="tg-webhook-url"
                      type="url"
                      value={webhookUrlInput}
                      onChange={(e) => setWebhookUrlInput(e.target.value)}
                      placeholder="https://api.yourdomain.com/api/v1/telegram/webhook"
                      className="min-h-11 flex-1 rounded-xl border border-[#313131] bg-[#000000] px-3.5 py-2 text-sm text-[#FFFFFF]"
                    />
                    <button
                      type="button"
                      disabled={busyKey === "webhook-set"}
                      onClick={() => void handleWebhookAction("set")}
                      className="min-h-11 rounded-xl border border-[#FFFFFF] bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#000000]"
                    >
                      Set Webhook
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === "webhook-delete"}
                      onClick={() => void handleWebhookAction("delete")}
                      className="min-h-11 rounded-xl border border-[#313131] bg-[#000000] px-4 py-2 text-sm font-semibold text-[#C7C7C7]"
                    >
                      Use Polling
                    </button>
                  </div>
                </div>
              </section>
            </div>

            {/* Right column: Messaging + Recent Invite Audit Log */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <section data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-6">
                <div className="flex items-center gap-2">
                  <UsersIcon className="h-5 w-5 text-[#FFFFFF]" />
                  <h2 className="font-display text-xl font-bold text-[#FFFFFF]">
                    Send message via bot
                  </h2>
                </div>
                <p className="mt-1 text-sm text-[#C7C7C7]">
                  Send a direct DM to one Telegram User ID, or leave blank to broadcast to all active linked members.
                </p>

                <form onSubmit={handleSendBotMessage} className="mt-4 flex flex-col gap-3">
                  <div>
                    <label htmlFor="bot-target-id" className="block text-xs font-semibold uppercase text-[#C7C7C7]">
                      Target Telegram User ID (optional)
                    </label>
                    <input
                      id="bot-target-id"
                      type="text"
                      value={botTargetTgId}
                      onChange={(e) => setBotTargetTgId(e.target.value)}
                      placeholder="Leave blank to broadcast to active members"
                      className="mt-1.5 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-3.5 py-2 text-sm text-[#FFFFFF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="bot-message-text" className="block text-xs font-semibold uppercase text-[#C7C7C7]">
                      Message
                    </label>
                    <textarea
                      id="bot-message-text"
                      rows={4}
                      required
                      value={botMessageText}
                      onChange={(e) => setBotMessageText(e.target.value)}
                      placeholder="Announcement or renewal notice..."
                      className="mt-1.5 w-full rounded-xl border border-[#313131] bg-[#000000] px-3.5 py-2.5 text-sm text-[#FFFFFF]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyKey === "bot-msg"}
                    className="min-h-11 rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#000000] hover:bg-[#E5E5E5] disabled:opacity-50"
                  >
                    {busyKey === "bot-msg"
                      ? "Sending..."
                      : botTargetTgId.trim()
                        ? "Send Direct Message"
                        : "Broadcast to Active Members"}
                  </button>
                </form>
              </section>

              <section data-hc-border className="rounded-2xl border border-[#313131] bg-[#181818] p-6">
                <h2 className="font-display text-lg font-bold text-[#FFFFFF]">
                  Recent Telegram Invite Links
                </h2>
                {invites.length === 0 ? (
                  <p className="mt-3 text-sm text-[#C7C7C7]">
                    No private community invite links have been generated yet.
                  </p>
                ) : (
                  <ul className="mt-4 flex flex-col gap-3">
                    {invites.map((inv) => (
                      <li
                        key={inv.id}
                        className="rounded-xl border border-[#272727] bg-[#000000] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#FFFFFF]">
                            {inv.full_name} ({inv.order_code})
                          </span>
                          <span className="rounded-full border border-[#313131] px-2 py-0.5 font-semibold uppercase">
                            {inv.status}
                          </span>
                        </div>
                        <p className="mt-1 text-[#C7C7C7]">
                          TG ID: {inv.telegram_user_id} · {formatDate(inv.created_at)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
