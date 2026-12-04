import Link from "next/link";
import { FlowWordmark } from "@/components/FlowWordmark";
import { ArrowRightIcon } from "@/components/Icons";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#000000] px-6 py-12 text-[#FFFFFF]">
      <header className="mx-auto w-full max-w-4xl">
        <Link href="/" aria-label="FLOW Community home">
          <FlowWordmark className="h-5 w-auto text-[#FFFFFF]" />
        </Link>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-4xl py-16">
        <div className="rounded-2xl border border-[#313131] bg-[#181818] p-8 sm:p-12">
          <p className="text-sm font-semibold tabular-nums text-[#C7C7C7]">
            404
          </p>
          <h1 className="font-display mt-3 max-w-[680px] text-4xl sm:text-5xl font-bold text-[#FFFFFF]">
            This page does not exist.
          </h1>
          <p className="mt-4 max-w-[540px] text-base leading-6 text-[#C7C7C7] text-pretty-measure">
            Return to the Flow Community landing page to learn about the
            environment or submit your email to join.
          </p>
          <div className="mt-8">
            <Link
              href="/"
              className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[#FFFFFF] bg-[#FFFFFF] px-6 py-3 text-base font-semibold text-[#000000] transition-[transform,background-color] duration-150 hover-invert-btn active:scale-[0.97]"
            >
              <span>Return to home</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-4xl text-sm text-[#C7C7C7]">
        Flow Community
      </footer>
    </div>
  );
}
