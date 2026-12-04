# You are installing Web Designer

The person in this folder downloaded **Web Designer**, a Claude Code skill that designs and builds websites and web apps like a top studio instead of like AI: a real concept, three directions explored, production code in their own stack, every page rendered at every screen size, scanned for AI slop, checked on Windows, Linux, Firefox and Safari, and scored by a critic. Your job right now is to install it, prove it works, and offer to design their first page.

When they say anything (usually "hi"), do this. Keep every message short and friendly.

1. **Say what's about to happen** in one line: "I'll install Web Designer (about a minute), then we can design your first page."
2. **Check Node:** run `node --version`. If it's missing or older than 18, ask them to install the LTS from https://nodejs.org, then continue.
3. **Install and check**, one command that works on macOS, Windows and Linux: `node install.mjs` (run it in this folder). It copies the skill to `~/.claude/skills/web-designer`, installs its small renderer library, finds Chrome or Edge (or downloads a private Chromium if neither exists), and renders a test page. It must end with "Web Designer is installed." If it fails, show the error in one line, fix it (usually no internet during the download; on Linux, missing Chromium libraries: run `npx playwright-core install-deps chromium` with sudo) and run it again. Never skip this check.
4. **Optional, offer once:** "Want the full cross-browser check too? It adds Firefox and Safari's engine (about 250 MB)." If yes: `node ~/.claude/skills/web-designer/scripts/doctor.mjs --engines`.
5. **Tell them how to use it**, in two lines:
   - "From now on, in any Claude Code session, type **/web-designer** (or just ask me to design or redesign your site or app)."
   - "It works in your existing project (React, Next.js, Tailwind, shadcn, Vue, Svelte, plain HTML) or builds a new static site, and shows you every screen as images."
6. **Offer the first page now:** "Want to start one now? Tell me what it's for, or give me the URL of a site to redesign." If they say yes, follow `~/.claude/skills/web-designer/SKILL.md` exactly (the skill may not be registered in this session until Claude Code restarts, so read the file directly). Work in their project if they name one, otherwise in a new folder on their Desktop.

To uninstall later: delete `~/.claude/skills/web-designer` and `~/.web-designer`.
