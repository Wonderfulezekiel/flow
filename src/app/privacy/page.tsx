import type { Metadata } from "next";
import Link from "next/link";
import { FlowWordmark } from "@/components/FlowWordmark";
import { ArrowRightIcon } from "@/components/Icons";

export const metadata: Metadata = {
  title: "Privacy Policy | FLOW Community",
  description: "How Flow Community collects and uses onboarding email addresses.",
};

export default function PrivacyPage() {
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
            Privacy policy
          </h1>
          <p className="mt-4 text-sm font-medium text-[#C7C7C7]">
            Effective December 2026
          </p>

          <div className="mt-8 flex flex-col gap-6 text-base leading-7 text-[#C7C7C7] text-pretty-measure">
            <section>
              <h2 className="text-xl font-bold text-[#FFFFFF]">
                Information we collect
              </h2>
              <p className="mt-2">
                When you enter your email address and click Join on Flow
                Community, we record only the email address you submit in order
                to review onboarding readiness and notify you when cohort seats
                open.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-[#FFFFFF]">
                How your email is used
              </h2>
              <p className="mt-2">
                We use your email solely for Flow Community onboarding updates,
                builder cohort invitations, and essential program notices. We do
                not sell, rent, or trade member emails with third parties.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-[#FFFFFF]">
                Removal requests
              </h2>
              <p className="mt-2">
                You may request deletion of your email address from the Flow
                Community queue at any time before or after onboarding.
              </p>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
