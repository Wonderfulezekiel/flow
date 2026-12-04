import type { Metadata } from "next";
import Link from "next/link";
import { FlowWordmark } from "@/components/FlowWordmark";
import { ArrowRightIcon } from "@/components/Icons";

export const metadata: Metadata = {
  title: "Terms of Participation | FLOW Community",
  description: "Community standards and participation terms for Flow Community.",
};

export default function TermsPage() {
  return (
    <div className="min-h-dvh bg-[#000000] px-6 py-12 text-[#FFFFFF]">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between gap-4 pb-12">
          <Link href="/" aria-label="Return to FLOW Community home">
            <FlowWordmark className="h-5 w-auto text-[#FFFFFF]" />
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#313131] bg-[#181818] px-4 py-2 text-sm font-semibold text-[#FFFFFF] hover-surface-dark"
          >
            <span>Back to Flow</span>
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </header>

        <main id="main-content" className="rounded-2xl border border-[#313131] bg-[#181818] p-8 sm:p-12">
          <h1 className="font-display text-3xl sm:text-5xl font-bold text-[#FFFFFF]">
            Terms of participation
          </h1>
          <p className="mt-4 text-sm font-medium text-[#C7C7C7]">
            Effective December 2026
          </p>

          <div className="mt-8 flex flex-col gap-6 text-base leading-7 text-[#C7C7C7] text-pretty-measure">
            <section>
              <h2 className="text-xl font-bold text-[#FFFFFF]">
                Builder conduct
              </h2>
              <p className="mt-2">
                Flow Community operates on high trust, direct feedback, and
                mutual respect. Members are expected to treat fellow builders
                with integrity, honor commitments in sprint teams, and never
                misrepresent shipped work.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-[#FFFFFF]">
                Intellectual property
              </h2>
              <p className="mt-2">
                Anything you build, design, write, or incorporate as a company
                within Flow belongs to you and your team. Community feedback is
                shared to help builders improve faster.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-[#FFFFFF]">
                Onboarding access
              </h2>
              <p className="mt-2">
                Submitting your email registers interest for upcoming Flow
                Community cohorts and does not guarantee immediate admission into
                every specialized track.
              </p>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
