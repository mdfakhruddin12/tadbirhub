# TODO

- [ ] Define next feature goals in PLAN.md
- [x] Rebrand TadbirHub + SVG icons + restyle (2026-12-03)
- [x] Hosting: GitHub Pages https://mdfakhruddin12.github.io/tadbirhub/ (repo mdfakhruddin12/tadbirhub, main /) (2026-12-03)
- [x] Supabase Auth → URL Configuration: Site URL + Redirect URL = https://mdfakhruddin12.github.io/tadbirhub/index.html (done 2026-12-03)
- [x] Hosting: Cloudflare Pages https://tadbirhub.pages.dev/ (project tadbirhub, deploy with `scripts/deploy-cloudflare.ps1`) (2026-12-04)
- [ ] Supabase Auth → URL Configuration: add Redirect URL `https://tadbirhub.pages.dev/**`; set Site URL to `https://tadbirhub.pages.dev/` if Cloudflare is the main address (user, dashboard)
- [ ] Decide: keep GitHub Pages too, or turn it off (repo Settings → Pages)
- [x] Supabase auth code + migration prepared (2026-12-03)
- [x] Supabase project live + end-to-end tested (2026-12-03)
- [ ] Supabase: custom SMTP, then turn "Confirm email" back on; delete test accounts before launch
- [x] git init (2026-12-03)
- [x] First commit (2026-12-03)
- [x] `modules/` ignored (separate repo, 2026-12-03)
- [x] Jadual PPKI integrated, data in Supabase, PPKI roles + separate relief pools (2026-12-03)
- [ ] PPKI: import existing KP27 data once (Jadual PPKI → Eksport/Import → Import Sandaran JSON, as GPK PK or Penyelaras)
- [ ] PPKI: own relief over the KP27 timetable (KP27 has no relief; TadbirHub relief only covers lessons in the main timetable)
- [x] PPKI page: Tailwind pinned to 3.4.17, lucide pinned to 1.87.0 on jsDelivr with SRI (done 2026-12-03). Tailwind CDN sends no CORS header, so no SRI there; self-host it if stricter control is needed.
