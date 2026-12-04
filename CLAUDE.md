# TadbirHub (sistem-guru)

Static web app for teachers: timetable, attendance, relief, RPH/RPT, Google Classroom export. UI text is Malay.

- Stack: plain HTML/CSS/JS, no build step. Optional Firebase (auth + Firestore) via `modules/cloud-sync.js`, `modules/firebase-config.js`, `modules/firestore.rules`.
- Entry: `index.html`, `landing.html`, `guru.html`. Logic in `js/` (store, engine, ui-*, gclass, relief, auth). Styles in `css/`.
- Dev server: `.claude/launch.json` → `python -m http.server 5500` (preview name `sistem-guru`).
- Docs: `docs/google-classroom.md`, `docs/supabase.md`, `modules/README.md`.
- Accounts: local demo by default; Supabase when `js/config.js` is filled (`js/cloud.js`, `supabase/migrations/`).
- Hosting: Cloudflare Pages https://tadbirhub.pages.dev/ — deploy committed files with `scripts/deploy-cloudflare.ps1` (needs `npx wrangler@4.171.0 login`). Pages serves clean URLs (`/index.html` → `/`). Also GitHub Pages from `main`.
- Git repo (branch `main`). `modules/` is a separate repo (Pengurusan-Jadual-Waktu-KP27), git-ignored here.

Memory files: `PLAN.md`, `PROGRESS.md`, `TODO.md` — read only relevant parts; update after each task.
