"use client";

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AfricaFlowCanvas } from "./AfricaFlowCanvas";
import { CapabilitiesShowcase } from "./CapabilitiesShowcase";
import { FaqAccordion } from "./FaqAccordion";
import { FlowWordmark } from "./FlowWordmark";
import { FluidIslandNav } from "./FluidIslandNav";
import { ArrowRightIcon, CheckIcon } from "./Icons";
import { TaglineReveal } from "./TaglineReveal";
import { DEFAULT_PLANS, formatNaira } from "@/lib/plans";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Register your account",
    body: "Create your account with your full name, email address, and active WhatsApp number.",
  },
  {
    step: "02",
    title: "Choose a membership plan",
    body: "Pick Monthly, Quarterly, Half-Yearly, or Annually and submit your payment notice from your dashboard.",
  },
  {
    step: "03",
    title: "Join the builder cohort",
    body: "Membership becomes active when payment is confirmed, and our team reaches out to onboard you.",
  },
];

const CULTURE_PILLARS = [
  "Ambition anchored in work",
  "Curiosity without ego",
  "Consistent daily discipline",
  "Collaboration across crafts",
  "Bold experimentation",
  "Execution over talk",
];

const WHO_IT_IS_FOR = [
  "Ambitious young Africans curious about building what comes next",
  "Aspiring founders turning early ideas into real companies",
  "Engineers, designers, and writers seeking serious peers",
  "Builders willing to put in the work to become exceptional",
];

export function LandingShell() {
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const supabase = getSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSignedInEmail(data.session?.user?.email ?? null);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setSignedInEmail(session?.user?.email ?? null);
      }
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const isSignedIn = Boolean(signedInEmail);

  return (
    <div className="min-h-dvh flex flex-col bg-[#000000] text-[#FFFFFF]">
      <FluidIslandNav />

      <main id="main-content" className="flex-1">
        {/* 1. HERO: Black ground, Register CTA, dot-matrix Africa richness */}
        <section
          id="join-flow"
          aria-labelledby="hero-heading"
          className="bg-[#000000] pt-5 pb-14 sm:pt-8 sm:pb-20 lg:pt-10 lg:pb-20 px-4 sm:px-6"
        >
          <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
            <div className="lg:col-span-7 flex flex-col items-start">
              <p className="text-sm font-semibold text-[#C7C7C7]">
                Flow Community
              </p>

              <h1
                id="hero-heading"
                className="font-display-tight mt-2 max-w-[680px] text-3xl sm:text-5xl lg:text-6xl font-bold leading-[1.04] text-[#FFFFFF]"
              >
                Where Africa&apos;s next
                <br />
                generation of builders is made.
              </h1>

              <p className="mt-4 max-w-[640px] text-base sm:text-lg leading-6 sm:leading-7 text-[#C7C7C7] text-pretty-measure">
                A talent development and entrepreneurship community for
                ambitious young Africans turning ideas into shipped products and
                lasting companies.
              </p>

              <div className="mt-7 flex w-full flex-col sm:flex-row sm:items-center gap-3">
                <Link
                  href={isSignedIn ? "/dashboard" : "/register"}
                  className="inline-flex min-h-12 items-center justify-center gap-2.5 rounded-xl bg-[#FFFFFF] px-6 py-3 text-base font-semibold text-[#000000] transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#E5E5E5] active:scale-[0.98]"
                >
                  <span>
                    {isSignedIn ? "Go to member dashboard" : "Register in the community"}
                  </span>
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
                <a
                  href="#plans"
                  data-hc-border
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#313131] bg-[#181818] px-5 py-3 text-base font-semibold text-[#FFFFFF] transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover-surface-dark active:scale-[0.98]"
                >
                  View membership plans
                </a>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#C7C7C7]">
                {isSignedIn ? (
                  <>
                    <span>Signed in as {signedInEmail}</span>
                    <Link
                      href="/dashboard"
                      className="font-semibold text-[#FFFFFF] underline underline-offset-4 hover:text-[#C7C7C7]"
                    >
                      Open dashboard
                    </Link>
                  </>
                ) : (
                  <>
                    <span>Already registered?</span>
                    <Link
                      href="/login"
                      className="font-semibold text-[#FFFFFF] underline underline-offset-4 hover:text-[#C7C7C7]"
                    >
                      Sign in to dashboard
                    </Link>
                  </>
                )}
              </div>
            </div>

            <div className="lg:col-span-5">
              <AfricaFlowCanvas pulseKey={0} />
            </div>
          </div>
        </section>

        {/* 2. PROBLEM TO SYSTEM CONTRAST: Crisp white surface */}
        <section
          id="why-flow"
          aria-labelledby="why-flow-heading"
          className="surface-light bg-[#FFFFFF] py-16 sm:py-24 px-4 sm:px-6 text-[#000000]"
        >
          <div className="mx-auto max-w-6xl">
            <div className="max-w-[680px]">
              <h2
                id="why-flow-heading"
                className="font-display text-3xl sm:text-5xl font-bold leading-[1.08] text-[#000000]"
              >
                Africa has enormous potential.
                <br />
                Talent still needs the right proving ground.
              </h2>
              <p className="mt-4 text-base sm:text-lg leading-6 sm:leading-7 text-[#4A4A4A] text-pretty-measure">
                Too many gifted young people lack the environment, skills, and
                practical experience to turn raw ideas into meaningful impact.
              </p>
            </div>

            <div className="mt-10 sm:mt-12 grid gap-4 sm:gap-6 md:grid-cols-2">
              <article
                data-hc-border
                className="flex flex-col justify-between rounded-2xl border border-[#D4D4D4] bg-[#F5F5F5] p-6 sm:p-8"
              >
                <div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#000000]">
                    Typical communities
                  </h3>
                  <p className="mt-3 text-base leading-6 text-[#4A4A4A] text-pretty-measure">
                    People join a channel, attend an event, and leave without
                    building anything tangible.
                  </p>
                  <ul className="mt-5 flex flex-col gap-2.5 text-base font-medium text-[#4A4A4A]">
                    <li>Discussion outweighs execution</li>
                    <li>Connections stay surface level</li>
                    <li>Ideas never leave notebooks</li>
                  </ul>
                </div>
              </article>

              <article
                data-hc-border
                className="flex flex-col justify-between rounded-2xl border border-[#000000] bg-[#000000] p-6 sm:p-8 text-[#FFFFFF]"
              >
                <div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#FFFFFF]">
                    The Flow environment
                  </h3>
                  <p className="mt-3 text-base leading-6 text-[#C7C7C7] text-pretty-measure">
                    A dedicated system designed to turn capable minds into
                    builders who lead teams, ship solutions, and launch companies.
                  </p>
                  <ul className="mt-5 flex flex-col gap-2.5 text-base font-medium text-[#FFFFFF]">
                    <li className="flex items-start gap-3">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#FFFFFF]" />
                      <span>Output comes before announcements</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#FFFFFF]" />
                      <span>Peers challenge you to raise your bar</span>
                    </li>
                    <li className="flex items-start gap-3">
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#FFFFFF]" />
                      <span>Real problems become shipped products</span>
                    </li>
                  </ul>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* 3. MANDATORY TAGLINE REVEAL SECTION: Charcoal black #181818 */}
        <TaglineReveal />

        {/* 4. WHAT WE DEVELOP (FIVE CAPABILITIES): Crisp white surface */}
        <section
          id="capabilities"
          aria-labelledby="capabilities-heading"
          className="surface-light bg-[#FFFFFF] py-16 sm:py-24 px-4 sm:px-6 text-[#000000]"
        >
          <div className="mx-auto max-w-6xl">
            <div className="max-w-[680px]">
              <h2
                id="capabilities-heading"
                className="font-display text-3xl sm:text-5xl font-bold leading-[1.08] text-[#000000]"
              >
                Five disciplines every builder inside Flow sharpens.
              </h2>
              <p className="mt-4 text-base sm:text-lg leading-6 sm:leading-7 text-[#4A4A4A] text-pretty-measure">
                Select any discipline to inspect how Flow builds practical
                capability through sprints and peer review.
              </p>
            </div>

            <div className="mt-10 sm:mt-12">
              <CapabilitiesShowcase />
            </div>
          </div>
        </section>

        {/* 5. HOW IT WORKS + CULTURE + WHO IT IS FOR: Pure black surface */}
        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="bg-[#000000] py-16 sm:py-24 px-4 sm:px-6 text-[#FFFFFF]"
        >
          <div className="mx-auto max-w-6xl">
            <div className="max-w-[680px]">
              <h2
                id="how-heading"
                className="font-display text-3xl sm:text-5xl font-bold leading-[1.08] text-[#FFFFFF]"
              >
                How Flow works from day one.
              </h2>
              <p className="mt-4 text-base sm:text-lg leading-6 sm:leading-7 text-[#C7C7C7] text-pretty-measure">
                Three clear stages take you from registration to building with a
                focused peer cohort.
              </p>
            </div>

            <div className="mt-10 sm:mt-12 grid gap-4 sm:gap-6 md:grid-cols-3">
              {HOW_IT_WORKS_STEPS.map((item) => (
                <article
                  key={item.step}
                  data-hc-border
                  className="flex flex-col justify-between rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8"
                >
                  <div>
                    <p className="text-2xl font-bold tabular-nums text-[#C7C7C7]">
                      {item.step}
                    </p>
                    <h3 className="font-display mt-3 text-xl font-bold text-[#FFFFFF]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-base leading-6 text-[#C7C7C7] text-pretty-measure">
                      {item.body}
                    </p>
                  </div>
                </article>
              ))}
            </div>

            <div className="mt-8 sm:mt-12 grid gap-4 sm:gap-6 md:grid-cols-2">
              <div
                data-hc-border
                className="rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8"
              >
                <h3 className="font-display text-2xl font-bold text-[#FFFFFF]">
                  Our culture
                </h3>
                <p className="mt-3 text-base leading-6 text-[#C7C7C7] text-pretty-measure">
                  Surround yourself with peers who push you to think bigger and
                  build better.
                </p>
                <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
                  {CULTURE_PILLARS.map((pillar) => (
                    <li
                      key={pillar}
                      className="flex items-start gap-2 text-base font-medium text-[#FFFFFF]"
                    >
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#C7C7C7]" />
                      <span>{pillar}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div
                data-hc-border
                className="rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8"
              >
                <h3 className="font-display text-2xl font-bold text-[#FFFFFF]">
                  Who belongs here
                </h3>
                <p className="mt-3 text-base leading-6 text-[#C7C7C7] text-pretty-measure">
                  Young builders shaping Africa&apos;s next companies, tools,
                  and institutions.
                </p>
                <ul className="mt-5 flex flex-col gap-2.5">
                  {WHO_IT_IS_FOR.map((criteria) => (
                    <li
                      key={criteria}
                      className="flex items-start gap-3 text-base font-medium text-[#FFFFFF]"
                    >
                      <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#FFFFFF]" />
                      <span>{criteria}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 6. MEMBERSHIP PLANS: Crisp white surface */}
        <section
          id="plans"
          aria-labelledby="plans-heading"
          className="surface-light bg-[#FFFFFF] py-16 sm:py-24 px-4 sm:px-6 text-[#000000]"
        >
          <div className="mx-auto max-w-6xl">
            <div className="max-w-[680px]">
              <p className="text-sm font-semibold uppercase tracking-[0.06em] text-[#4A4A4A]">
                Membership plans
              </p>
              <h2
                id="plans-heading"
                className="font-display mt-2 text-3xl sm:text-5xl font-bold leading-[1.08] text-[#000000]"
              >
                Choose the plan that matches your pace.
              </h2>
              <p className="mt-4 text-base sm:text-lg leading-6 sm:leading-7 text-[#4A4A4A] text-pretty-measure">
                Membership is paid. Choose the plan that best suits your
                commitment and budget.
              </p>
            </div>

            <div className="mt-10 sm:mt-12 grid gap-4 sm:gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {DEFAULT_PLANS.map((plan) => (
                <article
                  key={plan.slug}
                  data-hc-border
                  className="flex flex-col justify-between rounded-2xl border border-[#D4D4D4] bg-[#F5F5F5] p-6"
                >
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#4A4A4A]">
                      {plan.name.toUpperCase()}
                    </p>
                    <p className="font-display mt-3 text-3xl sm:text-4xl font-bold tabular-nums text-[#000000]">
                      {formatNaira(plan.price_ngn)}
                    </p>
                    <p className="mt-1 text-base font-medium text-[#4A4A4A]">
                      {plan.duration_label}
                    </p>
                  </div>

                  <div className="mt-8">
                    <Link
                      href={isSignedIn ? `/dashboard?plan=${plan.slug}` : `/register?plan=${plan.slug}`}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#000000] px-4 py-2.5 text-sm font-semibold text-[#FFFFFF] transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#1F1F1F] active:scale-[0.98]"
                    >
                      <span>{isSignedIn ? `Continue (${plan.name})` : `Select ${plan.name}`}</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>

            <div
              data-hc-border
              className="mt-8 rounded-2xl border border-[#000000] bg-[#000000] p-6 sm:p-8 text-[#FFFFFF]"
            >
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#C7C7C7]">
                Payment, renewal &amp; access
              </p>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 text-base font-medium text-[#FFFFFF]">
                <li className="flex items-start gap-3">
                  <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#FFFFFF]" />
                  <span>Membership becomes active when payment is confirmed.</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#FFFFFF]" />
                  <span>
                    After you confirm payment in your dashboard, our team reaches
                    out via WhatsApp or email with onboarding access.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* 7. FAQ OBJECTION HANDLING: Pure black surface */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="bg-[#000000] py-16 sm:py-24 px-4 sm:px-6 text-[#FFFFFF]"
        >
          <div className="mx-auto max-w-4xl">
            <div className="max-w-[680px]">
              <h2
                id="faq-heading"
                className="font-display text-3xl sm:text-5xl font-bold leading-[1.08] text-[#FFFFFF]"
              >
                Questions before you join.
              </h2>
              <p className="mt-3 text-base sm:text-lg leading-6 sm:leading-7 text-[#C7C7C7] text-pretty-measure">
                Clear answers about Flow membership plans, payment, and
                onboarding.
              </p>
            </div>

            <div className="mt-8 sm:mt-10">
              <FaqAccordion />
            </div>
          </div>
        </section>

        {/* 8. CLOSING STATEMENT: Crisp white surface */}
        <section
          aria-labelledby="closing-heading"
          className="surface-light bg-[#FFFFFF] py-16 sm:py-20 px-4 sm:px-6 text-[#000000]"
        >
          <div className="mx-auto max-w-4xl">
            <h2
              id="closing-heading"
              className="font-display max-w-[680px] text-3xl sm:text-5xl font-bold leading-[1.08] text-[#000000]"
            >
              Built for people ready to shape what comes next.
            </h2>
            <p className="mt-4 max-w-[600px] text-base sm:text-lg leading-6 sm:leading-7 text-[#4A4A4A] text-pretty-measure">
              Choose your plan, register your profile, and confirm your payment
              inside your member dashboard.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href={isSignedIn ? "/dashboard" : "/register"}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#000000] px-6 py-3 text-base font-semibold text-[#FFFFFF] transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#1F1F1F] active:scale-[0.98]"
              >
                <span>{isSignedIn ? "Open member dashboard" : "Register in the community"}</span>
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
              {isSignedIn ? null : (
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center text-base font-semibold text-[#000000] underline underline-offset-4 hover:text-[#4A4A4A]"
                >
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER: Pure black surface, legal links & branded wordmark */}
      <footer className="bg-[#000000] px-4 sm:px-6 pb-10 pt-4 text-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 rounded-2xl border border-[#313131] bg-[#181818] p-6 sm:p-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <FlowWordmark className="h-5 w-auto text-[#FFFFFF]" />
            <p className="mt-3 max-w-md text-base leading-6 text-[#C7C7C7]">
              Where Africa&apos;s next generation of builders is made.
            </p>
          </div>

          <nav aria-label="Footer">
            <ul className="flex flex-wrap items-center gap-5 sm:gap-6 text-sm font-medium text-[#C7C7C7]" role="list">
              <li>
                <a
                  href="#why-flow"
                  className="inline-flex min-h-10 items-center hover:text-[#FFFFFF]"
                >
                  Why Flow
                </a>
              </li>
              <li>
                <a
                  href="#capabilities"
                  className="inline-flex min-h-10 items-center hover:text-[#FFFFFF]"
                >
                  Capabilities
                </a>
              </li>
              <li>
                <a
                  href="#plans"
                  className="inline-flex min-h-10 items-center hover:text-[#FFFFFF]"
                >
                  Plans
                </a>
              </li>
              <li>
                <Link
                  href={isSignedIn ? "/dashboard" : "/register"}
                  className="inline-flex min-h-10 items-center hover:text-[#FFFFFF]"
                >
                  {isSignedIn ? "Dashboard" : "Register"}
                </Link>
              </li>
              {isSignedIn ? null : (
                <li>
                  <Link
                    href="/login"
                    className="inline-flex min-h-10 items-center hover:text-[#FFFFFF]"
                  >
                    Sign in
                  </Link>
                </li>
              )}
              <li>
                <Link
                  href="/privacy"
                  className="inline-flex min-h-10 items-center hover:text-[#FFFFFF]"
                >
                  Privacy policy
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  className="inline-flex min-h-10 items-center hover:text-[#FFFFFF]"
                >
                  Terms
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}
