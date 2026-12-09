"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FlowWordmark } from "@/components/FlowWordmark";
import {
  ArrowRightIcon,
  CheckIcon,
  EyeIcon,
  EyeSlashIcon,
  WarningCircleIcon,
} from "@/components/Icons";
import { completeMemberOnboarding, fetchActivePlans } from "@/lib/flowApi";
import {
  DEFAULT_PLANS,
  formatNaira,
  isPlanSlug,
  type MembershipPlan,
  type PlanSlug,
} from "@/lib/plans";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function RegisterClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryPlan = searchParams.get("plan");
  const initialPlan: PlanSlug = isPlanSlug(queryPlan) ? queryPlan : "monthly";

  const [plans, setPlans] = useState<MembershipPlan[]>(DEFAULT_PLANS);
  const [selectedPlan, setSelectedPlan] = useState<PlanSlug>(initialPlan);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchActivePlans()
      .then((res) => {
        if (active && Array.isArray(res.plans) && res.plans.length > 0) {
          setPlans(res.plans);
        }
      })
      .catch(() => {
        // Keep instant DEFAULT_PLANS fallback silently if FastAPI is warming up.
      });

    const supabase = getSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data }) => {
      if (active && data.session) {
        router.replace("/dashboard");
      }
    });

    return () => {
      active = false;
    };
  }, [router]);

  const activePlan = plans.find((plan) => plan.slug === selectedPlan) ?? plans[0];

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const cleanedName = fullName.trim();
    const cleanedEmail = email.trim().toLowerCase();
    const cleanedPhone = whatsappPhone.trim();
    const digits = cleanedPhone.replace(/\D/g, "");

    if (cleanedName.length < 2) {
      setErrorMessage("Please enter your full name.");
      return;
    }
    if (!cleanedEmail.includes("@") || !cleanedEmail.includes(".")) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }
    if (digits.length < 7 || digits.length > 16) {
      setErrorMessage("Please enter a valid WhatsApp phone number including your country code.");
      return;
    }
    if (password.length < 6) {
      setErrorMessage("Password must be at least 6 characters long.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signUp({
        email: cleanedEmail,
        password,
        options: {
          data: {
            full_name: cleanedName,
            whatsapp_phone: cleanedPhone,
            plan_slug: selectedPlan,
          },
        },
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (lower.includes("already registered") || lower.includes("already exists")) {
          setErrorMessage("An account with this email is already registered. Sign in instead.");
        } else {
          setErrorMessage(error.message);
        }
        return;
      }

      if (data.session?.access_token) {
        await completeMemberOnboarding(data.session.access_token, {
          full_name: cleanedName,
          whatsapp_phone: cleanedPhone,
          plan_slug: selectedPlan,
        });
        router.push("/dashboard");
        return;
      }

      // Fallback only if Supabase Confirm Email is turned back on later.
      setConfirmationEmail(cleanedEmail);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to complete registration. Please try again.";
      setErrorMessage(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#000000] text-[#FFFFFF]">
      <header className="border-b border-[#1F1F1F] px-4 sm:px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="FLOW Community home"
            className="inline-flex min-h-11 items-center text-[#FFFFFF]"
          >
            <FlowWordmark className="h-4 w-auto" />
          </Link>

          <Link
            href="/login"
            data-hc-border
            className="inline-flex min-h-11 items-center rounded-xl border border-[#313131] bg-[#181818] px-4 py-2 text-sm font-semibold text-[#FFFFFF] hover-surface-dark"
          >
            Sign in
          </Link>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-8 sm:py-12">
        <div className="mx-auto max-w-5xl grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C7C7C7]">
              Join Flow Community
            </p>
            <h1 className="font-display mt-2 text-3xl sm:text-4xl font-bold leading-[1.08] text-[#FFFFFF]">
              Register your builder profile.
            </h1>
            <p className="mt-3 text-base leading-6 text-[#C7C7C7] text-pretty-measure">
              Choose a membership plan and enter your details so our team can
              reach you on WhatsApp or email once payment is confirmed.
            </p>

            <div
              data-hc-border
              className="mt-6 rounded-2xl border border-[#313131] bg-[#181818] p-5"
            >
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C7C7C7]">
                Selected plan
              </p>
              <div className="mt-2 flex items-baseline justify-between gap-4">
                <div>
                  <p className="font-display text-xl font-bold text-[#FFFFFF]">
                    {activePlan.name}
                  </p>
                  <p className="text-sm text-[#C7C7C7]">{activePlan.duration_label}</p>
                </div>
                <p className="font-display text-2xl font-bold tabular-nums text-[#FFFFFF]">
                  {formatNaira(activePlan.price_ngn)}
                </p>
              </div>
              <p className="mt-4 border-t border-[#272727] pt-3 text-sm leading-5 text-[#C7C7C7]">
                Membership becomes active when payment is confirmed inside your
                dashboard.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7">
            {confirmationEmail ? (
              <section
                data-hc-border
                className="rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8"
                aria-live="polite"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FFFFFF] text-[#000000]">
                  <CheckIcon className="h-5 w-5" />
                </div>
                <h2 className="font-display mt-4 text-2xl font-bold text-[#FFFFFF]">
                  Confirm your email address
                </h2>
                <p className="mt-2 text-base leading-6 text-[#C7C7C7]">
                  We sent a verification link to{" "}
                  <span className="font-semibold text-[#FFFFFF]">{confirmationEmail}</span>.
                  Open it and then sign in to reach your member dashboard.
                </p>
                <div className="mt-6">
                  <Link
                    href="/login"
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FFFFFF] px-5 py-2.5 text-sm font-semibold text-[#000000]"
                  >
                    <span>Go to sign in</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                </div>
              </section>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                data-hc-border
                className="rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8"
              >
                <fieldset>
                  <legend className="text-sm font-semibold text-[#FFFFFF]">
                    Membership plan
                  </legend>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {plans.map((plan) => {
                      const isSelected = plan.slug === selectedPlan;
                      return (
                        <button
                          key={plan.slug}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => setSelectedPlan(plan.slug)}
                          className={`flex min-h-[76px] flex-col items-start justify-between rounded-xl border p-3.5 text-left transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] ${
                            isSelected
                              ? "border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]"
                              : "border-[#313131] bg-[#000000] text-[#FFFFFF] hover-surface-dark"
                          }`}
                        >
                          <span
                            className={`text-xs font-bold uppercase tracking-[0.06em] ${
                              isSelected ? "text-[#4A4A4A]" : "text-[#C7C7C7]"
                            }`}
                          >
                            {plan.name}
                          </span>
                          <span className="mt-1 flex w-full flex-col items-start gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                            <span className="font-display text-lg font-bold tabular-nums">
                              {formatNaira(plan.price_ngn)}
                            </span>
                            <span
                              className={`text-xs font-medium ${
                                isSelected ? "text-[#4A4A4A]" : "text-[#C7C7C7]"
                              }`}
                            >
                              {plan.duration_label}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="mt-6 grid gap-4">
                  <div>
                    <label
                      htmlFor="full-name"
                      className="block text-sm font-semibold text-[#FFFFFF]"
                    >
                      Full name
                    </label>
                    <input
                      id="full-name"
                      name="full_name"
                      type="text"
                      autoComplete="name"
                      required
                      placeholder="Adaeze Okafor"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="mt-2 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 text-base text-[#FFFFFF] placeholder:text-[#767676] focus:border-[#FFFFFF]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="email"
                      className="block text-sm font-semibold text-[#FFFFFF]"
                    >
                      Email address
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-2 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 text-base text-[#FFFFFF] placeholder:text-[#767676] focus:border-[#FFFFFF]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="whatsapp-phone"
                      className="block text-sm font-semibold text-[#FFFFFF]"
                    >
                      WhatsApp phone number
                    </label>
                    <input
                      id="whatsapp-phone"
                      name="whatsapp_phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      placeholder="+234 801 234 5678"
                      value={whatsappPhone}
                      onChange={(e) => setWhatsappPhone(e.target.value)}
                      className="mt-2 min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 text-base text-[#FFFFFF] placeholder:text-[#767676] focus:border-[#FFFFFF]"
                    />
                    <p className="mt-1.5 text-xs text-[#C7C7C7]">
                      Include your country code so we can add you cleanly on WhatsApp.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="password"
                      className="block text-sm font-semibold text-[#FFFFFF]"
                    >
                      Password
                    </label>
                    <div className="relative mt-2">
                      <input
                        id="password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={6}
                        required
                        placeholder="Minimum 6 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 pr-12 text-base text-[#FFFFFF] placeholder:text-[#767676] focus:border-[#FFFFFF]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[#C7C7C7] hover:text-[#FFFFFF]"
                      >
                        {showPassword ? (
                          <EyeSlashIcon className="h-4 w-4" />
                        ) : (
                          <EyeIcon className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {errorMessage ? (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#FFFFFF] bg-[#000000] px-4 py-3 text-sm text-[#FFFFFF]"
                  >
                    <WarningCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FFFFFF] px-6 py-3 text-base font-semibold text-[#000000] transition-[background-color,transform] duration-200 hover:bg-[#E5E5E5] active:scale-[0.98] disabled:opacity-60"
                >
                  <span>
                    {submitting
                      ? "Creating your account..."
                      : `Create account (${formatNaira(activePlan.price_ngn)})`}
                  </span>
                  {submitting ? null : <ArrowRightIcon className="h-4 w-4" />}
                </button>

                <p className="mt-4 text-center text-sm text-[#C7C7C7]">
                  Already have an account?{" "}
                  <Link
                    href="/login"
                    className="font-semibold text-[#FFFFFF] underline underline-offset-4"
                  >
                    Sign in
                  </Link>
                </p>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
