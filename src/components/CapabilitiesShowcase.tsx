"use client";

import React, { useState } from "react";
import {
  CodeBlockIcon,
  CompassIcon,
  PenNibIcon,
  TargetIcon,
  UsersIcon,
} from "./Icons";

interface CapabilityItem {
  id: string;
  title: string;
  summary: string;
  practice: string;
  outcome: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const CAPABILITIES: CapabilityItem[] = [
  {
    id: "entrepreneurship",
    title: "Entrepreneurship",
    summary:
      "Turning ideas into businesses, reading markets clearly, and building companies that last.",
    practice:
      "Customer discovery sprints and business teardowns rooted in African markets.",
    outcome: "Validated demand and clear commercial execution.",
    Icon: CompassIcon,
  },
  {
    id: "technology",
    title: "Technology and innovation",
    summary:
      "Using modern technology to solve real problems and ship genuinely useful products.",
    practice:
      "Focused build sprints and live product critiques focused on real utility.",
    outcome: "Working software shipped under real constraints.",
    Icon: CodeBlockIcon,
  },
  {
    id: "leadership",
    title: "Leadership",
    summary:
      "Developing builders who can lead teams, make tough calls, and own outcomes.",
    practice:
      "Peer team leadership and candid retrospectives with high accountability.",
    outcome: "Builders capable of rallying teams to ship together.",
    Icon: UsersIcon,
  },
  {
    id: "creativity",
    title: "Creativity",
    summary:
      "Building craft in design, writing, storytelling, and creative problem solving.",
    practice:
      "Product storytelling reviews and interface craft critiques that sharpen clarity.",
    outcome: "Work and narratives clear enough to earn trust fast.",
    Icon: PenNibIcon,
  },
  {
    id: "execution",
    title: "Execution",
    summary:
      "Moving past talking and planning into building, launching, and iterating fast.",
    practice:
      "Weekly shipping checkpoints measured by finished work and user feedback.",
    outcome: "A repeatable bias toward action and launched products.",
    Icon: TargetIcon,
  },
];

export function CapabilitiesShowcase() {
  const [selectedId, setSelectedId] = useState<string>(CAPABILITIES[0].id);
  const selected =
    CAPABILITIES.find((item) => item.id === selectedId) || CAPABILITIES[0];
  const ActiveIcon = selected.Icon;

  return (
    <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
      <div className="lg:col-span-7 flex flex-col gap-3">
        {CAPABILITIES.map((cap, index) => {
          const isSelected = cap.id === selected.id;
          const RowIcon = cap.Icon;
          return (
            <button
              key={cap.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedId(cap.id)}
              className={`group flex w-full items-start gap-3 sm:gap-4 rounded-xl border p-4 sm:p-5 text-left transition-[transform,background-color,border-color,color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.99] ${
                isSelected
                  ? "border-[#000000] bg-[#000000] text-[#FFFFFF]"
                  : "border-[#D4D4D4] bg-[#FFFFFF] text-[#000000] hover-surface-light"
              }`}
            >
              <RowIcon
                className={`mt-1 h-5 w-5 shrink-0 ${
                  isSelected ? "text-[#FFFFFF]" : "text-[#000000]"
                }`}
              />

              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-base sm:text-lg font-bold tracking-tight">
                    {cap.title}
                  </h3>
                  <span
                    className={`tabular-nums text-xs font-semibold ${
                      isSelected ? "text-[#C7C7C7]" : "text-[#4A4A4A]"
                    }`}
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <p
                  className={`mt-1 text-base leading-6 text-pretty-measure ${
                    isSelected ? "text-[#C7C7C7]" : "text-[#4A4A4A]"
                  }`}
                >
                  {cap.summary}
                </p>

                {isSelected && (
                  <p className="mt-3 text-base leading-6 text-[#FFFFFF] lg:hidden">
                    {cap.practice}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Desktop live inspector card */}
      <aside
        aria-live="polite"
        data-hc-border
        className="hidden lg:flex lg:col-span-5 flex-col justify-between rounded-2xl border border-[#000000] bg-[#000000] p-8 text-[#FFFFFF] min-h-[420px]"
      >
        <div>
          <div className="flex items-center justify-between gap-4">
            <ActiveIcon className="h-7 w-7 text-[#FFFFFF]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[#C7C7C7]">
              Core discipline
            </span>
          </div>

          <h3 className="font-display mt-6 text-3xl font-bold text-[#FFFFFF]">
            {selected.title}
          </h3>
          <p className="mt-4 text-base leading-6 text-[#C7C7C7] text-pretty-measure">
            {selected.summary}
          </p>

          <div className="mt-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#C7C7C7]">
              Inside Flow
            </p>
            <p className="mt-2 text-base leading-6 text-[#FFFFFF] text-pretty-measure">
              {selected.practice}
            </p>
          </div>
        </div>

        <div className="mt-8 pt-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#C7C7C7]">
            Expected outcome
          </p>
          <p className="mt-2 text-lg font-semibold text-[#FFFFFF]">
            {selected.outcome}
          </p>
        </div>
      </aside>
    </div>
  );
}
