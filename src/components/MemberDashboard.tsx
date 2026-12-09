"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FlowWordmark } from "@/components/FlowWordmark";
import {
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  ShieldCheckIcon,
  SignOutIcon,
  UsersIcon,
  WarningCircleIcon,
} from "@/components/Icons";
import {
  changePendingPlan,
  completeMemberOnboarding,
  fetchMemberMe,
  fetchTelegramActivation,
  initializeFlutterwavePayment,
  submitPaymentNotice,
  updateMemberProfile,
  verifyFlutterwavePayment,
  type MemberMeResponse,
  type PaymentMethod,
} from "@/lib/flowApi";
import {
  DEFAULT_PLANS,
  formatNaira,
  getPlanBySlug,
  isPlanSlug,
  type PlanSlug,
} from "@/lib/plans";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type MobileTab = "membership" | "account";

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "Just now";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function MemberDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackStatus = searchParams.get("status");
  const callbackTxRef = searchParams.get("tx_ref");
  const callbackTxId = searchParams.get("transaction_id");
  const queryPlan = searchParams.get("plan");

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [data, setData] = useState<MemberMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [renewalReceivedAt, setRenewalReceivedAt] = useState(() => Date.now());
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<MobileTab>("membership");
  const [paymentReference, setPaymentReference] = useState("");
  const [showProofForm, setShowProofForm] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Profile / onboarding edit state
  const [fullName, setFullName] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [onboardingPlan, setOnboardingPlan] = useState<PlanSlug>(
    isPlanSlug(queryPlan) ? queryPlan : "monthly",
  );

  const callbackHandledRef = useRef(false);
  const planQueryHandledRef = useRef(false);

  const renewal = data?.renewal;
  const expiresAt = renewal?.expires_at ?? data?.membership?.expires_at;
  const expiryTime = expiresAt ? Date.parse(expiresAt) : NaN;
  const serverTime = renewal?.server_now ? Date.parse(renewal.server_now) : NaN;
  const effectiveNow = Number.isFinite(serverTime)
    ? serverTime + Math.max(0, clockNow - renewalReceivedAt)
    : clockNow;
  const effectiveExpired = data?.membership?.status === "expired" || (
    data?.membership?.status === "active" && (
      renewal?.is_expired === true || (Number.isFinite(expiryTime) && expiryTime <= effectiveNow)
    )
  );
  const expiresSoon = !effectiveExpired && data?.membership?.status === "active" && (
    renewal?.expires_soon === true || (
      Number.isFinite(expiryTime) && expiryTime - effectiveNow <= (renewal?.warning_hours ?? 48) * 3_600_000
    )
  );

  const flwMode = (process.env.NEXT_PUBLIC_FLW_MODE || "test").toLowerCase();

  const applyDashboardPayload = (payload: MemberMeResponse) => {
    setData(payload);
    setRenewalReceivedAt(Date.now());
    setClockNow(Date.now());
    setFullName(payload.profile?.full_name ?? "");
    setWhatsappPhone(payload.profile?.whatsapp_phone ?? "");
    if (payload.membership?.plan_slug) {
      setOnboardingPlan(payload.membership.plan_slug);
    }
  };

  const loadDashboard = async (token: string) => {
    setLoadError(null);
    try {
      const res = await fetchMemberMe(token);
      applyDashboardPayload(res);
      return res;
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : "Could not load your membership right now.",
      );
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseBrowserClient();

    const syncMember = async (token: string) => {
      setLoadError(null);
      try {
        const res = await fetchMemberMe(token);
        if (!active) return null;
        setData(res);
        setRenewalReceivedAt(Date.now());
        setClockNow(Date.now());
        setFullName(res.profile?.full_name ?? "");
        setWhatsappPhone(res.profile?.whatsapp_phone ?? "");
        if (res.membership?.plan_slug) {
          setOnboardingPlan(res.membership.plan_slug);
        }
        return res;
      } catch (err) {
        if (!active) return null;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Could not load your membership right now.",
        );
        return null;
      } finally {
        if (active) setLoading(false);
      }
    };

    const bootstrap = async () => {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!active) return;
      const session = sessionData.session;
      if (!session) {
        router.replace("/login");
        return;
      }

      const token = session.access_token;
      setAccessToken(token);

      // 1. Handle Flutterwave redirect callback automatically if present
      if ((callbackTxId || callbackStatus) && !callbackHandledRef.current) {
        callbackHandledRef.current = true;
        if (callbackStatus === "cancelled" || callbackStatus === "failed") {
          setActionError("Payment was cancelled or did not complete. You can try again below.");
          router.replace("/dashboard");
        } else if (callbackTxId) {
          setVerifyingPayment(true);
          try {
            const verified = await verifyFlutterwavePayment(token, {
              transaction_id: callbackTxId,
              tx_ref: callbackTxRef ?? undefined,
            });
            if (!active) return;
            setActionNotice("Payment verified. Generate or open your Telegram invite below.");
            await syncMember(token);
            if (verified.membership) {
              setData((prev) =>
                prev
                  ? {
                      ...prev,
                      membership: verified.membership,
                      plan: verified.plan,
                      telegram_activation: verified.telegram_activation ?? prev.telegram_activation,
                    }
                  : prev,
              );
            }
            router.replace("/dashboard");
            return;
          } catch (err) {
            if (!active) return;
            setActionError(
              err instanceof Error
                ? err.message
                : "Could not verify payment automatically. Please retry or submit proof below.",
            );
            router.replace("/dashboard");
          } finally {
            if (active) setVerifyingPayment(false);
          }
        }
      }

      const loaded = await syncMember(token);
      if (!active || !loaded) return;

      // 2. If signed-in user clicked a plan from Landing Page while unpaid, switch pending plan seamlessly
      if (
        isPlanSlug(queryPlan) &&
        !planQueryHandledRef.current &&
        loaded.membership &&
        loaded.membership.status === "pending_payment" &&
        loaded.membership.plan_slug !== queryPlan
      ) {
        planQueryHandledRef.current = true;
        try {
          const updated = await changePendingPlan(token, queryPlan);
          if (!active) return;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  membership: updated.membership,
                  plan: updated.plan,
                }
              : prev,
          );
          setActionNotice(`Selected plan updated to ${updated.plan.name}.`);
          router.replace("/dashboard");
        } catch {
          // Ignore silent switch error
        }
      }
    };

    void bootstrap();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session) {
        router.replace("/login");
        return;
      }
      setAccessToken(session.access_token);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [callbackStatus, callbackTxId, callbackTxRef, queryPlan, router]);

  // Refresh membership/renewal metadata without overwriting unsaved profile fields.
  useEffect(() => {
    if (!accessToken || loading || actionBusy || verifyingPayment) return;
    let cancelled = false;
    let inFlight = false;
    let lastAttempt = 0;
    let controller: AbortController | null = null;
    let requestTimeout: number | undefined;

    const refresh = async () => {
      const now = Date.now();
      setClockNow(now);
      if (document.hidden || inFlight || now - lastAttempt < 15_000) return;
      lastAttempt = now;
      inFlight = true;
      const requestController = new AbortController();
      controller = requestController;
      requestTimeout = window.setTimeout(() => requestController.abort(), 20_000);
      try {
        const payload = await fetchMemberMe(accessToken, requestController.signal);
        if (!cancelled) {
          setData(payload);
          setRenewalReceivedAt(Date.now());
          setClockNow(Date.now());
        }
      } catch {
        // Retain the last good payload during transient background failures.
      } finally {
        window.clearTimeout(requestTimeout);
        controller = null;
        inFlight = false;
      }
    };
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const interval = window.setInterval(onVisible, 30_000);
    return () => {
      cancelled = true;
      controller?.abort();
      window.clearTimeout(requestTimeout);
      window.clearInterval(interval);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [accessToken, loading, actionBusy, verifyingPayment]);

  // Auto-sync Telegram activation/invite status when returning to tab or while awaiting community join
  useEffect(() => {
    const status = data?.membership?.status;
    const inviteStatus = data?.telegram_activation?.invite_status;
    if (!accessToken || status !== "active" || effectiveExpired || inviteStatus === "approved") {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let lastAttempt = 0;
    const syncActivation = async () => {
      const now = Date.now();
      if (cancelled || inFlight || document.hidden || now - lastAttempt < 6000) return;
      lastAttempt = now;
      inFlight = true;
      try {
        const res = await fetchTelegramActivation(accessToken);
        if (!cancelled) {
          setData((prev) => (prev ? { ...prev, telegram_activation: res } : prev));
        }
      } catch {
        // Ignore transient background refresh errors
      } finally {
        inFlight = false;
      }
    };

    const onVisible = () => {
      if (!document.hidden) {
        void syncActivation();
      }
    };
    window.addEventListener("focus", syncActivation);
    document.addEventListener("visibilitychange", onVisible);
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        void syncActivation();
      }
    }, 6000);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", syncActivation);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(interval);
    };
  }, [accessToken, data?.membership?.status, data?.telegram_activation?.invite_status, effectiveExpired]);

  const handleSignOut = async () => {
    const supabase = getSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const handleCompleteProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken) return;
    setActionError(null);
    setActionNotice(null);

    if (fullName.trim().length < 2) {
      setActionError("Please enter your full name.");
      return;
    }
    if (whatsappPhone.replace(/\D/g, "").length < 7) {
      setActionError("Please enter a valid WhatsApp phone number.");
      return;
    }

    setActionBusy(true);
    try {
      await completeMemberOnboarding(accessToken, {
        full_name: fullName.trim(),
        whatsapp_phone: whatsappPhone.trim(),
        plan_slug: onboardingPlan,
      });
      await loadDashboard(accessToken);
      setActionNotice("Profile saved.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setActionBusy(false);
    }
  };

  const handlePlanSwitch = async (slug: PlanSlug) => {
    if (!accessToken || !data?.membership || data.membership.plan_slug === slug) return;
    setActionError(null);
    setActionNotice(null);
    setActionBusy(true);
    try {
      const res = await changePendingPlan(accessToken, slug);
      setData((prev) =>
        prev
          ? {
              ...prev,
              membership: res.membership,
              plan: res.plan,
            }
          : prev,
      );
      setActionNotice(`Plan switched to ${res.plan.name}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update plan.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleFlutterwavePay = async (paymentMethod: PaymentMethod = "banktransfer") => {
    if (!accessToken || !data?.membership) return;
    setActionError(null);
    setActionNotice(null);
    setActionBusy(true);
    try {
      const res = await initializeFlutterwavePayment(accessToken, data.membership.plan_slug, paymentMethod);
      window.location.assign(res.checkout_url);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Unable to start Flutterwave checkout.",
      );
      setActionBusy(false);
    }
  };

  const handleRefreshActivation = async () => {
    if (!accessToken) return;
    setActionError(null);
    setActionBusy(true);
    try {
      const res = await fetchTelegramActivation(accessToken);
      setData((prev) => (prev ? { ...prev, telegram_activation: res } : prev));
      setActionNotice("Telegram access link refreshed.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not refresh Telegram status.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleProofSubmit = async (event?: React.FormEvent) => {
    if (event) event.preventDefault();
    if (!accessToken || !data?.membership) return;
    setActionError(null);
    setActionNotice(null);
    setActionBusy(true);
    try {
      const res = await submitPaymentNotice(accessToken, {
        plan_slug: data.membership.plan_slug,
        payment_reference: paymentReference.trim() || undefined,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              membership: res.membership,
              plan: res.plan,
            }
          : prev,
      );
      setShowProofForm(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not submit proof of payment.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken) return;
    setActionError(null);
    setActionNotice(null);

    if (fullName.trim().length < 2) {
      setActionError("Please enter your full name.");
      return;
    }
    if (whatsappPhone.replace(/\D/g, "").length < 7) {
      setActionError("Please enter a valid WhatsApp phone number.");
      return;
    }

    setActionBusy(true);
    try {
      const res = await updateMemberProfile(accessToken, {
        full_name: fullName.trim(),
        whatsapp_phone: whatsappPhone.trim(),
      });
      setData((prev) => (prev ? { ...prev, profile: res.profile } : prev));
      setActionNotice("Contact details updated.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setActionBusy(false);
    }
  };

  const plans = data?.plans?.length ? data.plans : DEFAULT_PLANS;
  const profile = data?.profile ?? null;
  const membership = data?.membership ?? null;
  const activePlan =
    data?.plan ?? (membership ? getPlanBySlug(membership.plan_slug, plans) : plans[0]);
  const tg = data?.telegram_activation ?? null;

  return (
    <div className="min-h-dvh flex flex-col bg-[#000000] text-[#FFFFFF] pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-12">
      {/* Compact app header */}
      <header className="sticky top-0 z-30 border-b border-[#1F1F1F] bg-[#000000]/95 backdrop-blur-md px-4 sm:px-6 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              aria-label="FLOW Community home"
              className="inline-flex min-h-10 items-center text-[#FFFFFF]"
            >
              <FlowWordmark className="h-4 w-auto" />
            </Link>
            <span className="hidden sm:inline-block text-xs font-semibold uppercase tracking-[0.08em] text-[#767676]">
              Member App
            </span>
            {flwMode === "test" ? (
              <span className="rounded-full border border-[#313131] bg-[#181818] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#C7C7C7]">
                Test mode
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            data-hc-border
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#313131] bg-[#181818] px-3.5 py-2 text-sm font-semibold text-[#FFFFFF] hover-surface-dark active:scale-[0.98]"
          >
            <SignOutIcon className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 pt-5 sm:pt-8">
        {verifyingPayment ? (
          <section
            data-hc-border
            aria-live="polite"
            className="mx-auto max-w-lg rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8"
          >
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C7C7C7]">
              Flutterwave confirmation
            </p>
            <h1 className="font-display mt-2 text-2xl font-bold text-[#FFFFFF]">
              Verifying your payment...
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#C7C7C7]">
              Please wait while we verify your transaction with Flutterwave and
              prepare your Telegram community activation link.
            </p>
          </section>
        ) : loading ? (
          <div className="grid gap-4 md:grid-cols-12" aria-busy="true" aria-label="Loading dashboard">
            <div className="md:col-span-7 h-72 rounded-2xl border border-[#1F1F1F] bg-[#181818]" />
            <div className="md:col-span-5 h-72 rounded-2xl border border-[#1F1F1F] bg-[#181818]" />
          </div>
        ) : loadError ? (
          <section
            role="alert"
            data-hc-border
            className="mx-auto max-w-lg rounded-2xl border border-[#313131] bg-[#181818] p-6"
          >
            <div className="flex items-start gap-3">
              <WarningCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#FFFFFF]" />
              <div>
                <h1 className="font-display text-xl font-bold text-[#FFFFFF]">
                  Connection interrupted
                </h1>
                <p className="mt-2 text-sm leading-6 text-[#C7C7C7]">{loadError}</p>
                <button
                  type="button"
                  onClick={() => accessToken && void loadDashboard(accessToken)}
                  className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#000000]"
                >
                  Retry
                </button>
              </div>
            </div>
          </section>
        ) : !profile || !membership ? (
          <section
            data-hc-border
            className="mx-auto max-w-xl rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8"
          >
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C7C7C7]">
              Finish setup
            </p>
            <h1 className="font-display mt-2 text-2xl font-bold text-[#FFFFFF]">
              Complete your community profile
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#C7C7C7]">
              Add your WhatsApp number and choose a membership plan so you can
              complete payment and unlock Telegram community access.
            </p>

            <form onSubmit={handleCompleteProfile} className="mt-6 grid gap-4">
              <div>
                <label htmlFor="setup-name" className="block text-sm font-semibold text-[#FFFFFF]">
                  Full name
                </label>
                <input
                  id="setup-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="mt-2 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 text-base text-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="setup-whatsapp" className="block text-sm font-semibold text-[#FFFFFF]">
                  WhatsApp phone number
                </label>
                <input
                  id="setup-whatsapp"
                  type="tel"
                  required
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="+234 801 234 5678"
                  className="mt-2 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 text-base text-[#FFFFFF]"
                />
              </div>

              <div>
                <p className="text-sm font-semibold text-[#FFFFFF]">Select plan</p>
                <div className="mt-2 grid grid-cols-2 gap-2.5">
                  {plans.map((plan) => {
                    const selected = plan.slug === onboardingPlan;
                    return (
                      <button
                        key={plan.slug}
                        type="button"
                        onClick={() => setOnboardingPlan(plan.slug)}
                        className={`rounded-xl border p-3 text-left ${
                          selected
                            ? "border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]"
                            : "border-[#313131] bg-[#000000] text-[#FFFFFF]"
                        }`}
                      >
                        <p className="text-xs font-bold uppercase">{plan.name}</p>
                        <p className="mt-1 font-display text-lg font-bold tabular-nums">
                          {formatNaira(plan.price_ngn)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {actionError ? (
                <p role="alert" className="text-sm font-medium text-[#FFFFFF]">
                  {actionError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={actionBusy}
                className="mt-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] px-6 py-3 text-base font-semibold text-[#000000]"
              >
                <span>{actionBusy ? "Saving..." : "Continue to dashboard"}</span>
                <ArrowRightIcon className="h-4 w-4" />
              </button>
            </form>
          </section>
        ) : (
          <div className="grid gap-5 md:grid-cols-12 md:items-start">
            {/* Primary Tab / Left Column: Membership, Payment & Telegram Activation */}
            <section
              aria-labelledby="member-welcome-heading"
              className={`md:col-span-7 flex flex-col gap-5 ${
                mobileTab === "membership" ? "flex" : "hidden md:flex"
              }`}
            >
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C7C7C7]">
                  Member dashboard
                </p>
                <h1
                  id="member-welcome-heading"
                  className="font-display mt-1 text-2xl sm:text-3xl font-bold text-[#FFFFFF]"
                >
                  {profile.full_name}
                </h1>
              </div>

              {expiresSoon ? (
                <section role="alert" data-hc-border className="rounded-2xl border-2 border-[#FFFFFF] bg-[#181818] p-5">
                  <div className="flex items-start gap-3">
                    <WarningCircleIcon className="mt-0.5 h-6 w-6 shrink-0" />
                    <div>
                      <h2 className="font-display text-xl font-bold">Your membership expires soon</h2>
                      <p className="mt-2 text-sm leading-6 text-[#C7C7C7]">
                        Your access ends on {formatShortDate(expiresAt)}. Renew now to keep your Telegram community access uninterrupted.
                      </p>
                    </div>
                  </div>
                  <button type="button" disabled={actionBusy} onClick={() => void handleFlutterwavePay("banktransfer")} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] px-4 py-3 font-semibold text-[#000000] disabled:opacity-60">
                    {actionBusy ? "Opening payment..." : "Renew now via Bank Transfer"}
                    <ArrowRightIcon className="h-4 w-4" />
                  </button>
                </section>
              ) : null}

              {/* ACTIVE MEMBER + TELEGRAM ACTIVATION SHEET */}
              {membership.status === "active" && !effectiveExpired ? (
                <article
                  data-hc-border
                  aria-live="polite"
                  className="rounded-2xl border border-[#FFFFFF] bg-[#FFFFFF] p-6 text-[#000000]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 rounded-full bg-[#000000] px-3 py-1 text-xs font-bold uppercase tracking-[0.06em] text-[#FFFFFF]">
                      <ShieldCheckIcon className="h-3.5 w-3.5" />
                      <span>Payment confirmed</span>
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-[#4A4A4A]">
                      {membership.order_code || `#${membership.id}`}
                    </span>
                  </div>

                  <h2 className="font-display mt-5 text-2xl sm:text-3xl font-bold leading-tight text-[#000000]">
                    Welcome to Flow!
                  </h2>
                  <p className="mt-2 text-base leading-6 text-[#1F1F1F]">
                    {tg?.invite_status === "approved"
                      ? "Your payment is confirmed and your private Telegram membership access is active."
                      : "Your payment was successful. Your community membership is ready to activate."}
                  </p>

                  <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-b border-[#D4D4D4] py-4 text-sm">
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-[0.05em] text-[#4A4A4A]">
                        Payment status
                      </dt>
                      <dd className="mt-1 font-semibold text-[#000000]">Paid</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-[0.05em] text-[#4A4A4A]">
                        Community access
                      </dt>
                      <dd className="mt-1 font-semibold text-[#000000]">
                        {tg?.invite_status === "approved"
                          ? `Joined${tg.telegram_username ? ` (@${tg.telegram_username})` : ""}`
                          : tg?.invite_link
                            ? "Private invite ready"
                            : tg?.telegram_linked
                              ? `Linked (@${tg.telegram_username || tg.telegram_user_id})`
                              : "Ready to activate"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-[0.05em] text-[#4A4A4A]">
                        Plan &amp; Price
                      </dt>
                      <dd className="mt-1 font-semibold tabular-nums text-[#000000]">
                        {activePlan.name} · {formatNaira(membership.amount_ngn || activePlan.price_ngn)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-[0.05em] text-[#4A4A4A]">
                        Valid until
                      </dt>
                      <dd className="mt-1 font-semibold tabular-nums text-[#000000]">
                        {formatShortDate(expiresAt)}
                      </dd>
                    </div>
                  </dl>

                  {/* One more step: Telegram Bot Activation */}
                  <div className="mt-5">
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#4A4A4A]">
                      {tg?.invite_status === "approved"
                        ? "Telegram linked"
                        : tg?.invite_link
                          ? "Private invite ready"
                          : "One more step"}
                    </p>
                    <p className="mt-1.5 text-sm leading-6 text-[#1F1F1F]">
                      {tg?.invite_status === "approved"
                        ? "You are admitted to the private Flow community. Message @flowcommunitybot with /status anytime to check your renewal date."
                        : tg?.invite_link
                          ? "Your single-user private Telegram invite link is ready. Tap below to request entry — @flowcommunitybot will approve you automatically."
                          : tg?.telegram_linked && tg.bot_chat_configured === false
                            ? `Your Telegram account (${tg.telegram_username ? `@${tg.telegram_username}` : tg.telegram_user_id}) is linked. Admin is connecting the private Telegram community chat in /admin; once linked, your join button appears here automatically.`
                            : "Click below to open our Telegram access bot. Press Start to verify your purchase and receive your single-user private community invitation."}
                    </p>

                    <div className="mt-4 flex flex-col gap-2.5">
                      {tg?.invite_link ? (
                        <a
                          href={tg.invite_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#000000] px-5 py-3 text-base font-semibold text-[#FFFFFF] transition-[background-color,transform] duration-200 hover:bg-[#1F1F1F] active:scale-[0.98]"
                        >
                          <span>Join Private Telegram Community</span>
                          <ArrowRightIcon className="h-4 w-4" />
                        </a>
                      ) : null}

                      {tg?.activation_url ? (
                        <a
                          href={tg.activation_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={
                            tg?.invite_link
                              ? "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[#000000] bg-[#F5F5F5] px-4 py-2.5 text-sm font-semibold text-[#000000] hover:bg-[#E5E5E5]"
                              : "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#000000] px-5 py-3 text-base font-semibold text-[#FFFFFF] transition-[background-color,transform] duration-200 hover:bg-[#1F1F1F] active:scale-[0.98]"
                          }
                        >
                          <span>
                            {tg.invite_status === "approved" || tg.invite_link
                              ? "Open @flowcommunitybot"
                              : "Activate Telegram Membership"}
                          </span>
                          <ArrowRightIcon className="h-4 w-4" />
                        </a>
                      ) : null}

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleRefreshActivation()}
                        className="inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-[#D4D4D4] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#000000] hover:bg-[#F5F5F5] disabled:opacity-50"
                      >
                        {actionBusy ? "Refreshing..." : "Refresh status & activation link"}
                      </button>
                    </div>
                  </div>

                  <div className="mt-6 border-t border-[#D4D4D4] pt-5">
                    <h3 className="text-sm font-bold">Renew your membership</h3>
                    <p className="mt-1 text-sm leading-6 text-[#4A4A4A]">Pay ahead to extend your access without interruption.</p>
                    <button type="button" disabled={actionBusy} onClick={() => void handleFlutterwavePay("banktransfer")} className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#000000] px-4 py-3 font-semibold text-[#FFFFFF] disabled:opacity-60">
                      {actionBusy ? "Opening payment..." : "Renew via Bank Transfer"}
                      <ArrowRightIcon className="h-4 w-4" />
                    </button>
                    <button type="button" disabled={actionBusy} onClick={() => void handleFlutterwavePay("card")} className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#D4D4D4] px-4 py-2 text-sm font-semibold disabled:opacity-60">
                      Renew with Card instead
                    </button>
                  </div>
                </article>
              ) : null}

              {/* PROOF OF PAYMENT SUBMITTED SHEET */}
              {membership.status === "payment_submitted" ? (
                <article
                  data-hc-border
                  aria-live="polite"
                  className="rounded-2xl border border-[#FFFFFF] bg-[#FFFFFF] p-6 text-[#000000]"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 rounded-full bg-[#000000] px-3 py-1 text-xs font-bold uppercase tracking-[0.06em] text-[#FFFFFF]">
                      <CheckIcon className="h-3.5 w-3.5" />
                      <span>Proof submitted</span>
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-[#4A4A4A]">
                      {formatShortDate(membership.paid_at || membership.created_at)}
                    </span>
                  </div>

                  <h2 className="font-display mt-5 text-2xl sm:text-3xl font-bold leading-tight text-[#000000]">
                    Proof of payment received.
                  </h2>
                  <p className="mt-3 text-base leading-6 text-[#1F1F1F]">
                    Once confirmed, your Telegram membership activation button will
                    appear automatically right here on your dashboard.
                  </p>

                  <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-[#D4D4D4] pt-4 text-sm">
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-[0.05em] text-[#4A4A4A]">
                        Selected plan
                      </dt>
                      <dd className="mt-1 font-semibold text-[#000000]">
                        {activePlan.name} ({activePlan.duration_label})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-[0.05em] text-[#4A4A4A]">
                        Amount
                      </dt>
                      <dd className="mt-1 font-semibold tabular-nums text-[#000000]">
                        {formatNaira(membership.amount_ngn || activePlan.price_ngn)}
                      </dd>
                    </div>
                    {membership.payment_reference ? (
                      <div className="col-span-2">
                        <dt className="text-xs font-semibold uppercase tracking-[0.05em] text-[#4A4A4A]">
                          Reference submitted
                        </dt>
                        <dd className="mt-1 font-semibold text-[#000000] break-all">
                          {membership.payment_reference}
                        </dd>
                      </div>
                    ) : null}
                  </dl>

                  <div className="mt-6 border-t border-[#D4D4D4] pt-4">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleFlutterwavePay("banktransfer")}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#000000] px-5 py-2.5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#1F1F1F] disabled:opacity-60"
                    >
                      <span>Pay via Bank Transfer for instant access</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </button>
                    <button type="button" disabled={actionBusy} onClick={() => void handleFlutterwavePay("card")} className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#D4D4D4] px-4 py-2 text-sm font-semibold disabled:opacity-60">
                      Pay with Card instead
                    </button>
                  </div>
                </article>
              ) : null}

              {/* PENDING PAYMENT / EXPIRED SHEET */}
              {membership.status === "pending_payment" ||
              effectiveExpired ||
              membership.status === "cancelled" ? (
                <article
                  data-hc-border
                  className="rounded-2xl border border-[#313131] bg-[#181818] p-6"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#313131] bg-[#000000] px-3 py-1 text-xs font-bold uppercase tracking-[0.06em] text-[#FFFFFF]">
                      <ClockIcon className="h-3.5 w-3.5" />
                      <span>
                        {effectiveExpired ? "Subscription expired" : "Payment required"}
                      </span>
                    </span>
                    <span className="text-xs font-semibold text-[#C7C7C7]">
                      {activePlan.duration_label}
                    </span>
                  </div>

                  <div className="mt-5">
                    <h2 className="font-display text-2xl font-bold text-[#FFFFFF]">
                      {effectiveExpired
                        ? "Renew your membership to rejoin"
                        : "Make your payment to get access"}
                    </h2>
                    <div className="mt-3 flex items-baseline justify-between gap-4 rounded-xl border border-[#272727] bg-[#000000] p-4">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-[0.06em] text-[#C7C7C7]">
                          {activePlan.name} plan
                        </p>
                        <p className="text-sm text-[#C7C7C7]">
                          {activePlan.duration_label} membership
                        </p>
                      </div>
                      <p className="font-display text-3xl font-bold tabular-nums text-[#FFFFFF]">
                        {formatNaira(membership.amount_ngn || activePlan.price_ngn)}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-6 text-[#C7C7C7]">
                    Pay with Flutterwave using local bank transfer or card. Once
                    confirmed, you immediately receive a unique single-user
                    Telegram link to enter the private community.
                  </p>

                  {/* Quick plan switcher before payment */}
                  <div className="mt-5 border-t border-[#272727] pt-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#C7C7C7]">
                      Select membership plan
                    </p>
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      {plans.map((plan) => {
                        const isCurrent = plan.slug === membership.plan_slug;
                        return (
                          <button
                            key={plan.slug}
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handlePlanSwitch(plan.slug)}
                            className={`flex min-h-11 items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                              isCurrent
                                ? "border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]"
                                : "border-[#313131] bg-[#000000] text-[#FFFFFF] hover-surface-dark"
                            }`}
                          >
                            <span>{plan.name}</span>
                            <span className="tabular-nums">{formatNaira(plan.price_ngn)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Primary Flutterwave Checkout Button */}
                  <div className="mt-5 border-t border-[#272727] pt-5">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleFlutterwavePay("banktransfer")}
                      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] px-6 py-3 text-base font-semibold text-[#000000] transition-[background-color,transform] duration-200 hover:bg-[#E5E5E5] active:scale-[0.98] disabled:opacity-60"
                    >
                      <span>
                        {actionBusy
                          ? "Opening Flutterwave checkout..."
                          : `Pay ${formatNaira(membership.amount_ngn || activePlan.price_ngn)} via Bank Transfer`}
                      </span>
                      {actionBusy ? null : <ArrowRightIcon className="h-4 w-4" />}
                    </button>

                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleFlutterwavePay("card")}
                      className="mt-2 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#313131] px-4 py-2 text-sm font-semibold text-[#FFFFFF] disabled:opacity-60"
                    >
                      Pay with Card instead
                    </button>

                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => setShowProofForm((v) => !v)}
                        className="text-xs font-semibold text-[#C7C7C7] underline underline-offset-4 hover:text-[#FFFFFF]"
                      >
                        {showProofForm
                          ? "Hide manual proof form"
                          : "Paid externally? Submit proof of payment"}
                      </button>

                      {showProofForm ? (
                        <form
                          onSubmit={handleProofSubmit}
                          className="mt-3 rounded-xl border border-[#313131] bg-[#000000] p-4"
                        >
                          <label
                            htmlFor="payment-ref"
                            className="block text-sm font-semibold text-[#FFFFFF]"
                          >
                            Proof of payment or transfer reference
                          </label>
                          <input
                            id="payment-ref"
                            type="text"
                            value={paymentReference}
                            onChange={(e) => setPaymentReference(e.target.value)}
                            placeholder="Bank transfer session ID or sender name"
                            className="mt-2 min-h-11 w-full rounded-xl border border-[#313131] bg-[#181818] px-4 py-2.5 text-sm text-[#FFFFFF] placeholder:text-[#767676] focus:border-[#FFFFFF]"
                          />
                          <button
                            type="submit"
                            disabled={actionBusy}
                            data-hc-border
                            className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#FFFFFF] bg-[#181818] px-5 py-2.5 text-sm font-semibold text-[#FFFFFF] hover-surface-dark disabled:opacity-60"
                          >
                            {actionBusy ? "Submitting..." : "Submit proof of payment"}
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </div>
                </article>
              ) : null}

              {/* Rules summary */}
              <div
                data-hc-border
                className="rounded-2xl border border-[#313131] bg-[#181818] p-5"
              >
                <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C7C7C7]">
                  Access &amp; renewal security
                </p>
                <ul className="mt-3 flex flex-col gap-2 text-sm text-[#FFFFFF]">
                  <li className="flex items-start gap-2.5">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#C7C7C7]" />
                    <span>Flutterwave confirms your transfer automatically and generates your Telegram bot token.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#C7C7C7]" />
                    <span>Invite links bind strictly to your Telegram account and automatically lock on expiry unless renewed.</span>
                  </li>
                </ul>
              </div>
            </section>

            {/* Secondary Tab / Right Column: Account & WhatsApp Contact */}
            <section
              aria-labelledby="account-heading"
              className={`md:col-span-5 flex flex-col gap-4 ${
                mobileTab === "account" ? "flex" : "hidden md:flex"
              }`}
            >
              <div
                data-hc-border
                className="rounded-2xl border border-[#313131] bg-[#181818] p-6"
              >
                <h2
                  id="account-heading"
                  className="font-display text-xl font-bold text-[#FFFFFF]"
                >
                  Contact details
                </h2>
                <p className="mt-1 text-sm text-[#C7C7C7]">
                  Keep your WhatsApp phone number and name accurate for billing and renewal alerts.
                </p>

                <form onSubmit={handleSaveProfile} className="mt-5 grid gap-4">
                  <div>
                    <label
                      htmlFor="profile-email"
                      className="block text-sm font-semibold text-[#C7C7C7]"
                    >
                      Email address
                    </label>
                    <input
                      id="profile-email"
                      type="email"
                      readOnly
                      value={profile.email}
                      className="mt-2 min-h-11 w-full rounded-xl border border-[#272727] bg-[#000000] px-4 py-2.5 text-base text-[#C7C7C7]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block text-sm font-semibold text-[#FFFFFF]"
                    >
                      Full name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-2 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 text-base text-[#FFFFFF] focus:border-[#FFFFFF]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-whatsapp"
                      className="block text-sm font-semibold text-[#FFFFFF]"
                    >
                      WhatsApp phone number
                    </label>
                    <input
                      id="profile-whatsapp"
                      type="tel"
                      required
                      value={whatsappPhone}
                      onChange={(e) => setWhatsappPhone(e.target.value)}
                      className="mt-2 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 text-base text-[#FFFFFF] focus:border-[#FFFFFF]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={actionBusy}
                    data-hc-border
                    className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#FFFFFF] bg-[#000000] px-5 py-2.5 text-sm font-semibold text-[#FFFFFF] hover-surface-dark active:scale-[0.98] disabled:opacity-60"
                  >
                    {actionBusy ? "Saving..." : "Save contact details"}
                  </button>
                </form>
              </div>
            </section>
          </div>
        )}

        {/* Shared feedback bar */}
        {actionError ? (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#FFFFFF] bg-[#181818] px-4 py-3 text-sm text-[#FFFFFF]"
          >
            <WarningCircleIcon className="h-4 w-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        ) : null}
        {actionNotice ? (
          <div
            role="status"
            className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#313131] bg-[#181818] px-4 py-3 text-sm text-[#FFFFFF]"
          >
            <CheckIcon className="h-4 w-4 shrink-0" />
            <span>{actionNotice}</span>
          </div>
        ) : null}
      </main>

      {/* Mobile app bottom navigation bar */}
      <nav
        aria-label="Dashboard tabs"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1F1F1F] bg-[#000000]/95 backdrop-blur-md px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMobileTab("membership")}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
              mobileTab === "membership"
                ? "bg-[#FFFFFF] text-[#000000]"
                : "bg-[#181818] text-[#C7C7C7]"
            }`}
          >
            <ShieldCheckIcon className="h-4 w-4" />
            <span>Membership</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("account")}
            className={`flex min-h-12 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
              mobileTab === "account"
                ? "bg-[#FFFFFF] text-[#000000]"
                : "bg-[#181818] text-[#C7C7C7]"
            }`}
          >
            <UsersIcon className="h-4 w-4" />
            <span>Account</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
