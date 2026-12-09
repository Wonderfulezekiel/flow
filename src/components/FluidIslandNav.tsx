"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FlowWordmark } from "./FlowWordmark";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const NAV_ITEMS = [
  { id: "why-flow", label: "Why Flow", href: "#why-flow" },
  { id: "capabilities", label: "Capabilities", href: "#capabilities" },
  { id: "plans", label: "Plans", href: "#plans" },
  { id: "faq", label: "FAQ", href: "#faq" },
];

export function FluidIslandNav() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeId, setActiveId] = useState<string>("why-flow");
  const [isSignedIn, setIsSignedIn] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let mounted = true;
    const supabase = getSupabaseBrowserClient();
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setIsSignedIn(Boolean(data.session));
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setIsSignedIn(Boolean(session));
      }
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const sections = NAV_ITEMS.map((item) => document.getElementById(item.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );
    if (!sections.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        }
      },
      { rootMargin: "-35% 0px -55% 0px", threshold: 0.01 }
    );

    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <>
      <header className="sticky top-0 z-40 w-full pt-4 sm:pt-6 px-4 pointer-events-none">
        <div className="mx-auto w-max max-w-full pointer-events-auto">
          <nav
            aria-label="Primary"
            data-hc-border
            className="flex items-center gap-3 sm:gap-6 rounded-full border border-[#313131] bg-[#181818]/90 backdrop-blur-xl px-4 py-2 text-[#FFFFFF]"
          >
            <Link
              href="/"
              aria-label="FLOW Community home"
              className="flex items-center rounded-full px-2 py-1 text-[#FFFFFF] transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]"
            >
              <FlowWordmark className="h-4 w-auto" />
            </Link>

            <ul className="hidden md:flex items-center gap-1" role="list">
              {NAV_ITEMS.map((item) => {
                const isActive = activeId === item.id;
                return (
                  <li key={item.id}>
                    <a
                      href={item.href}
                      aria-current={isActive ? "location" : undefined}
                      className={`inline-flex min-h-9 items-center rounded-full px-3 py-1.5 text-sm font-medium transition-[background-color,color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                        isActive
                          ? "bg-[#272727] text-[#FFFFFF]"
                          : "text-[#C7C7C7] hover:text-[#FFFFFF]"
                      }`}
                    >
                      {item.label}
                    </a>
                  </li>
                );
              })}
            </ul>

            <Link
              href={isSignedIn ? "/dashboard" : "/login"}
              className="hidden md:inline-flex min-h-9 items-center rounded-full border border-[#313131] bg-[#000000] px-3.5 py-1.5 text-sm font-semibold text-[#FFFFFF] transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover-surface-dark active:scale-[0.97]"
            >
              {isSignedIn ? "Dashboard" : "Sign in"}
            </Link>

            <button
              ref={triggerRef}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="fluid-nav-overlay"
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[#313131] bg-[#1F1F1F] text-[#FFFFFF] transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover-surface-dark active:scale-[0.97] md:hidden"
            >
              <span
                aria-hidden="true"
                className={`absolute h-[1.5px] w-4 bg-[#FFFFFF] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  menuOpen ? "translate-y-0 rotate-45" : "-translate-y-1.5 rotate-0"
                }`}
              />
              <span
                aria-hidden="true"
                className={`absolute h-[1.5px] w-4 bg-[#FFFFFF] transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  menuOpen ? "translate-y-0 -rotate-45" : "translate-y-1.5 rotate-0"
                }`}
              />
            </button>
          </nav>
        </div>
      </header>

      {/* Screen-filling modal navigation overlay */}
      <div
        id="fluid-nav-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
        aria-hidden={!menuOpen}
        inert={!menuOpen ? true : undefined}
        className={`fixed inset-0 z-50 flex flex-col justify-between bg-[#000000]/95 backdrop-blur-3xl p-6 transition-opacity duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] md:hidden ${
          menuOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <div className="flex items-center justify-between pt-2">
          <FlowWordmark className="h-5 w-auto text-[#FFFFFF]" />
          <button
            ref={closeRef}
            type="button"
            aria-label="Close navigation menu"
            onClick={() => {
              setMenuOpen(false);
              triggerRef.current?.focus();
            }}
            className="relative flex h-11 w-11 items-center justify-center rounded-full border border-[#313131] bg-[#181818] text-[#FFFFFF] transition-[transform,background-color] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]"
          >
            <span
              aria-hidden="true"
              className="absolute h-[1.5px] w-4 rotate-45 bg-[#FFFFFF]"
            />
            <span
              aria-hidden="true"
              className="absolute h-[1.5px] w-4 -rotate-45 bg-[#FFFFFF]"
            />
          </button>
        </div>

        <nav aria-label="Overlay" className="my-auto">
          <ul className="flex flex-col gap-4" role="list">
            {NAV_ITEMS.map((item, idx) => {
              const delayClasses = [
                "delay-100",
                "delay-150",
                "delay-200",
                "delay-250",
              ];
              return (
                <li
                  key={item.id}
                  className={`transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    delayClasses[idx] || "delay-100"
                  } ${
                    menuOpen
                      ? "translate-y-0 opacity-100"
                      : "translate-y-12 opacity-0"
                  }`}
                >
                  <a
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className="font-display block py-2 text-3xl font-bold text-[#FFFFFF]"
                  >
                    {item.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div
          className={`flex flex-col gap-3 rounded-2xl border border-[#313131] bg-[#181818] p-4 transition-[transform,opacity] duration-700 delay-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
            menuOpen ? "translate-y-0 opacity-100" : "translate-y-12 opacity-0"
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            {isSignedIn ? (
              <Link
                href="/dashboard"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#000000]"
              >
                Open member dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/register"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[#FFFFFF] px-4 py-2.5 text-sm font-semibold text-[#000000]"
                >
                  Register in the community
                </Link>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#313131] bg-[#000000] px-4 py-2.5 text-sm font-semibold text-[#FFFFFF]"
                >
                  Sign in
                </Link>
              </>
            )}
          </div>
          <p className="text-sm font-medium text-[#C7C7C7]">
            Where Africa&apos;s next generation of builders is made.
          </p>
        </div>
      </div>
    </>
  );
}
