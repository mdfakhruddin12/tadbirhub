# Progress

## 2026-12-03 — Token-optimization setup
- Status: done
- Installed plugins (user scope): `caveman@caveman` 5.1.0, `usage-bar@cocombee` 0.3.0 (source audited)
- Modified files: `~/.claude/CLAUDE.md` (new), `~/.claude/settings.json` (plugins), `CLAUDE.md`, `PLAN.md`, `PROGRESS.md`, `TODO.md` (new)

## 2026-12-03 — Git init
- Status: done. First commit `4c0dde6` on `main`; repo-local author `cydbotics`.
- `modules/` removed from index and added to .gitignore (separate repo).
- Modified files: `.gitignore` (new), `CLAUDE.md`, `TODO.md`, `PROGRESS.md`

## 2026-12-03 — Rebrand to TadbirHub + management-system restyle
- Status: done, checked in browser (desktop 1280px, mobile 375px, teacher page, landing). No console errors.
- Name Jadual Pintar → TadbirHub (logo "TH") in app, login, teacher page, landing, docs. localStorage keys unchanged (`jadual-pintar-v1`, `jp-*`) so saved data still loads.
- Emoji UI icons → inline SVG line icons (`js/icons.js`: `ic(name)`, `hydrateIcons()` for static HTML). Kept on purpose: 🙏/📱 in WhatsApp message text, ★ in select options, ✓ ticks in landing CSS/mock.
- New look: white sidebar with icon nav and gradient active marker, lavender canvas, soft-shadow cards, segmented tabs, dark pill primary buttons, blurred modal backdrop. Type weights ≤500.
- Modified files: `js/icons.js` (new), `css/style.css`, `css/guru.css`, `index.html`, `guru.html`, `landing.html`, `js/ui.js`, `js/ui-rph.js`, `js/ui-gc.js`, `js/ui-auth.js`, `js/guru.js`, `js/gclass.js`, `docs/google-classroom.md`, `CLAUDE.md`
