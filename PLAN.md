# Plan

## Supabase sign-up / login (started 2026-12-03)

Goal: replace the local-demo accounts in `js/auth.js` (localStorage) with Supabase Auth, so accounts and school data work across devices. Keep the demo mode for previewing.

### Steps
1. **Connect** the Supabase MCP connector (user clicks Connect, signs in to Supabase). — waiting on user
2. **Project**: create (or pick) a Supabase project, region `ap-southeast-1` (Singapore). Free tier. Confirm cost with user before creating.
3. **Schema** (migration):
   - `schools` (id uuid, name, type `rendah|menengah`, join_code unique, year_start, created_at)
   - `profiles` (user_id → auth.users, school_id, name, role `gb|pengetua|gpk|guru`, gpk_title, teacher_id, pengurus_jadual, pj_by, pj_at, active)
   - `school_data` (school_id pk, data jsonb, updated_at, updated_by) — whole `Store.s` per school, same shape as today
4. **RLS**: members read own school; only ketua (gb/pengetua) edits profiles and school; `schedule` roles write `school_data`; teachers write only their own RPH (phase 2: move `rph` to its own table).
5. **RPC functions** (security definer): `register_school(...)`, `join_school(code, name, teacher_id)`, `appoint_pj / revoke_pj / change_pj`, `regen_join_code`.
6. **Client**: new `js/auth-supabase.js` with the same API as `Auth` (registerSchool, joinSchool, login, logout, current, can, …) using `@supabase/supabase-js` from CDN. `Store.save` writes to `school_data` (debounced). Pick backend in one config file (`js/config.js`: URL + anon key; empty = local demo).
7. **Auth settings**: email + password; email confirmation on; site URL = hosting URL; password reset page.
8. **Test**: register school, join with code, role guards, RLS denial checks via SQL, two browsers see same data.

### Status (2026-12-03)
- Done offline: step 3–6 code. `supabase/migrations/0001_accounts_and_school_data.sql`, `js/config.js`, `js/cloud.js`, account screens made async. Local demo unchanged and re-tested. Cloud path tested up to the network call with a dummy URL.
- Next (needs connector): create project, apply migration, set Auth URLs, fill `js/config.js`, run step 8 tests.
- Phase 2: load RPH per week instead of all; realtime refresh; row-level merge for `school_data`.

### Open questions
- Email confirmation on or off for the first test?
- Demo button is hidden when Supabase is on (demo accounts are local only). Revisit if a public demo is wanted.
