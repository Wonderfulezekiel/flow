"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AfricaFlowCanvas } from "./AfricaFlowCanvas";
import { CapabilitiesShowcase } from "./CapabilitiesShowcase";
import { FaqAccordion } from "./FaqAccordion";
import { FlowWordmark } from "./FlowWordmark";
import { FluidIslandNav } from "./FluidIslandNav";
import { ArrowRightIcon, CheckIcon } from "./Icons";
import { JoinForm } from "./JoinForm";
import { TaglineReveal } from "./TaglineReveal";

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Enter your email",
    body: "Submit your email in the hero form above to register for upcoming cohort onboarding.",
  },
  {
    step: "02",
    title: "Build with sharp peers",
    body: "Work through focused sprint cycles, candid critiques, and product reviews.",
  },
  {
    step: "03",
    title: "Launch real ventures",
    body: "Turn raw concepts into shipped products, capable teams, and lasting companies.",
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
  const [pulseKey, setPulseKey] = useState(0);

  const handleBackToSignup = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const input = document.getElementById("hero-email");
    if (input) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
      window.setTimeout(() => {
        input.focus({ preventScroll: true });
      }, 300);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#000000] text-[#FFFFFF]">
      <FluidIslandNav />

      <main id="main-content" className="flex-1">
        {/* 1. HERO: Black ground, single email + Join CTA, dot-matrix Africa richness */}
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

              <div className="mt-6 w-full">
                <JoinForm
                  inputId="hero-email"
                  variant="dark"
                  onJoinSuccess={() => setPulseKey((k) => k + 1)}
                />
              </div>

              <p className="mt-4 max-w-[540px] text-base leading-6 text-[#C7C7C7]">
                We value what you build, not what you say you want to build.
              </p>
            </div>

            <div className="lg:col-span-5">
              <AfricaFlowCanvas pulseKey={pulseKey} />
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
                Three clear stages take you from first email to building with a
                high standard cohort.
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

        {/* 6. FAQ OBJECTION HANDLING: Crisp white surface */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="surface-light bg-[#FFFFFF] py-16 sm:py-24 px-4 sm:px-6 text-[#000000]"
        >
          <div className="mx-auto max-w-4xl">
            <div className="max-w-[680px]">
              <h2
                id="faq-heading"
                className="font-display text-3xl sm:text-5xl font-bold leading-[1.08] text-[#000000]"
              >
                Questions before you join.
              </h2>
              <p className="mt-3 text-base sm:text-lg leading-6 sm:leading-7 text-[#4A4A4A] text-pretty-measure">
                Clear answers about Flow membership and onboarding.
              </p>
            </div>

            <div className="mt-8 sm:mt-10">
              <FaqAccordion />
            </div>
          </div>
        </section>

        {/* 7. CLOSING STATEMENT: Pure black surface, links back to the single Hero Join form */}
        <section
          aria-labelledby="closing-heading"
          className="bg-[#000000] py-16 sm:py-20 px-4 sm:px-6 text-[#FFFFFF]"
        >
          <div className="mx-auto max-w-4xl">
            <h2
              id="closing-heading"
              className="font-display max-w-[680px] text-3xl sm:text-5xl font-bold leading-[1.08] text-[#FFFFFF]"
            >
              Built for people ready to shape what comes next.
            </h2>
            <p className="mt-4 max-w-[600px] text-base sm:text-lg leading-6 sm:leading-7 text-[#C7C7C7] text-pretty-measure">
              One action gets you in queue. Submit your email at the top of the
              page when you are ready to start.
            </p>
            <div className="mt-6">
              <a
                href="#join-flow"
                onClick={handleBackToSignup}
                className="inline-flex min-h-11 items-center gap-2 text-base font-semibold text-[#FFFFFF] underline underline-offset-4 hover:text-[#C7C7C7]"
              >
                <span>Go to email sign up</span>
                <ArrowRightIcon className="h-4 w-4" />
              </a>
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
