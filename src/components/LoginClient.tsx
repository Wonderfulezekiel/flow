"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FlowWordmark } from "@/components/FlowWordmark";
import {
  ArrowRightIcon,
  EyeIcon,
  EyeSlashIcon,
  WarningCircleIcon,
} from "@/components/Icons";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function LoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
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

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const cleanedEmail = email.trim().toLowerCase();
    if (!cleanedEmail.includes("@")) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setErrorMessage("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanedEmail,
        password,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      router.push("/dashboard");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not sign in right now. Please try again.",
      );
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
            href="/register"
            data-hc-border
            className="inline-flex min-h-11 items-center rounded-xl border border-[#313131] bg-[#181818] px-4 py-2 text-sm font-semibold text-[#FFFFFF] hover-surface-dark"
          >
            Register
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-md">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C7C7C7]">
            Member access
          </p>
          <h1 className="font-display mt-2 text-3xl font-bold text-[#FFFFFF]">
            Sign in to Flow
          </h1>
          <p className="mt-2 text-base text-[#C7C7C7]">
            View your membership status, payment confirmation, and WhatsApp details.
          </p>

          <form
            onSubmit={handleSubmit}
            noValidate
            data-hc-border
            className="mt-6 rounded-2xl border border-[#313131] bg-[#181818] p-6"
          >
            <div className="grid gap-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-semibold text-[#FFFFFF]"
                >
                  Email address
                </label>
                <input
                  id="login-email"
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
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-[#FFFFFF]"
                >
                  Password
                </label>
                <div className="relative mt-2">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    placeholder="Your password"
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
              <span>{submitting ? "Signing in..." : "Sign in"}</span>
              {submitting ? null : <ArrowRightIcon className="h-4 w-4" />}
            </button>

            <p className="mt-4 text-center text-sm text-[#C7C7C7]">
              New to Flow Community?{" "}
              <Link
                href="/register"
                className="font-semibold text-[#FFFFFF] underline underline-offset-4"
              >
                Register now
              </Link>
            </p>
          </form>
        </div>
      </main>
    </div>
  );
}
