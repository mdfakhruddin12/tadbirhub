'use strict';
/* ==========================================================
   Supabase back-end (used when js/config.js has a URL and key).

   - Swaps the local-demo Auth (js/auth.js) for one with the same
     API, backed by Supabase Auth + the tables in supabase/migrations.
   - Loads the school's data from Supabase and saves changes back:
     school_data (whole Store.s minus rph/rpt/gcs) is written only by
     users who may schedule; rph / rpt / gcs are saved record by record,
     so a teacher only ever writes their own RPH.
   Reads used by the UI stay synchronous: they come from a cache filled
   at sign-in.
   ========================================================== */
const Cloud = (() => {
  const cfg = window.TADBIR_CONFIG || {};
  const on = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  const SDK_SRI = 'sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o';
  let sb = null;

  /* ---------- helpers ---------- */
  const fail = msg => { throw new Error(msg); };
  const info = msg => Object.assign(new Error(msg), { info: true });
  const appUrl = () => location.origin + location.pathname;
  function msgFor(e) {
    const m = e?.message || String(e);
    if (/Invalid login credentials/i.test(m)) return 'E-mel atau kata laluan salah.';
    if (/Email not confirmed/i.test(m)) return 'Sahkan e-mel anda dahulu. Klik pautan dalam e-mel pengesahan.';
    if (/already registered/i.test(m)) return 'E-mel ini sudah didaftarkan.';
    if (/rate limit|too many/i.test(m)) return 'Terlalu banyak cubaan. Cuba lagi sebentar.';
    if (/profiles_teacher_once/.test(m)) return 'Guru ini sudah dipautkan kepada akaun lain.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Tiada sambungan ke pelayan. Semak internet anda.';
    return m;
  }
  const ok = ({ data, error }) => { if (error) fail(msgFor(error)); return data; };
  function loadSdk() {
    if (window.supabase?.createClient) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = SDK; s.integrity = SDK_SRI; s.crossOrigin = 'anonymous';
      s.onload = () => res(); s.onerror = () => rej(new Error('Tidak dapat memuatkan Supabase. Semak sambungan internet.'));
      document.head.appendChild(s);
    });
  }

  /* ---------- Auth with the same API as js/auth.js ---------- */
  const Local = Auth;
  const toUser = p => ({
    id: p.id, schoolId: p.school_id, name: p.name, email: p.email, role: p.role, gpkTitle: p.gpk_title || '',
    teacherId: p.teacher_id, pengurusJadual: !!p.pengurus_jadual, pjBy: p.pj_by, pjAt: p.pj_at ? Date.parse(p.pj_at) : null, active: p.active,
    ppki: !!p.ppki, ppkiIncharge: !!p.ppki_incharge, ppkiBy: p.ppki_by, ppkiAt: p.ppki_at ? Date.parse(p.ppki_at) : null,
  });
  const toSchool = s => ({ id: s.id, name: s.name, type: s.type, code: s.join_code });
  let me = null, list = [];

  async function loadUsers() {
    list = (ok(await sb.from('profiles').select('*').eq('school_id', me.school.id)) || []).map(toUser);
  }
  function putUser(p) {
    const u = toUser(p), i = list.findIndex(x => x.id === u.id);
    if (i >= 0) list[i] = u; else list.push(u);
    if (me && u.id === me.user.id) me.user = u;
    return u;
  }
  /** Reads the session, finishes a pending sign-up, and caches profile, school and (for ketua) users. */
  async function init() {
    me = null; list = [];
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    let prof = ok(await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle());
    if (!prof) prof = ok(await sb.rpc('complete_signup'));
    if (!prof.active) { await sb.auth.signOut(); fail('Akaun ini telah dinyahaktifkan oleh pentadbir.'); }
    const school = ok(await sb.from('schools').select('*').eq('id', prof.school_id).single());
    me = { user: toUser(prof), school: toSchool(school) };
    if (Local.can('users', me) || Local.can('ppkiManage', me)) await loadUsers();
    return me;
  }
  async function signUp(email, password, signup) {
    const p = Local.pwProblem(password); if (p) fail(p);
    const { data, error } = await sb.auth.signUp({ email: String(email).trim(), password, options: { data: { signup }, emailRedirectTo: appUrl() } });
    if (error) fail(msgFor(error));
    if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) fail('E-mel ini sudah didaftarkan.');
    if (!data.session) throw info(`E-mel pengesahan telah dihantar ke ${email}. Klik pautan dalam e-mel itu, kemudian log masuk.`);
    return init();
  }

  const CloudAuth = {
    mode: 'cloud',
    get me() { return me; },
    current: () => me,
    init,
    async registerSchool({ schoolName, type, name, email, password }) {
      if (!String(schoolName || '').trim()) fail('Nama sekolah diperlukan.');
      if (!SCHOOL_TYPES[type]) fail('Pilih jenis sekolah.');
      if (!String(name || '').trim()) fail('Nama diperlukan.');
      return signUp(email, password, { kind: 'register', schoolName: schoolName.trim(), type, name: name.trim() });
    },
    async lookupCode(code) {
      const r = ok(await sb.rpc('school_by_code', { p_code: String(code || '') }));
      return r ? { school: r.school, teachers: r.teachers || [] } : null;
    },
    async joinSchool({ code, name, email, password, teacherId }) {
      if (!String(name || '').trim()) fail('Nama diperlukan.');
      return signUp(email, password, { kind: 'join', code: String(code || '').trim().toUpperCase(), name: name.trim(), teacherId: teacherId || '' });
    },
    async login({ email, password }) {
      ok(await sb.auth.signInWithPassword({ email: String(email).trim(), password }));
      return init();
    },
    logout() { me = null; list = []; Data.reset(); sb.auth.signOut(); },
    async forgotPassword(email) {
      ok(await sb.auth.resetPasswordForEmail(String(email).trim(), { redirectTo: appUrl() }));
    },
    users: () => list,
    createUser() { fail('Pengguna mendaftar sendiri melalui "Sertai sekolah" dengan kod sekolah.'); },
    seedUser() { fail('Tidak tersedia dalam mod awan.'); },
    async updateUser(id, patch) {
      const cols = {};
      if ('name' in patch) cols.name = patch.name;
      if ('role' in patch) cols.role = patch.role;
      if ('gpkTitle' in patch) cols.gpk_title = patch.gpkTitle || '';
      if ('teacherId' in patch) cols.teacher_id = patch.teacherId || null;
      if ('active' in patch) cols.active = !!patch.active;
      if ('pengurusJadual' in patch) fail('Guna butang Lantik / Tukar / Batal dalam kad Pengurus Jadual.');
      return putUser(ok(await sb.from('profiles').update(cols).eq('id', id).select().single()));
    },
    async appointPJ(id) { return putUser(ok(await sb.rpc('appoint_pj', { p_user: id }))); },
    async revokePJ(id) { return putUser(ok(await sb.rpc('revoke_pj', { p_user: id }))); },
    async changePJ(fromId, toId) {
      const to = putUser(ok(await sb.rpc('change_pj', { p_from: fromId, p_to: toId })));
      await loadUsers();
      return to;
    },
    /* PPKI team: GPK Pendidikan Khas only; checked again on the server. */
    async setPpkiMember(id, on) { return putUser(ok(await sb.rpc('set_ppki_member', { p_user: id, p_on: !!on }))); },
    async setPpkiIncharge(id) {
      const u = putUser(ok(await sb.rpc('set_ppki_incharge', { p_user: id })));
      await loadUsers();
      return u;
    },
    async clearPpkiIncharge() { ok(await sb.rpc('clear_ppki_incharge')); await loadUsers(); },
    /** Teacher leave request: the server appends it to school_data as 'pending' (teachers cannot write school_data). */
    async submitLeave(a) {
      return ok(await sb.rpc('submit_leave', { p_date: a.date, p_date_to: a.dateTo || null, p_from: a.from, p_to: a.to, p_reason: a.reason, p_note: a.note || '' }));
    },
    async cancelLeave(id) { ok(await sb.rpc('cancel_leave', { p_id: id })); },
    /** In cloud mode nobody sees other people's passwords: send a reset link instead. */
    async setPassword(id) {
      const u = list.find(x => x.id === id); if (!u) fail('Pengguna tidak dijumpai.');
      await CloudAuth.forgotPassword(u.email);
    },
    async updateSchool(id, patch) {
      if (patch.name && me && id === me.school.id) {
        const s = ok(await sb.from('schools').update({ name: patch.name }).eq('id', id).select().single());
        me.school = toSchool(s);
      }
      return me?.school;
    },
    async newJoinCode() { const code = ok(await sb.rpc('regen_join_code')); me.school.code = code; return code; },
    demoSchool: () => null,
    can: (perm, m = me) => Local.can(perm, m),
    roleLabel: (u, school) => Local.roleLabel(u, school),
    pwProblem: pw => Local.pwProblem(pw),
  };

  /* ---------- school data ---------- */
  const COLL = {
    rph: { table: 'rph', row: (r, sid) => ({ id: r.id, school_id: sid, teacher_id: r.teacherId, status: r.status, date: r.date || null, data: r }) },
    rpt: { table: 'rpt', row: (r, sid) => ({ id: r.id, school_id: sid, data: r }) },
    gcs: { table: 'gc_submissions', row: (r, sid) => ({ id: r.id, school_id: sid, teacher_id: r.teacherId || null, data: r }) },
  };
  const Data = (() => {
    let sid = null, snap = null, timer = null, saving = null, again = false;
    const reset = () => { sid = null; snap = null; clearTimeout(timer); timer = null; };
    async function all(q) { // PostgREST returns at most 1000 rows per request
      const out = [];
      for (let from = 0; ; from += 1000) {
        const rows = ok(await q().range(from, from + 999));
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    }
    async function load(schoolId) {
      reset();
      const [core, rph, rpt, gcs] = await Promise.all([
        sb.from('school_data').select('data').eq('school_id', schoolId).maybeSingle().then(ok),
        all(() => sb.from('rph').select('id,data').eq('school_id', schoolId).order('id')),
        all(() => sb.from('rpt').select('id,data').eq('school_id', schoolId).order('id')),
        all(() => sb.from('gc_submissions').select('id,data').eq('school_id', schoolId).order('id')),
      ]);
      sid = schoolId;
      const recs = { rph: rph.map(r => r.data), rpt: rpt.map(r => r.data), gcs: gcs.map(r => r.data) };
      snap = { core: null, rph: new Map(), rpt: new Map(), gcs: new Map() };
      for (const k in recs) recs[k].forEach(r => snap[k].set(r.id, JSON.stringify(r)));
      const hasCore = core?.data && Array.isArray(core.data.teachers);
      if (!hasCore) { Store.s = null; return false; }
      Store.s = migrate({ ...core.data, ...recs });
      snap.core = JSON.stringify(coreOf(Store.s));
      return true;
    }
    const coreOf = s => { const { rph, rpt, gcs, ...core } = s; return core; };
    function queue() { clearTimeout(timer); timer = setTimeout(flush, 700); }
    async function flush() {
      timer = null;
      if (saving) { again = true; return saving; }
      const s = Store.s; if (!s || !sid) return;
      saving = (async () => {
        const errors = [];
        const core = coreOf(s), coreJson = JSON.stringify(core);
        if (coreJson !== snap.core && CloudAuth.can('schedule')) {
          const r = await sb.from('school_data').upsert({ school_id: sid, data: core }, { onConflict: 'school_id' });
          if (r.error) errors.push(r.error); else snap.core = coreJson;
        }
        for (const k in COLL) {
          const arr = s[k] || [], ids = new Set(arr.map(r => r.id));
          const changed = arr.filter(r => snap[k].get(r.id) !== JSON.stringify(r));
          const removed = [...snap[k].keys()].filter(id => !ids.has(id));
          if (changed.length) {
            const r = await sb.from(COLL[k].table).upsert(changed.map(x => COLL[k].row(x, sid)), { onConflict: 'id' });
            if (r.error) errors.push(r.error); else changed.forEach(x => snap[k].set(x.id, JSON.stringify(x)));
          }
          if (removed.length) {
            const r = await sb.from(COLL[k].table).delete().in('id', removed);
            if (r.error) errors.push(r.error); else removed.forEach(id => snap[k].delete(id));
          }
        }
        if (errors.length) toast(`Gagal simpan ke pelayan: ${msgFor(errors[0])}`);
      })();
      try { await saving; } finally { saving = null; }
      if (again) { again = false; return flush(); }
    }
    const pending = () => !!timer || !!saving;
    /** Pick up changes saved by others (e.g. a teacher's leave request) when there are no local edits waiting.
        Returns true when Store.s changed. */
    async function refresh() {
      const s = Store.s;
      if (!s || !sid || pending() || JSON.stringify(coreOf(s)) !== snap.core) return false;
      const core = ok(await sb.from('school_data').select('data').eq('school_id', sid).maybeSingle());
      if (!core?.data || !Array.isArray(core.data.teachers) || pending() || Store.s !== s) return false;
      const next = migrate({ ...core.data, rph: s.rph, rpt: s.rpt, gcs: s.gcs }), json = JSON.stringify(coreOf(next));
      if (json === snap.core) return false;
      Store.s = next; snap.core = json;
      return true;
    }
    return { load, queue, flush, reset, pending, refresh };
  })();

  /** Called once at page load. Returns false when the local demo should run instead. */
  async function boot() {
    if (!on) return false;
    await loadSdk();
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    Auth = CloudAuth;
    Store.save = () => Data.queue();
    Store.saveFor = () => {}; // schools are created on the server
    sb.auth.onAuthStateChange(async event => {
      if (event !== 'PASSWORD_RECOVERY') return;
      const pw = prompt('Masukkan kata laluan baharu (min. 8 aksara):');
      if (!pw) return;
      const p = Local.pwProblem(pw); if (p) return alert(p);
      const { error } = await sb.auth.updateUser({ password: pw });
      alert(error ? msgFor(error) : 'Kata laluan ditukar.');
    });
    window.addEventListener('beforeunload', e => { if (Data.pending()) { Data.flush(); e.preventDefault(); e.returnValue = ''; } });
    // Refresh when the tab comes back and every minute; re-render only when nobody is typing or in a dialog.
    const tick = async () => {
      if (document.visibilityState !== 'visible' || !me) return;
      try {
        if (await Data.refresh() && $('#modal').hidden && !document.activeElement?.matches('input, textarea, select')) render();
      } catch { /* offline: try again later */ }
    };
    document.addEventListener('visibilitychange', tick);
    setInterval(tick, 60000);
    try { await init(); } catch (e) { me = null; UI.authMsg = e.message; }
    return true;
  }

  return { on, boot, loadData: id => Data.load(id), flush: () => Data.flush(), refresh: () => Data.refresh(), get client() { return sb; } };
})();
