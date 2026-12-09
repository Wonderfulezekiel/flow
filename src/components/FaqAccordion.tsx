"use client";

import React, { useState } from "react";
import { MinusIcon, PlusIcon } from "./Icons";

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: "who-can-join",
    question: "Who is Flow Community built for?",
    answer:
      "Ambitious young Africans across the continent and diaspora serious about building companies, products, and lasting impact.",
  },
  {
    id: "different-from-chat",
    question: "How is Flow different from a typical online group?",
    answer:
      "Most groups stop at casual chat and events. Flow is structured around weekly building, peer critique, and shipping real work.",
  },
  {
    id: "need-startup",
    question: "Do I already need an active startup before joining?",
    answer:
      "No. You need curiosity, discipline, and the drive to build. Founders, engineers, designers, and writers grow together here.",
  },
  {
    id: "after-join",
    question: "What happens after I register?",
    answer:
      "You land directly in your member dashboard with your selected plan and WhatsApp details ready. Once you complete payment and confirm it, our team reaches out to onboard you into Flow.",
  },
  {
    id: "cost",
    question: "How much does Flow membership cost?",
    answer:
      "Membership is paid. Choose Monthly (₦2,000 for 1 month), Quarterly (₦5,000 for 3 months), Half-Yearly (₦10,000 for 6 months), or Annually (₦20,000 for 12 months).",
  },
  {
    id: "expectations",
    question: "What does Flow expect from members?",
    answer:
      "Consistency, collaboration, and execution. We value what you build more than what you announce.",
  },
];

export function FaqAccordion() {
  const [openId, setOpenId] = useState<string>(FAQ_ITEMS[0].id);

  return (
    <div className="flex flex-col gap-3">
      {FAQ_ITEMS.map((item) => {
        const isOpen = openId === item.id;
        const panelId = `faq-panel-${item.id}`;
        const btnId = `faq-btn-${item.id}`;
        return (
          <div
            key={item.id}
            data-hc-border
            className={`rounded-xl border transition-colors duration-150 ${
              isOpen
                ? "border-[#FFFFFF] bg-[#181818]"
                : "border-[#313131] bg-[#181818]"
            }`}
          >
            <h3>
              <button
                id={btnId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenId(isOpen ? "" : item.id)}
                className="flex min-h-12 w-full items-center justify-between gap-4 rounded-xl px-4 sm:px-5 py-4 text-left text-base font-semibold text-[#FFFFFF] transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover-surface-dark"
              >
                <span>{item.question}</span>
                <span aria-hidden="true" className="shrink-0 text-[#FFFFFF]">
                  {isOpen ? (
                    <MinusIcon className="h-5 w-5" />
                  ) : (
                    <PlusIcon className="h-5 w-5" />
                  )}
                </span>
              </button>
            </h3>

            <div
              id={panelId}
              role="region"
              aria-labelledby={btnId}
              hidden={!isOpen}
              className="px-4 sm:px-5 pb-4 pt-1 text-base leading-6 text-[#C7C7C7] text-pretty-measure"
            >
              {item.answer}
            </div>
          </div>
        );
      })}
    </div>
  );
}
