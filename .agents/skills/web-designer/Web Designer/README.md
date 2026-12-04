# Web Designer

**Websites, web apps and components that don't look like AI made them, and move like they mean it.**

Web Designer is a skill for Claude Code for websites, web apps and single components. Ask an AI for four different websites and you get one website four times: warm off-white paper, a serif headline with one word in green italics, a "New" pill above it, little mono labels, a black pill button. Ask for an app and you get a sidebar and a row of KPI cards. Nothing in it is wrong. Nothing in it was decided either.

Web Designer gives Claude the process a top studio would follow, and the tools to check the result on everyone's computer:

- **A concept, not a template.** Every project starts as something real: a night market, a seed packet, a ceramic glaze. That idea decides the type, the colour, the layout and the one moment people remember.
- **Three directions, then one.** It renders your first screen three genuinely different ways (different ground, type, imagery and layout) before it commits, and it remembers past projects so the next one never looks like the last.
- **Real content first.** Real copy, uneven numbers, believable names. Never lorem ipsum, never Acme.
- **It designs in motion.** Pieces that move like award-winning work: an object drawn in dots, a glass product turning in 3D, an agent rendered in ASCII, feature cards whose line drawings draw themselves, folders that fan as you scroll. Heroes, cards, menus, modals, for any product. It records each one as an MP4 loop.
- **Real code in your stack.** Plain HTML, React, Next.js, Tailwind, shadcn/ui, Vue, Svelte or Astro, with a proper token system, metric-matched web fonts, dark mode, and every state of an app designed (empty, loading, error, 10,000 rows).
- **It checks its own work.** Every page is rendered at phone, tablet, laptop and desktop widths and scanned for the tells of AI design and for real defects: clipped or overlapping text, button labels that wrap, sideways scrolling, contrast measured on the actual pixels, invisible keyboard focus, tiny tap targets.
- **It checks everyone else's computer.** The same page on Windows at 125% and 150% scaling with Segoe UI and real scrollbars, Windows High Contrast, Linux fonts, Android, Firefox, Safari on Mac and iPhone, a 320px reflow, reduced motion, and text 35% longer for German and Finnish.
- **Then a critic scores it** against a thirteen-line rubric, and it iterates until it passes.

It also redesigns existing sites: give it a URL or a repo and it audits what's there, keeps what works, and shows you a before and after.

---

## Install (one time, about a minute)

1. Unzip this folder.
2. Open a terminal in it and run `claude`.
3. Type `hi`. Claude installs Web Designer and checks it works.

Or run `node install.mjs` yourself.

You need **Claude Code** (it comes with a paid Claude plan) and **Node.js 18+** (https://nodejs.org), on **macOS, Windows or Linux**. It uses your Chrome or Edge to render; if you have neither, it downloads its own Chromium. For the full cross-browser check, add Firefox and WebKit with `node ~/.claude/skills/web-designer/scripts/doctor.mjs --engines`.

## Design something

In any Claude Code session, type **`/web-designer`**, or just ask: *"design a landing page for my bakery"*, *"redesign https://example.com"*, *"make our dashboard not look like every other dashboard"*.

1. Claude asks a few short questions: what it is, who it's for, the one thing a visitor should do, how it should feel, and what you already have.
2. It renders your first screen three different ways and tells you which it would pick and why.
3. It builds the real thing in your project, then shoots, scans and cross-checks it, fixes what it finds, and has a critic score it.
4. You get the code, the screenshots at every size, the cross-platform report, the design direction and the critique.

Want changes? Say *"bolder"*, *"try it dark"*, *"now the pricing page"* or *"make the social card"*.

## Good to know

- Everything runs on your computer. Nothing is uploaded.
- It remembers the looks it has made in `~/.web-designer/history.md`, so your next site doesn't come out looking like your last one.
- The Windows and Linux checks use metric-compatible stand-in fonts (Selawik for Segoe UI, Arimo for Arial, DejaVu, Ubuntu and others, all open-licensed), so line breaks match the real thing; glyph shapes are close, not identical.
- Uninstall: delete `~/.claude/skills/web-designer` and `~/.web-designer`.
