"use client";

import React, { useEffect, useRef, useState } from "react";

const TAGLINE_LINES = [
  "Flow is not simply a community you belong to.",
  "It is an environment where young Africans",
  "become builders capable of shaping the future.",
];

/**
 * Mandatory B11 Tagline Reveal Section.
 * Words start in muted #757575 on #181818 (passing WCAG AA 3.85:1 for large text)
 * and transition individually to #FFFFFF in reading order as the section crosses
 * the viewport trigger band. Full unsplit accessible copy stays intact.
 */
export function TaglineReveal() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [revealedCount, setRevealedCount] = useState<number>(0);

  const allWords = TAGLINE_LINES.flatMap((line, lineIdx) =>
    line.split(" ").map((word, wordIdx) => ({
      word,
      lineIdx,
      wordIdx,
    }))
  );
  const totalWords = allWords.length;

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let rafId = 0;
    let isNearViewport = false;

    const updateProgress = () => {
      rafId = 0;
      if (reducedMotion.matches) {
        setRevealedCount(totalWords);
        return;
      }

      const rect = section.getBoundingClientRect();
      const vh = window.innerHeight || 900;

      // Progress runs from 0 when section top enters 85% viewport height to 1 at 28%.
      const startY = vh * 0.85;
      const endY = vh * 0.28;
      const raw = (startY - rect.top) / (startY - endY);
      const clamped = Math.max(0, Math.min(1, raw));
      setRevealedCount(Math.round(clamped * totalWords));
    };

    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateProgress);
    };

    const onScroll = () => {
      if (!isNearViewport) return;
      scheduleUpdate();
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isNearViewport = entries[0]?.isIntersecting ?? false;
        if (isNearViewport) {
          scheduleUpdate();
          window.addEventListener("scroll", onScroll, { passive: true });
        } else {
          window.removeEventListener("scroll", onScroll);
        }
      },
      { rootMargin: "120px 0px 120px 0px", threshold: 0 }
    );

    observer.observe(section);
    scheduleUpdate();
    reducedMotion.addEventListener("change", scheduleUpdate);

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      reducedMotion.removeEventListener("change", scheduleUpdate);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [totalWords]);

  let runningIndex = 0;

  return (
    <section
      ref={sectionRef}
      aria-labelledby="tagline-heading"
      className="bg-[#181818] py-16 sm:py-24 px-4 sm:px-6"
    >
      <div className="mx-auto max-w-6xl">
        <div className="max-w-[680px]">
          <h2 id="tagline-heading" className="visually-hidden">
            {TAGLINE_LINES.join(" ")}
          </h2>
          <p
            aria-hidden="true"
            className="font-display text-3xl sm:text-5xl font-bold leading-[1.08]"
          >
            {TAGLINE_LINES.map((line, lIdx) => {
              const words = line.split(" ");
              return (
                <span key={lIdx} className="block">
                  {words.map((word, wIdx) => {
                    const currentIdx = runningIndex++;
                    const active = currentIdx < revealedCount;
                    return (
                      <span
                        key={`${lIdx}-${wIdx}`}
                        className="inline-block transition-colors duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:!text-[#FFFFFF]"
                        style={{
                          color: active ? "#FFFFFF" : "#757575",
                        }}
                      >
                        {word}
                        {wIdx < words.length - 1 ? "\u00A0" : ""}
                      </span>
                    );
                  })}
                </span>
              );
            })}
          </p>
        </div>
      </div>
    </section>
  );
}
