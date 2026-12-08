"use client";

import { useState } from "react";

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: ReadonlyArray<FaqItem> = [
  {
    question: "Will people on LinkedIn be able to tell I used AI?",
    answer:
      "No—because BrandToPost never asks you to generate posts from scratch with generic prompts. It studies your real past posts, keeps a notebook of your actual work stories and opinions, and enforces a strict ban list on robotic AI phrases so every post starts from something you really said.",
  },
  {
    question: "Why personal profiles instead of Company Pages?",
    answer:
      "Because people read and trust people on LinkedIn, not corporate logos. You publish from your personal profile, and whenever you want to mention what you’re building, one toggle weaves your company in naturally without turning the post into an ad.",
  },
  {
    question: "How do the 2-minute phone calls and voice notes work?",
    answer:
      "Anytime an idea hits, talk into your browser mic for free. Or set up an optional 2-minute phone call (US numbers) on the mornings you choose—it asks three thoughtful questions like an interviewer, writes the post, and sends a 15-minute email preview so you’re always in control.",
  },
  {
    question: "What if I don’t have photos or design skills for visuals?",
    answer:
      "You don’t need either. After your post is written, BrandToPost creates matching editorial still-life artwork, minimalist ink sketches, or swipeable carousels automatically—or leaves the post text-only when plain words hit harder.",
  },
  {
    question:
      "Can I use this for a busy co-founder, executive, or my whole team?",
    answer:
      "Yes. Send any busy leader a simple voice link (no login required—they just talk for 90 seconds on their phone), or write one short company milestone and let BrandToPost draft a genuinely different personal post for each teammate to review and share.",
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="border-t border-b border-neutral-200 divide-y divide-neutral-200">
      {FAQ_ITEMS.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={item.question}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              className="w-full py-5 sm:py-6 flex items-center justify-between gap-6 text-left group"
            >
              <span className="text-base sm:text-[17px] font-medium text-[#111111] group-hover:text-[#134E8E] transition-colors">
                {item.question}
              </span>
              <span
                aria-hidden="true"
                className={`text-lg font-light shrink-0 w-5 text-center transition-transform duration-300 ${
                  isOpen
                    ? "rotate-45 text-[#134E8E]"
                    : "rotate-0 text-neutral-400"
                }`}
              >
                +
              </span>
            </button>
            <div
              className={`grid transition-all duration-300 ease-out ${
                isOpen
                  ? "grid-rows-[1fr] opacity-100"
                  : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="overflow-hidden">
                <p className="pb-6 pr-8 text-[15px] leading-relaxed text-neutral-600">
                  {item.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
