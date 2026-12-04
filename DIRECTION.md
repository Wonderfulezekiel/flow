# Flow Community — Design & Conversion Direction

## 1. Brief & Conversion Strategy
- **What it is:** Flow Community — a focused talent development and entrepreneurship community building Africa's next generation of innovators, founders, and problem solvers.
- **One offer -> One audience -> One primary action:** Ambitious young Africans enter their email and click **Join Flow** to enter the next builder cohort queue.
- **Feel:** Architectural, unflinching, kinetic.
- **Brand asset:** `flow-wordmark.svg` (strict monochrome vector wordmark, rendered in white on dark grounds and black on light grounds).
- **Hard user constraints:** Strict black-and-white theme, Next.js frontend, **zero gradients** (no background gradients, no gradient text, no glows), **zero sparkle icons**.

## 2. Refused Defaults & Anti-Slop Checklist
- Refused **Paper Edition** (warm beige ground, editorial serif, italic accent word, green/terracotta pill).
- Refused **Launch Page** (indigo/purple gradients, blurred aurora orbs, dot-grid background, fake greyscale logo walls).
- Refused **Studio Portfolio Overcorrection** (numbered `01 —` mono eyebrows, live clocks, coordinates, text-only wireframe).
- Refused fabricated round numbers (`10,000+`, `99.9%`) and fake testimonials.

## 3. Page Architecture & Visitor Questions
1. **Hero (`#000000`):** What is Flow, who is it for, and how do I join right now? Headline, subheadline, inline Email + Join Flow form, grounded continent-wide builder proof line, and interactive Dot-Matrix Africa Flow Field canvas.
2. **Problem vs. System (`#FFFFFF`):** Why does Flow exist instead of another passive chat community? Direct side-by-side comparison of passive chat groups vs. the Flow builder environment.
3. **Tagline Reveal (`#181818`):** What does Flow actually forge? Large 3-line statement revealing word by word on scroll with custom easing (`cubic-bezier(0.32, 0.72, 0, 1)`), maintaining WCAG AA contrast from `#757575` to `#FFFFFF`.
4. **What We Develop (`#FFFFFF`):** What five capabilities does Flow build? Interactive 5-pillar discipline selector covering **Entrepreneurship**, **Technology and Innovation**, **Leadership**, **Creativity**, and **Execution**.
5. **How It Works, Culture & Who It Is For (`#000000`):** What happens when I join, what are the cultural expectations, and do I fit? Three clear steps plus Culture and Builder Criteria blocks.
6. **FAQ (`#FFFFFF`), Final Join CTA (`#000000`), and Footer (`#000000`):** Six direct Q&As answering real builder objections, final Email + Join Flow conversion band, and grounded footer linking to Privacy Policy and Terms.

## 4. Visual System Tokens
- **Font:** `Archivo` (single variable typeface via `next/font/google`, weights 400–700, zero italics, zero 900 weights). Wide geometric proportions harmonize with `flow-wordmark.svg`.
- **Type Scale:** Strictly Tailwind scale (`text-xs` 12px floor through `text-6xl` 60px). Tight negative tracking (`-0.03em`) on `text-4xl`+ headings; `text-wrap: balance` on headings; `text-wrap: pretty` on body; zero hyphens inside copy.
- **Monochrome Palette (flat, zero gradients):**
  - Dark surfaces: `#000000`, `#181818`, `#1F1F1F`, `#272727`, `#313131`
  - Light surfaces: `#FFFFFF`, `#F5F5F5`, `#D4D4D4`
  - Text on dark: `#FFFFFF` (21:1) and `#C7C7C7` (12.1:1)
  - Text on light: `#000000` (21:1) and `#4A4A4A` (8.8:1)
  - Reveal muted start: `#757575` on `#181818` (3.85:1, passes WCAG AA large text before scroll)
- **Spacing & Radii:** Exact spacing steps (`0, 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96px`). Concentric radii (`inner = outer - gap`). Borders either surround all 4 sides or are omitted.
- **Icons:** Custom crisp 1.5px stroke geometric Solar/Phosphor-style icons only; no Material Symbols, no sparkles, no emojis.

## 5. Motion Signature
- **Dot-Matrix Africa Flow Field (`<canvas>`):** Geographic silhouette of Africa rendered in crisp white monochrome dots on pure black with animated vector flow currents, spring-damped pointer repulsion (`lerp 0.09`), and harmonic lock pulse upon email Join submission. Pauses offscreen via `IntersectionObserver`, caps DPR at `2`, and shows a clean static frame under `prefers-reduced-motion: reduce` or without JS.
- **Fluid Island Nav:** Floating centered pill header (`mt-6`, `rounded-full`) with morphing two-bar hamburger to X (`rotate-45` / `-rotate-45`) and staggered menu overlay (`translate-y-12 opacity-0` -> `translate-y-0 opacity-100`).
