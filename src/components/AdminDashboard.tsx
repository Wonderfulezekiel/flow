"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FlowWordmark } from "./FlowWordmark";
import { CheckIcon, WarningCircleIcon } from "./Icons";
import type { SignupRecord } from "@/lib/signups";

interface AdminPayload {
  ok: boolean;
  passwordRequired?: boolean;
  notifyTarget?: string;
  mailConfigured?: boolean;
  mailProvider?: string;
  total?: number;
  signups?: SignupRecord[];
  error?: string;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState("");

  const [data, setData] = useState<AdminPayload | null>(null);
  const [query, setQuery] = useState("");
  const [testState, setTestState] = useState<{
    running: boolean;
    message: string;
    ok: boolean | null;
  }>({ running: false, message: "", ok: null });
  const [deleteBusyId, setDeleteBusyId] = useState<string>("");

  const fetchSignups = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await fetch(`/api/admin/signups?t=${Date.now()}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as AdminPayload;
      if (res.status === 401 && json.passwordRequired) {
        setNeedsPassword(true);
        setData(null);
      } else if (res.ok && json.ok) {
        setNeedsPassword(false);
        setData(json);
      }
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(`/api/admin/signups?t=${Date.now()}`, {
          cache: "no-store",
        });
        const json = (await res.json()) as AdminPayload;
        if (cancelled) return;
        if (res.status === 401 && json.passwordRequired) {
          setNeedsPassword(true);
          setData(null);
        } else if (res.ok && json.ok) {
          setNeedsPassword(false);
          setData(json);
        }
      } catch {
        if (!cancelled) setData(null);
      } finally {
        inFlight = false;
        if (!cancelled) setLoading(false);
      }
    };

    void load();

    // Real-time background sync every 5 seconds while the tab is visible.
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void load();
      }
    }, 5000);

    const onVisibility = () => {
      if (!document.hidden) {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    const res = await fetch("/api/admin/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: passwordInput }),
    });
    const json = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || !json.ok) {
      setAuthError(json.error || "Incorrect admin password.");
      return;
    }
    setPasswordInput("");
    await fetchSignups();
  };

  const handleLock = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    await fetchSignups();
  };

  const handleSendTest = async () => {
    setTestState({ running: true, message: "", ok: null });
    try {
      const res = await fetch("/api/admin/test-email", { method: "POST" });
      const json = (await res.json()) as {
        ok?: boolean;
        detail?: string;
        error?: string;
      };
      setTestState({
        running: false,
        ok: Boolean(json.ok),
        message:
          json.detail ||
          json.error ||
          "Check your email configuration and try again.",
      });
    } catch {
      setTestState({
        running: false,
        ok: false,
        message: "Connection failed while sending test notification.",
      });
    }
  };

  const handleDelete = async (id: string, email: string) => {
    setDeleteBusyId(id);
    try {
      const res = await fetch(
        `/api/admin/signups?id=${encodeURIComponent(id)}&email=${encodeURIComponent(email)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        await fetchSignups(false);
      }
    } finally {
      setDeleteBusyId("");
    }
  };

  const handleExportCsv = () => {
    const rows = data?.signups || [];
    const lines = [
      ["Email", "Joined At", "Notification Status", "Detail"].join(","),
      ...rows.map((r) =>
        [
          escapeCsvCell(r.email),
          escapeCsvCell(r.joinedAt),
          escapeCsvCell(r.notificationStatus),
          escapeCsvCell(r.notificationDetail),
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "flow-community-signups.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const filtered = (data?.signups || []).filter((item) =>
    item.email.toLowerCase().includes(query.trim().toLowerCase())
  );

  if (needsPassword) {
    return (
      <div className="min-h-dvh bg-[#000000] px-4 py-12 text-[#FFFFFF] flex flex-col justify-center">
        <div className="mx-auto w-full max-w-md rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8">
          <Link href="/" aria-label="Return to FLOW Community home">
            <FlowWordmark className="h-5 w-auto text-[#FFFFFF]" />
          </Link>

          <h1 className="font-display mt-6 text-2xl font-bold text-[#FFFFFF]">
            Flow admin access
          </h1>
          <p className="mt-2 text-base leading-6 text-[#C7C7C7]">
            Enter the admin password configured for this deployment to view
            registered member emails.
          </p>

          <form onSubmit={handleUnlock} className="mt-6 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <label
                htmlFor="admin-password"
                className="text-sm font-semibold text-[#FFFFFF]"
              >
                Admin password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="min-h-12 rounded-lg border border-[#313131] bg-[#000000] px-4 py-3 text-base text-[#FFFFFF]"
              />
            </div>

            {authError && (
              <p className="flex items-center gap-2 text-sm text-[#FCA5A5]">
                <WarningCircleIcon className="h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </p>
            )}

            <button
              type="submit"
              className="min-h-12 rounded-lg border border-[#FFFFFF] bg-[#FFFFFF] px-4 py-3 text-base font-semibold text-[#000000] hover-invert-btn active:scale-[0.97]"
            >
              Unlock admin
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#000000] px-4 sm:px-6 py-8 sm:py-12 text-[#FFFFFF]">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4 pb-8">
          <div className="flex items-center gap-4">
            <Link href="/" aria-label="Return to FLOW Community home">
              <FlowWordmark className="h-5 w-auto text-[#FFFFFF]" />
            </Link>
            <span className="rounded-full border border-[#313131] bg-[#181818] px-3 py-1 text-xs font-semibold text-[#C7C7C7]">
              Admin
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex min-h-10 items-center rounded-lg border border-[#313131] bg-[#181818] px-3 py-2 text-sm font-semibold text-[#FFFFFF] hover-surface-dark"
            >
              Landing page
            </Link>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data?.signups?.length}
              className="inline-flex min-h-10 items-center rounded-lg border border-[#313131] bg-[#181818] px-3 py-2 text-sm font-semibold text-[#FFFFFF] hover-surface-dark disabled:opacity-50"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void fetchSignups()}
              className="inline-flex min-h-10 items-center rounded-lg border border-[#FFFFFF] bg-[#FFFFFF] px-3 py-2 text-sm font-semibold text-[#000000] hover-invert-btn active:scale-[0.97]"
            >
              Refresh
            </button>
            {data?.passwordRequired && (
              <button
                type="button"
                onClick={handleLock}
                className="inline-flex min-h-10 items-center rounded-lg border border-[#313131] bg-[#181818] px-3 py-2 text-sm font-semibold text-[#C7C7C7] hover-surface-dark"
              >
                Lock
              </button>
            )}
          </div>
        </header>

        <main id="main-content" className="flex flex-col gap-6">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#FFFFFF]">
              Member signups
            </h1>
            <p className="mt-2 text-base text-[#C7C7C7]">
              Every email submitted on the landing page is listed below and routed
              to{" "}
              <span className="font-semibold text-[#FFFFFF]">
                {data?.notifyTarget || "workflowafrica100@gmail.com"}
              </span>
              .
            </p>
          </div>

          {/* Summary bar */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div
              data-hc-border
              className="rounded-xl border border-[#313131] bg-[#181818] p-5"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-[#C7C7C7]">
                Total joined
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-[#FFFFFF]">
                {loading ? "..." : data?.total ?? 0}
              </p>
            </div>

            <div
              data-hc-border
              className="rounded-xl border border-[#313131] bg-[#181818] p-5"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-[#C7C7C7]">
                Notification inbox
              </p>
              <p className="mt-2 break-all text-base font-semibold text-[#FFFFFF]">
                {data?.notifyTarget || "workflowafrica100@gmail.com"}
              </p>
            </div>

            <div
              data-hc-border
              className="rounded-xl border border-[#313131] bg-[#181818] p-5"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-[#C7C7C7]">
                Gmail delivery
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-base font-semibold text-[#FFFFFF]">
                  {data?.mailConfigured ? "Active" : "Needs app password"}
                </span>
                <button
                  type="button"
                  onClick={handleSendTest}
                  disabled={testState.running}
                  className="inline-flex min-h-9 items-center rounded-lg border border-[#313131] bg-[#272727] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#313131] active:scale-[0.97]"
                >
                  {testState.running ? "Testing" : "Send test"}
                </button>
              </div>
            </div>
          </div>

          {testState.message && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-3 rounded-xl border border-[#313131] bg-[#181818] p-4 text-sm"
            >
              {testState.ok ? (
                <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#FFFFFF]" />
              ) : (
                <WarningCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#FCA5A5]" />
              )}
              <span className={testState.ok ? "text-[#FFFFFF]" : "text-[#FCA5A5]"}>
                {testState.message}
              </span>
            </div>
          )}

          {!loading && data && !data.mailConfigured && (
            <div
              data-hc-border
              className="rounded-xl border border-[#313131] bg-[#181818] p-6"
            >
              <h2 className="text-lg font-bold text-[#FFFFFF]">
                Connect Gmail alerts to workflowafrica100@gmail.com
              </h2>
              <p className="mt-2 text-base leading-6 text-[#C7C7C7]">
                Signups are already saving cleanly here. To receive instant email
                alerts inside Gmail whenever someone clicks Join, add your 16
                character Google App Password to environment variables:
              </p>
              <ol className="mt-4 flex flex-col gap-2 text-sm text-[#C7C7C7] list-decimal list-inside">
                <li>
                  Turn on 2 Step Verification in the Google Account for{" "}
                  <span className="text-[#FFFFFF] font-semibold">
                    workflowafrica100@gmail.com
                  </span>
                  .
                </li>
                <li>
                  Create an App Password in Google Account Security and copy the
                  16 characters.
                </li>
                <li>
                  Set <code className="text-[#FFFFFF]">GMAIL_USER=workflowafrica100@gmail.com</code>{" "}
                  and <code className="text-[#FFFFFF]">GMAIL_APP_PASSWORD=...</code>{" "}
                  in <code className="text-[#FFFFFF]">.env.local</code> (and in
                  your hosting dashboard), then restart and click Send test above.
                </li>
              </ol>
            </div>
          )}

          {/* Filter search + member list */}
          <div
            data-hc-border
            className="rounded-2xl border border-[#313131] bg-[#181818] p-4 sm:p-6"
          >
            <search>
              <form
                onSubmit={(e) => e.preventDefault()}
                className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <label
                  htmlFor="signup-search"
                  className="text-sm font-semibold text-[#FFFFFF]"
                >
                  Filter members by email
                </label>
                <input
                  id="signup-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search email addresses"
                  className="min-h-11 w-full sm:w-72 rounded-lg border border-[#313131] bg-[#000000] px-4 py-2 text-base text-[#FFFFFF] placeholder:text-[#8E8E8E]"
                />
              </form>
            </search>

            <div className="mt-6">
              {loading ? (
                <div className="flex flex-col gap-3" aria-busy="true">
                  <div className="h-14 w-full rounded-lg bg-[#272727]" />
                  <div className="h-14 w-full rounded-lg bg-[#272727]" />
                  <div className="h-14 w-full rounded-lg bg-[#272727]" />
                </div>
              ) : filtered.length === 0 ? (
                <div className="rounded-xl border border-[#313131] bg-[#000000] p-8 text-center">
                  <p className="text-base font-semibold text-[#FFFFFF]">
                    {data?.total
                      ? "No email addresses match that filter."
                      : "No members have signed up yet."}
                  </p>
                  <p className="mt-2 text-sm text-[#C7C7C7]">
                    When someone submits their email on the landing page, it
                    appears here immediately.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col">
                  <div
                    aria-hidden="true"
                    className="hidden sm:grid sm:grid-cols-12 sm:gap-4 border-b border-[#313131] pb-3 text-xs uppercase tracking-wider text-[#C7C7C7] font-semibold"
                  >
                    <span className="col-span-5">Email</span>
                    <span className="col-span-3">Joined</span>
                    <span className="col-span-2">Gmail alert</span>
                    <span className="col-span-2 text-right">Action</span>
                  </div>

                  <ul className="divide-y divide-[#272727]" role="list">
                    {filtered.map((item) => (
                      <li
                        key={item.id}
                        className="grid grid-cols-1 gap-2 py-4 sm:grid-cols-12 sm:items-center sm:gap-4"
                      >
                        <div className="sm:col-span-5 break-all text-base font-medium text-[#FFFFFF]">
                          {item.email}
                        </div>
                        <div className="sm:col-span-3 text-sm tabular-nums text-[#C7C7C7]">
                          {formatDate(item.joinedAt)}
                        </div>
                        <div className="sm:col-span-2">
                          <span
                            title={item.notificationDetail}
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              item.notificationStatus === "sent"
                                ? "border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]"
                                : item.notificationStatus === "failed"
                                ? "border-[#FCA5A5] text-[#FCA5A5]"
                                : "border-[#313131] text-[#C7C7C7]"
                            }`}
                          >
                            {item.notificationStatus === "sent"
                              ? "Sent"
                              : item.notificationStatus === "failed"
                              ? "Failed"
                              : "Saved locally"}
                          </span>
                        </div>
                        <div className="sm:col-span-2 sm:text-right">
                          <button
                            type="button"
                            disabled={deleteBusyId === item.id}
                            onClick={() => void handleDelete(item.id, item.email)}
                            className="inline-flex min-h-9 items-center rounded-lg border border-[#313131] px-3 py-1.5 text-xs font-semibold text-[#C7C7C7] hover:bg-[#272727] hover:text-[#FFFFFF]"
                          >
                            {deleteBusyId === item.id ? "Removing" : "Remove"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
