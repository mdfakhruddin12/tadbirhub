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

## 2026-12-03 — Jadual PPKI (KP27 Pendidikan Khas) integrated
- Status: done; tested in cloud (live project) and local demo.
- Copied `modules/jadual-kp2027-pk.html` (KP27 commit 02c5b18) to `ppki/jadual-kp2027.html`; only the Firebase script tags changed. New `ppki/ppki-sync.js` stores data in Supabase table `ppki_data` (one row per school), reuses the TadbirHub Supabase client when framed, read-only mode for viewers, refetch on focus / every 60 s.
- Access: GB/Pengetua, GPK Pendidikan Khas and teachers marked PPKI can open it. Only GB/Pengetua, GPK Pendidikan Khas and ONE Penyelaras Jadual PPKI can edit. GPK Pendidikan Khas (GB/Pengetua as fallback) manages the team in tab "Pasukan PPKI".
- Migration `0002_ppki.sql` (applied as `ppki`): profiles `ppki`, `ppki_incharge`, `ppki_by`, `ppki_at` (one in-charge per school); `ppki_data` with RLS; helpers `is_gpk_ppki`, `can_view_ppki`, `can_edit_ppki`, `can_manage_ppki`, `ppki_access`; RPCs `set_ppki_member`, `set_ppki_incharge`, `clear_ppki_incharge`; `profiles_guard` blocks direct PPKI flag edits.
- Relief: new checkboxes "Guru PPKI" (teacher) and "Kelas PPKI" (class). A PPKI class or PPKI teacher's lesson only gets PPKI relief teachers; perdana never gets PPKI teachers; merge only with classes of the same kind.
- Tests: in-charge teacher saves; viewer sees banner, local edit reverted, REST update 0 rows; non-member: no nav, select empty, insert blocked by RLS, frame shows gate; teacher cannot call team RPCs; direct `profiles.ppki` update denied. Relief pools checked with crafted needs. Test rows/flags removed afterwards.
- Modified files: `supabase/migrations/0002_ppki.sql` (new), `ppki/jadual-kp2027.html` (new), `ppki/ppki-sync.js` (new), `js/ui-ppki.js` (new), `js/auth.js`, `js/cloud.js`, `js/app.js`, `js/relief.js`, `js/ui.js`, `js/ui-auth.js` (demo GPK Pendidikan Khas account), `js/icons.js`, `css/style.css`, `index.html`, `docs/supabase.md`, `TODO.md`

## 2026-12-03 — GitHub Pages hosting
- Status: live at https://mdfakhruddin12.github.io/tadbirhub/ (public repo `mdfakhruddin12/tadbirhub`, Pages from `main` /).
- Installed GitHub CLI 2.106.0 (winget); user signed in with `gh auth login`.
- Checked: site and `ppki/jadual-kp2027.html` return 200; git-ignored `supabase/.test-accounts.local.md` returns 404; live page runs in cloud mode, reaches Supabase, no console errors. Login on the live site not tested.
- Pending (user): add the Pages URL to Supabase Auth → URL Configuration so e-mail links (reset password) return to the live site.
- Modified files: `PROGRESS.md`, `TODO.md`

## 2026-12-03 — School details in Tetapan
- Status: done; tested on localhost in cloud mode (saved to `school_data`, read back).
- New card "Maklumat sekolah": logo upload (any image → resized to ≤256 px PNG by canvas; SVG script dropped), remove logo, address, phone, fax, school e-mail. Editable by Guru Besar / Pengetua only (`can('school')`); others see it disabled.
- Logo shows in the sidebar badge. Letterhead (logo, name, address, Tel / Faks / E-mel) on printed relief list, RPH week document and RPT document (also used for Classroom exports).
- Only `data:image/png|jpeg|webp;base64` logos are rendered (guards against tampered data). "Kosongkan semua data" keeps school details.
- Modified files: `js/ui.js`, `js/ui-rph.js`, `js/ui-gc.js`, `css/style.css`, `PROGRESS.md`

## 2026-12-03 — PPKI run by GPK Pendidikan Khas only
- Status: done; migration `0003_ppki_gpk_only.sql` applied (`ppki_gpk_only`).
- Manage team / Penyelaras: GPK Pendidikan Khas only. Edit Jadual PPKI: GPK Pendidikan Khas + Penyelaras. Guru Besar / Pengetua: open read-only.
- Tests: Pengetua → view only, no team tab, frame "Paparan sahaja", team RPC refused, insert blocked by RLS. GPK PK (simulated in a rolled-back transaction) → view/edit/manage true.
- Modified files: `supabase/migrations/0003_ppki_gpk_only.sql` (new), `js/auth.js`, `js/cloud.js`, `js/ui-ppki.js`, `ppki/ppki-sync.js`, `docs/supabase.md`, `PROGRESS.md`

## 2026-12-03 — Fix: Jadual PPKI view-only loop
- Bug: `RangeError: Maximum call stack size exceeded` for view-only users. KP27 `renderStep1` auto-saves on each render; the view-only guard reverted + re-rendered, which saved again (endless loop).
- Fix (`ppki/ppki-sync.js`): undo only when data really changed, and never from inside an undo (`reverting` flag).
- Tested as Pengetua (view-only): steps 0/1/2 switch with no errors; a viewer edit is still undone with the "Paparan sahaja" toast.

## 2026-12-03 — Jadual Kelas printout in the school template style
- Status: done; tested on localhost (cloud mode) for both timetables.
- New `js/tt-print.js` (`TTPrint.doc/open`): one class per A4 landscape page; class name big at top centre; school name + address line; numbered slots with times; merged cells (subject centre, teacher bottom-right, long text shrinks); R-E-H-A-T in the break column; black "blank" / grey blocked cells; footer "Jadual waktu terjana: d/m/yyyy" + system name; logo top-left when set.
- Penjadualan (Kelas tab): "Cetak kelas ini" and "Cetak semua kelas". Times come from Data sekolah → Waktu (already editable). Heading e.g. "TINGKATAN 1 (AMANAH)"; back-to-back periods of the same subject/teacher merged.
- Jadual PPKI: new `ppki/ppki-extras.js` (copied KP27 page only gains script tags):
  - "Masa Slot" button (editors only): edit slot times per stream for Isnin / Selasa–Khamis / Jumaat, saved in `appData.slotTimes` (synced), reset to defaults. Used everywhere KP27 shows times (screen, CSV, class and teacher PDF).
  - Eksport → Jadual Kelas PDF now uses the template; when a day's bell times differ from Monday's header, the cell shows its own time.
  - School name/address/logo come from TadbirHub Tetapan (`window.TadbirHub.school`).
- Test data removed afterwards (ppki_data row, PPKI flags).
- Modified files: `js/tt-print.js` (new), `ppki/ppki-extras.js` (new), `js/ui.js`, `js/app.js`, `index.html`, `ppki/jadual-kp2027.html`, `ppki/ppki-sync.js`, `PROGRESS.md`

## 2026-12-03 — Jadual Guru printout in the school template style
- Status: done; tested on localhost.
- `js/tt-print.js`: cells take `tag` (top-left, subject code) and multi-line `main` (one class per line); text size now also fits the longest word to the cell width.
- TadbirHub: Penjadualan → Guru tab "Cetak guru ini" / "Cetak semua guru"; Jadual saya "Cetak" prints the teacher's own page (or the selected class on the Jadual kelas tab). Heading "Guru NAMA"; class in the middle, subject top-left, break column empty, back-to-back periods merged.
- Jadual PPKI (`ppki/ppki-extras.js`): Jadual Guru PDF "tanpa analisis" now uses the template (Perhimpunan lists each class on its own line; per-day times shown in cells when they differ). The "dengan analisis" option keeps the original KP27 layout.
- Modified files: `js/tt-print.js`, `js/ui.js`, `js/ui-rph.js`, `ppki/ppki-extras.js`, `PROGRESS.md`

## 2026-12-03 — Analisis Jadual Waktu Guru printout
- Status: done; tested on localhost (TadbirHub data and a PPKI sample).
- `js/tt-print.js`: page `analysis: { rows: [{ name, total }], total }` + `subheading` switches to the analysis layout: bold "Jadual Waktu: NAMA", school name line, vertical full day names, subject large top-left with class small in the middle, right panel "Subjek / Jumlah" and "Bil. Pelajaran/Minggu". Grid now sits in a `.frame` with a definite height so it always fills the page (class, teacher and analysis pages checked).
- TadbirHub: "Dengan analisis" tick box beside the teacher print buttons (Penjadualan → Guru, Jadual saya). Totals count each slot once per subject; weekly total = slots taught.
- Jadual PPKI: Jadual Guru PDF "dengan analisis" now uses this template too (KP27 totals incl. weighted slots via `formatPeriodNum`).
- Modified files: `js/tt-print.js`, `js/ui.js`, `js/ui-rph.js`, `ppki/ppki-extras.js`, `PROGRESS.md`

## 2026-12-03 — New TadbirHub logo
- Status: done; checked on localhost (sidebar, login screen, landing, guru pages, favicon).
- The "TH" text badge is replaced by the new logo (graduation-cap "T" with school building). Assets in `assets/`: `logo.png` (512), `logo-96.png` (badge), `apple-touch-icon.png` (180), `favicon-32.png`.
- All three pages have favicon + apple-touch-icon links. A school logo set in Tetapan still replaces the sidebar badge.
- Modified files: `assets/*` (new), `index.html`, `guru.html`, `landing.html`, `js/ui.js`, `js/ui-auth.js`, `css/style.css`, `PROGRESS.md`

## 2026-12-03 — Pin CDN versions on the PPKI page
- Status: done; checked on localhost (Tailwind styles applied, 71 lucide icons rendered, no new console errors).
- `ppki/jadual-kp2027.html`: `cdn.tailwindcss.com` -> `cdn.tailwindcss.com/3.4.17` (same version @latest served; that CDN sends no CORS header, so no SRI). `unpkg.com/lucide@latest` -> `cdn.jsdelivr.net/npm/lucide@1.87.0/dist/umd/lucide.min.js` with SRI sha384 + crossorigin.
- Modified files: `ppki/jadual-kp2027.html`, `TODO.md`, `PROGRESS.md`

## 2026-12-04 — Cloudflare Pages hosting
- Status: done; live at https://tadbirhub.pages.dev/ (cloud mode on, logo loads, no console errors).
- `scripts/deploy-cloudflare.ps1`: exports git HEAD web files only (`index.html`, `landing.html`, `guru.html`, `assets`, `css`, `js`, `ppki`) to a temp folder and runs `wrangler@4.171.0 pages deploy` (project `tadbirhub`, branch `main`). Local-only files (test accounts, `modules/`, docs, `.claude`) are never uploaded; checked live (unknown paths fall back to index.html).
- Project was created with `--force` once (wrangler 4.171 otherwise delegates Pages to Workers); later deploys need no flag.
- Pages redirects `*.html` to clean URLs, so sign-up / reset links use `https://tadbirhub.pages.dev/`: that URL must be in Supabase Redirect URLs.
- Modified files: `scripts/deploy-cloudflare.ps1` (new), `CLAUDE.md`, `TODO.md`, `PROGRESS.md`

## 2026-12-04 — Modal checkbox fix + Data sekolah CSV import
- Status: done; tested on localhost with in-memory data (no login, nothing saved to Supabase).
- Fix: `.modal-box input { width: 100% }` stretched checkboxes ("Kecualikan daripada relief", "Guru PPKI") into wide boxes. Checkboxes/radios now excluded; `label.chk input` stays auto width.
- `js/ui-csv.js` (new): Data sekolah buttons "Templat CSV" and "Import CSV" for every tab (Guru, Kelas, Subjek, Bilik, Pelajaran, Waktu).
  - Template = current data (or example rows when empty), UTF-8 with BOM for Excel.
  - Import matches by name (lessons by subject + classes, periods by label): adds new, updates existing; empty cells keep old values; Ya/Tidak for flags.
  - References by name or short code; several values in one cell separated by `;` (`,` when the file uses `;` as separator). Delimiter auto-detected (`,` `;` tab); Windows-1252 fallback for non-UTF-8 Excel CSV.
  - Preview modal shows new / updated / rejected rows with reasons before saving; applied on a copy, then `Engine.reconcile`.
- Access: same as Data sekolah (`can('schedule')`: GB/Pengetua, GPK, Pengurus Jadual).
- Modified files: `js/ui-csv.js` (new), `js/ui.js`, `css/style.css`, `index.html`, `PROGRESS.md`

## 2026-12-04 — Leave approval (teachers apply, Pentadbir approves, then relief)
- Status: done; client tested on localhost with in-memory sample data (no login); server applied to Supabase and tested in rolled-back transactions (teacher, Pengurus Jadual, Pengetua). Security advisor: no new issues.
- Replaces the short-lived relief-approval step (Pengurus Jadual → Pentadbir approving relief lists): removed from the client; migration `0006` drops its trigger. `0004` / `0005` stay as applied history.
- Absences get `approval` = `pending` / `approved` / `rejected` (no field = approved, older data), `requestedBy` for teacher requests, `decidedBy` / `decidedAt` / `decisionNote`.
- Teacher page "Permohonan cuti" (`js/ui-leave.js`): apply (cloud RPC `submit_leave`, validated server-side), list own requests with status / rejection reason, cancel pending (`cancel_leave`).
- Kehadiran: "Menunggu kelulusan" card; Pentadbir "Lulus" / "Tolak" (reason); Pengurus Jadual records go to approval, Pentadbir records approved at once; Pentadbir cannot decide on their own leave; calendar shows pending with a dashed tag.
- Relief: only approved absences create needs; teachers with pending leave are never relief candidates; dashboard and Relief page show pending counts.
- Cloud: school data refreshes on tab focus and every 60 s when there are no unsaved local edits (so new requests appear without reloading).
- Supabase `0006_leave_approval.sql`: trigger `school_data_absence_guard` (only Pentadbir approve; teachers' pending requests survive older-copy saves; approvals survive Pengurus Jadual older-copy saves), RPCs `submit_leave`, `cancel_leave`.
- Modified files: `js/ui-leave.js` (new), `js/relief.js`, `js/ui.js`, `js/auth.js`, `js/cloud.js`, `css/style.css`, `index.html`, `supabase/migrations/0004_relief_approval.sql`, `0005_relief_approval_keep.sql`, `0006_leave_approval.sql` (new), `docs/supabase.md`, `PROGRESS.md`, `TODO.md`

## 2026-12-04 — Relief guru in KP27 module (`modules/`, separate repo)
- Status: done and tested on localhost with sample data (KR + KS, partial-day absence, auto, manual pick, merge option, print slip, stats, settings, teacher rename/delete). Committed in the KP27 repo, not yet pushed (push needs the user's OK).
- New `modules/relief.js` (port of `js/relief.js`): tab "Relief Guru"; Kehadiran (whole day or time range, no approval flow); needs per absent teacher's slots, consecutive slots merged, gabung classes as one need; candidates ranked by aliran / subject / adjacent / knows class minus today / month / load penalties; merge with a class in the same aliran; Agih Automatik; WhatsApp message; print slip; month stats + CSV; rules (limits, weights, excluded teachers). Data in `appData.relief` (synced by cloud-sync).
- Clash checks use real clock times across KR / KS. Also fixed gabung key separator (`#`) on teacher rename / delete.
- `ppki/jadual-kp2027.html` (TadbirHub copy) not changed.
- Modified files (KP27 repo): `relief.js` (new), `jadual-kp2027-pk.html`, `cloud-sync.js`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: accounts, roles, leave (separate from TadbirHub)
- Status: built and tested on localhost with an in-memory Firebase stand-in (admin / Pembuat Jadual / guru flows, leave -> relief). User enabled Email/Password and published the rules; pushed as KP27 commit 0ef241f, live site serves the new files with no console errors. Real sign-up / roles not yet tested on the live site.
- Landing `index.html` + `landing.js`: login / register (email+password with verification, Google), reset password, create school (first account = Pentadbir, join code) or join school with code (pending until approved). Old shared doc `jadual/kp2027` copied into the owner's new school on creation.
- `cloud-sync.js`: per-school data `schools/{id}/data/main`; redirects to login when signed out; roles: Pentadbir & Pembuat Jadual edit, guru read-only (edit controls hidden, local edits reverted); local cache reset when school/user changes.
- `akaun.js`: tab Cuti (guru PPKI apply, GPK approve/reject, all records), tab Pasukan (approve members, PPKI flag, Pembuat Jadual, link account to timetable name, join code, school name).
- `relief.js`: in cloud mode absences come from approved leave; pending leave keeps the teacher off the relief list; Pembuat Jadual records go to approval.
- `firestore.rules`: rewritten for users / joinCodes / schools / members / data / leave with role checks.
- TadbirHub files unchanged. PDF template change waits for the user's sample.
- Modified files (KP27 repo): `index.html`, `landing.js` (new), `firebase-init.js` (new), `akaun.js` (new), `cloud-sync.js`, `relief.js`, `jadual-kp2027-pk.html`, `firestore.rules`, `README.md`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: PDF templates from the school's samples
- Status: done; tested on localhost (KS and KR data, class / teacher / analysis exports). Pushed as KP27 commit de5ec9d.
- New `modules/print-templates.js` replaces `exportAllClassesPDF` and `exportTeachersPDF`: JW Kelas (big "TINGKATAN 1 (KELAS)" title, Mo–Fr, subject big + teacher bottom-right), JW Guru ("Guru NAME", class big + subject top-left), Analisis ("Jadual Waktu: NAME", school full name, vertical Isnin–Jumaat, Subjek/Jumlah panel + Bil. Pelajaran/Minggu). Letter landscape, merged consecutive slots, R-E-H-A-T column, black Blank, own times where a day differs from Monday (KR), footer "Jadual waktu terjana".
- School info (full name, short name, address) saved in `appData.schoolInfo`; new Eksport menu item "Maklumat Sekolah"; teacher PDF dialog prefilled from it.
- Modified files (KP27 repo): `print-templates.js` (new), `jadual-kp2027-pk.html`, `cloud-sync.js`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: leave without approval, Guru Relief role, multi-person duties
- Status: done; tested on localhost with the in-memory Firebase stand-in (admin assigns duties, guru PPKI submits leave -> approved at once, Guru Relief records absence and saves relief, Pembuat Jadual edits timetable but relief edits are reverted, old relief inside data/main moves to data/relief). Pushed as KP27 commit 274dadc; live site serves the new files. The new `firestore.rules` must be published in the Firebase Console.
- Leave: the Cuti form saves `status: 'approved'` straight away; no approve / reject; records appear in Relief Guru at once. Guru PPKI and Pentadbir fill the form for themselves; Guru Relief / Pentadbir can record for anyone and delete.
- New member flag `guruRelief` (Guru Relief): manages Relief Guru. Pembuat Jadual now only edits the timetable. Pasukan tab has a "Lantikan Tugas" card to tick several teachers for each duty.
- Relief data moved to its own doc `schools/{s}/data/relief` (write: Pentadbir / Guru Relief); `data/main` (write: Pentadbir / Pembuat Jadual) no longer holds relief.
- Modified files (KP27 repo): `akaun.js`, `cloud-sync.js`, `relief.js`, `landing.js`, `firestore.rules`, `README.md`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: e-mail invites, legacy data owner
- Status: done; tested on localhost with the in-memory Firebase stand-in (GPK invites an e-mail, that account signs in and becomes an active member with the invited role / PPKI flag, invite is removed). Pushed as KP27 commit a1a5978; the new `firestore.rules` must be published.
- New `invites/{email}` (lower-case e-mail): GPK creates / cancels in Pasukan → "Jemput melalui E-mel" (role Guru or Pentadbir, PPKI tick). `landing.js` `acceptInvite()` runs on sign-in when the account has no school.
- Rules: member create allows `status: 'active'` when an invite for the signed-in e-mail names this school, role and PPKI flag. Legacy `jadual/kp2027` read moved from mdfakhruddin376 to santisa0907@gmail.com (user: the kp2027 data is hers).
- User decision: santisa0907@gmail.com joins school code QT8F7L as Guru; mdfakhruddin376 stays Pentadbir.
- Landing copy updated (Guru Relief, invites, leave form).
- Modified files (KP27 repo): `firestore.rules`, `landing.js`, `akaun.js`, `index.html`, `README.md`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: Kod Nama guru, smaller PDF fonts
- Status: done; tested on localhost (class PDF shows codes, long teacher name title fits, Kod Nama saved / renamed / deleted with teacher). Pushed as KP27 commit 467cb69; live.
- Direktori Guru card: new "Kod Nama" field (max 12 chars, upper-case, warns on duplicate) saved in `appData.teacherCodes`; used instead of the full name inside the on-screen jadual and the JW Kelas PDF (full name when empty). Moved on rename, removed on delete; read-only users cannot edit it.
- PDF: titles auto-shrink to fit one line (JW Guru max 26pt, JW Kelas max 30pt); cell text smaller (subject 14pt, class 10pt, analysis code 12pt).
- Modified files (KP27 repo): `jadual-kp2027-pk.html`, `print-templates.js`, `cloud-sync.js`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: "Guru Kosong" relief view; Cuti permission error
- Status: done; tested on localhost (guru PPKI submits leave -> Guru Relief sees the absent teacher's periods, picks a free teacher with one click, saved to data/relief). Pushed as KP27 commit 958d2f0.
- Cuti "Tiada kebenaran": the live Firestore rules are still the first version (leave must be `pending` for guru). Fix = publish the current `firestore.rules`. Error toast now says so.
- Relief Guru: new default tab "Guru Kosong": one block per absent teacher, columns = their periods that day (time, class, subject, who is assigned), rows = every other teacher sorted by free periods then score; cells show Kosong (click to assign, click again to cancel), Mengajar (class/subject), Relief lain, Tidak hadir, Had relief penuh, Dikecualikan.
- Modified files (KP27 repo): `relief.js`, `akaun.js`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: editable slot times, notifications, small sync pill
- Status: done; tested on localhost with the in-memory Firebase stand-in (custom Monday times generated and saved -> grid header / clash intervals use them; remote leave + relief changes show pop-up and bell list; pill collapses / expands). Pushed as KP27 commit 958d2f0.
- New `slot-times.js`: "Masa Waktu" button in Langkah 3 (Pentadbir / Pembuat Jadual only). Edit start / end per slot for Isnin, Selasa–Khamis, Jumaat; "Jana" fills a day from start time + minutes per period + recess minutes; copy Monday to all; back to template. Saved in `appData.slotTimes[stream]` (shared via cloud), applied to `STREAM_CONFIGS` before render / PDF / clash checks. Slot count and recess column stay fixed; times must be 7.00 am – 6.59 pm.
- `cloud-sync.js`: status pill now a small dot + bell (click dot to show status / user / Log keluar, remembered). Notifications (pop-up + bell list, last 50 per school/user in localStorage): timetable updated by someone else, Relief Guru updated, relief duty assigned to you, new / deleted leave, new member / join request (GPK), your role or linked name changed.
- Modified files (KP27 repo): `slot-times.js` (new), `jadual-kp2027-pk.html`, `cloud-sync.js`, `akaun.js`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: relief slip PDF (from the school's aSc Substitution sample)
- Status: done; tested on localhost (2 absent teachers, some periods assigned, custom note). Pushed as KP27 commit 8ba4034.
- `relief.js` `printSlip()` rewritten: A4 portrait "JADUAL GURU GANTI (RELIEF)" with school name / logo, date, 4 counters (absent teachers, periods to cover, covered, not yet), "Guru tidak hadir hari ini" line with reason + periods (3–4, 8–9), table per period grouped by absent teacher (Waktu number + time, Subjek, Kelas, Guru Ganti, Nota, T/tangan), uncovered rows shaded with default note "Ketua Kelas / Pengawas", relief duty tally, sign lines (prepared by / GPK), printed time + school address.
- Button "Slip Relief (PDF)" on both Guru Kosong and Senarai Relief tabs; per-slot "Nota slip" field in Senarai Relief (`appData.relief.notes`, pruned with stale records).
- Modified files (KP27 repo): `relief.js`; here: `PROGRESS.md`

## 2026-12-04 — KP27 module: teachers' guide page
- Status: done; checked in the browser (desktop + mobile, BM/EN switch, light/dark switch, FAQ open/close). Pushed as KP27 commit 3ec65c1.
- New `modules/panduan.html` (self-contained, no Tailwind): register as Pentadbir, register as Guru (school code / e-mail invite), what GPK sets after joining, roles, what each tab does, daily leave -> relief flow, outputs, FAQ. Language (BM / EN) and theme (light / dark) toggles saved in localStorage (`kp2027_lang`, `kp2027_theme`); default theme follows the device.
- Linked from the login page header ("Panduan / Guide") and from the app's status pill ("Panduan").
- Only the guide page is bilingual / has dark mode; the app itself is still Malay, light only.
- Modified files (KP27 repo): `panduan.html` (new), `index.html`, `cloud-sync.js`, `README.md`; here: `PROGRESS.md`

## 2026-12-05 — KP27 module: new landing page + user reviews
- Status: built and checked in the local harness (desktop + mobile, BM/EN, light/dark, carousel, auto step tabs, review write/edit/delete, hidden reviews filtered, empty state). Pushed as KP27 commit 6d2d591. The new `reviews` rules must be published in Firebase Console before reviews can be saved.
- Landing ideas taken from main.bcl.my (functions only; KP27 colours/fonts kept): sticky header + mobile menu, rotating hero word, screen carousel, "Tanpa…" cards, 3-step auto tabs with progress, role cards, feature grid, dark flow section, reviews, FAQ + FAQPage schema, CTA band, footer, back-to-top progress ring.
- No dummy reviews: only real reviews from active school members are shown.
- Modified files (KP27 repo): `index.html`, `landing.js` (bilingual auth card), `landing.css` (new), `landing-ui.js` (new), `reviews.js` (new), `jadual-kp2027-pk.html` (loads reviews.js), `firestore.rules` (reviews), `README.md`; here: `PROGRESS.md`

## 2026-12-05 — KP27 module: emerald + gold rebrand
- Status: done in landing page, app and guide; checked in the local harness (landing light/dark, app Pilih Aliran + Relief, guide light/dark). Pushed as KP27 commit 777ebb6.
- How: `tailwind.config` maps `blue` to an emerald scale (600 = #047857) and `indigo` to a gold scale (600 darkened to #8f6a05 for white-text contrast). Violet gradients and slate/navy banners changed to deep green. Print accents and the class-print badge changed to green.
- Modified files (KP27 repo): `index.html`, `landing.css`, `jadual-kp2027-pk.html`, `panduan.html`, `print-templates.js`, `relief.js`, `akaun.js`, `README.md`; here: `PROGRESS.md`
