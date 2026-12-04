"use client";

import React, { useId, useRef, useState } from "react";
import { ArrowRightIcon, CheckIcon, WarningCircleIcon } from "./Icons";

interface JoinFormProps {
  inputId?: string;
  variant?: "dark" | "light";
  onJoinSuccess?: (email: string) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function JoinForm({
  inputId,
  variant = "dark",
  onJoinSuccess,
}: JoinFormProps) {
  const generatedId = useId();
  const resolvedInputId = inputId || `join-email-${generatedId}`;
  const errorId = `${resolvedInputId}-error`;
  const honeypotId = `${resolvedInputId}-website`;

  const inputRef = useRef<HTMLInputElement | null>(null);
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [hasInteracted, setHasInteracted] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success">("idle");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const validateValue = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return "Enter an email address to join Flow Community.";
    }
    if (trimmed.length > 254 || !EMAIL_RE.test(trimmed)) {
      return "Enter an email address in the format you@example.com.";
    }
    return "";
  };

  const handleBlur = () => {
    if (!email.trim() && !hasInteracted) return;
    setHasInteracted(true);
    const err = validateValue(email);
    setErrorMessage(err);
    if (err) {
      inputRef.current?.classList.add("user-invalid-fallback");
      setLiveAnnouncement(`Email address: ${err}`);
    } else {
      inputRef.current?.classList.remove("user-invalid-fallback");
      setLiveAnnouncement("");
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = e.target.value;
    setEmail(nextVal);

    if (errorMessage) {
      const err = validateValue(nextVal);
      if (!err) {
        setErrorMessage("");
        setLiveAnnouncement("");
        inputRef.current?.classList.remove("user-invalid-fallback");
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setHasInteracted(true);

    const err = validateValue(email);
    if (err) {
      setErrorMessage(err);
      inputRef.current?.classList.add("user-invalid-fallback");
      setLiveAnnouncement(`Email address: ${err}`);
      inputRef.current?.focus();
      return;
    }

    setErrorMessage("");
    setStatus("submitting");

    try {
      const response = await fetch("/api/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), website }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        email?: string;
        duplicate?: boolean;
        message?: string;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        const msg =
          data.error ||
          "Could not complete registration. Please check your email and try again.";
        setStatus("idle");
        setErrorMessage(msg);
        setLiveAnnouncement(msg);
        inputRef.current?.focus();
        return;
      }

      const confirmedEmail = data.email || email.trim().toLowerCase();
      const duplicateHit = Boolean(data.duplicate);
      setSubmittedEmail(confirmedEmail);
      setIsDuplicate(duplicateHit);
      setStatus("success");
      setLiveAnnouncement(
        duplicateHit
          ? `${confirmedEmail} is already registered on Flow Community.`
          : `Thank you for joining Flow with ${confirmedEmail}. Further information will be sent to your email.`
      );
      onJoinSuccess?.(confirmedEmail);
    } catch {
      const msg = "Connection failed. Please check your network and try again.";
      setStatus("idle");
      setErrorMessage(msg);
      setLiveAnnouncement(msg);
      inputRef.current?.focus();
    }
  };

  const isDark = variant === "dark";
  const showError = Boolean(errorMessage);

  if (status === "success") {
    return (
      <div
        data-hc-border
        role="status"
        aria-live="polite"
        className={`w-full max-w-[540px] rounded-2xl border p-6 ${
          isDark
            ? "border-[#313131] bg-[#181818] text-[#FFFFFF]"
            : "border-[#D4D4D4] bg-[#F5F5F5] text-[#000000]"
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              isDark
                ? "border-[#FFFFFF] bg-[#FFFFFF] text-[#000000]"
                : "border-[#000000] bg-[#000000] text-[#FFFFFF]"
            }`}
          >
            <CheckIcon className="h-4 w-4" />
          </div>
          <div className="flex-1">
            <p className="text-base font-semibold">
              {isDuplicate
                ? "You have already registered"
                : "Thank you for joining Flow"}
            </p>
            <p
              className={`mt-1 text-base leading-6 ${
                isDark ? "text-[#C7C7C7]" : "text-[#4A4A4A]"
              }`}
            >
              {isDuplicate ? (
                <>
                  The email{" "}
                  <span
                    className={`font-semibold underline underline-offset-4 ${
                      isDark ? "text-[#FFFFFF]" : "text-[#000000]"
                    }`}
                  >
                    {submittedEmail}
                  </span>{" "}
                  is already on our list. We will send further information to
                  your inbox soon.
                </>
              ) : (
                <>
                  We received{" "}
                  <span
                    className={`font-semibold underline underline-offset-4 ${
                      isDark ? "text-[#FFFFFF]" : "text-[#000000]"
                    }`}
                  >
                    {submittedEmail}
                  </span>{" "}
                  and will send further information to you soon.
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="w-full max-w-[540px]"
      aria-label="Join Flow Community"
    >
      {/* Hidden honeypot input for basic automated bot protection */}
      <div className="visually-hidden" aria-hidden="true">
        <label htmlFor={honeypotId}>Website</label>
        <input
          id={honeypotId}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor={resolvedInputId}
          className={`text-sm font-semibold ${
            isDark ? "text-[#FFFFFF]" : "text-[#000000]"
          }`}
        >
          Email address
        </label>

        <div
          data-hc-border
          className={`flex flex-col gap-2 rounded-2xl border p-2 sm:flex-row sm:items-center ${
            isDark
              ? "border-[#313131] bg-[#181818]"
              : "border-[#D4D4D4] bg-[#F5F5F5]"
          }`}
        >
          <input
            ref={inputRef}
            id={resolvedInputId}
            name="email"
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            placeholder="you@example.com"
            value={email}
            onChange={handleChange}
            onBlur={handleBlur}
            aria-invalid={showError ? "true" : "false"}
            aria-describedby={showError ? errorId : undefined}
            className={`flow-email-input min-h-12 flex-1 rounded-lg border px-4 py-3 text-base font-normal transition-[border-color,background-color] duration-150 ${
              isDark
                ? "border-[#272727] bg-[#000000] text-[#FFFFFF] placeholder:text-[#8E8E8E]"
                : "border-[#D4D4D4] bg-[#FFFFFF] text-[#000000] placeholder:text-[#666666]"
            }`}
          />

          <button
            type="submit"
            disabled={status === "submitting"}
            className={`relative inline-flex min-h-12 shrink-0 items-center justify-center gap-2 overflow-hidden rounded-lg border px-6 py-3 text-base font-semibold transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:cursor-wait ${
              isDark
                ? "border-[#FFFFFF] bg-[#FFFFFF] text-[#000000] hover-invert-btn"
                : "border-[#000000] bg-[#000000] text-[#FFFFFF] hover-dark-btn"
            }`}
          >
            {status === "submitting" ? (
              <>
                <span>Joining</span>
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-0 h-[3px] overflow-hidden ${
                    isDark ? "bg-[#D4D4D4]" : "bg-[#313131]"
                  }`}
                >
                  <span
                    className={`flow-loading-bar block h-full w-1/2 ${
                      isDark ? "bg-[#000000]" : "bg-[#FFFFFF]"
                    }`}
                  />
                </span>
              </>
            ) : (
              <>
                <span>Join</span>
                <ArrowRightIcon className="h-4 w-4" />
              </>
            )}
          </button>
        </div>

        <div
          id={errorId}
          className={`flex items-center gap-2 text-sm font-medium ${
            showError ? "mt-1" : "sr-only"
          } ${isDark ? "text-[#FCA5A5]" : "text-[#B91C1C]"}`}
        >
          {showError && (
            <>
              <WarningCircleIcon className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </>
          )}
        </div>
      </div>

      {/* Single polite live announcer region for validation updates */}
      <div aria-live="polite" className="visually-hidden">
        {liveAnnouncement}
      </div>
    </form>
  );
}
