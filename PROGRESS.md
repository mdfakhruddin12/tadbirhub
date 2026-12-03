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

## 2026-12-03 — Supabase sign-up/login (prepared, not connected)
- Status: code ready; Supabase project not created yet (connector not connected).
- SQL migration: tables `schools`, `profiles`, `school_data`, `rph`, `rpt`, `gc_submissions`; RLS per school and role; column grants; guards (PJ only via functions, ≥1 active ketua, teacher can't approve own RPH, approved RPH locked); RPCs `school_by_code`, `complete_signup`, `regen_join_code`, `appoint_pj`, `revoke_pj`, `change_pj`.
- Client: `js/config.js` (empty = local demo), `js/cloud.js` (Supabase SDK 2.45.4 pinned with SRI; same Auth API; per-record sync for rph/rpt/gcs). `Auth` is now `let` so it can be swapped.
- UI: account calls awaited; cloud mode hides demo box and "Cipta akaun", adds "Lupa kata laluan?", sends reset links instead of setting passwords.
- Testing: local demo login, PJ appoint/revoke, new join code, join lookup, register with sample data — all pass. Cloud mode with dummy URL: SDK loads, UI switches, network error shown in Malay.
- Modified files: `supabase/migrations/0001_accounts_and_school_data.sql` (new), `js/config.js` (new), `js/cloud.js` (new), `docs/supabase.md` (new), `js/app.js`, `js/auth.js`, `js/ui-auth.js`, `js/ui.js`, `index.html`, `PLAN.md`, `TODO.md`

## 2026-12-03 — Supabase project live
- Project `tadbirhub` (ref `pjwtoyaqefoxkckmbodt`, org cydbotics, ap-southeast-1, free tier).
- Migration `accounts_and_school_data` applied (also revokes default EXECUTE from `authenticated` on helper/trigger functions).
- Security advisor: only warns that intended RPCs (school_by_code for anon; complete_signup, PJ functions, role helpers for signed-in users) are callable — expected.
- `js/config.js` filled with project URL + legacy anon key. Browser check: cloud mode on, anon `school_by_code` RPC works.
- Waiting on user: turn off "Confirm email" (built-in SMTP only mails team members, 2/hour) and set Site URL / redirect URLs. Then full sign-up tests.

## 2026-12-03 — Supabase end-to-end test (Confirm email off)
- Status: all pass, no code fixes needed.
- Register school (sample data) → school, profile (pengetua), school_data saved on server.
- Join with code (lower-case accepted) → guru linked to teacher; teacher menu only.
- Teacher RPH "hantar" saved to `rph` table. REST probes with teacher token: wipe school_data (0 rows), self-approve RPH (refused), self-promote role (0 rows), set pengurus_jadual (403), call appoint_pj (refused), insert school (403); teacher sees only own RPH.
- Pengetua: users list, appoint PJ (pj_by recorded), approve RPH (server status disemak), last-ketua self-demote refused, new join code, no "Cipta akaun".
- Teacher as PJ: schedule pages shown, school_data write allowed; approved RPH form locked.
- Test accounts (password in git-ignored `supabase/.test-accounts.local.md`): pengetua.test@ / guru.test@tadbirhub.test, school "SMK Ujian Awan".
- Before real use: custom SMTP, then turn "Confirm email" back on.
- Modified files: `js/config.js`, `supabase/migrations/0001_accounts_and_school_data.sql` (revoke EXECUTE from authenticated too), `.gitignore`, `PROGRESS.md`, `TODO.md`
