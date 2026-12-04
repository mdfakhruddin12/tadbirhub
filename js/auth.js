'use strict';
/* ==========================================================
   Accounts, schools and roles (LOCAL DEMO).
   Everything is stored in this browser's localStorage, so it is
   NOT real security: anyone with this computer can read it.
   The async API (register/login/...) is shaped so a server
   backend (e.g. Supabase Auth + a "users" table) can replace it.

   Roles:  gb | pengetua  -> Ketua (Pentadbir): users, roles, everything
           gpk            -> Pentadbir: scheduling, RPH reports, all RPT
           guru           -> own timetable, RPH, RPT for own subjects
           guru + pengurusJadual (appointed) -> scheduling pages too
   ========================================================== */
const ACC_KEY = 'jp-accounts-v1', SES_KEY = 'jp-session-v1';
const ROLE_LABEL = { gb: 'Guru Besar', pengetua: 'Pengetua', gpk: 'GPK', guru: 'Guru' };
const SCHOOL_TYPES = { rendah: 'Sekolah Rendah', menengah: 'Sekolah Menengah' };
const GPK_TITLES = {
  rendah: ['GPK Pentadbiran', 'GPK Hal Ehwal Murid', 'GPK Kokurikulum', 'GPK Pendidikan Khas', 'GPK Petang'],
  menengah: ['GPK Pentadbiran', 'GPK Hal Ehwal Murid', 'GPK Kokurikulum', 'GPK Tingkatan Enam', 'GPK Pendidikan Khas', 'GPK Petang'],
};
const PPKI_GPK = 'GPK Pendidikan Khas';
const ketuaRole = type => (type === 'rendah' ? 'gb' : 'pengetua');
const levelWord = type => (type === 'rendah' ? 'Tahun' : 'Tingkatan');

let Auth = (() => { // `let`: js/cloud.js swaps in the Supabase version
  const blank = () => ({ schools: [], users: [] });
  const db = () => { try { return JSON.parse(localStorage.getItem(ACC_KEY)) || blank(); } catch { return blank(); } };
  const put = d => localStorage.setItem(ACC_KEY, JSON.stringify(d));
  const norm = e => String(e || '').trim().toLowerCase();
  const fail = msg => { throw new Error(msg); };
  let me = null; // { user, school }

  async function hash(pw, salt) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
  const pwProblem = pw => (String(pw || '').length < 8 ? 'Kata laluan mesti sekurang-kurangnya 8 aksara.' : null);

  async function makeUser(d, { schoolId, name, email, password, role, teacherId = null, gpkTitle = '', pengurusJadual = false }) {
    email = norm(email);
    if (!String(name || '').trim()) fail('Nama diperlukan.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('E-mel tidak sah.');
    if (d.users.some(u => u.email === email)) fail('E-mel ini sudah didaftarkan.');
    const p = pwProblem(password); if (p) fail(p);
    const salt = uid('salt');
    const u = { id: uid('u'), schoolId, name: name.trim(), email, salt, passHash: await hash(password, salt), role, gpkTitle, teacherId, pengurusJadual: !!pengurusJadual, active: true, createdAt: Date.now() };
    d.users.push(u);
    return u;
  }
  function startSession(u) { localStorage.setItem(SES_KEY, JSON.stringify({ userId: u.id, until: Date.now() + 30 * 864e5 })); }

  function current() {
    me = null;
    try {
      const ses = JSON.parse(localStorage.getItem(SES_KEY));
      if (!ses || ses.until < Date.now()) return null;
      const d = db(), user = d.users.find(u => u.id === ses.userId && u.active);
      const school = user && d.schools.find(x => x.id === user.schoolId);
      if (school) me = { user, school };
    } catch { /* no session */ }
    return me;
  }

  async function registerSchool({ schoolName, type, name, email, password }) {
    if (!String(schoolName || '').trim()) fail('Nama sekolah diperlukan.');
    if (!SCHOOL_TYPES[type]) fail('Pilih jenis sekolah.');
    const d = db();
    const school = { id: uid('sch'), name: schoolName.trim(), type, code: newCode(), createdAt: Date.now() };
    const user = await makeUser(d, { schoolId: school.id, name, email, password, role: ketuaRole(type) });
    d.schools.push(school); put(d); startSession(user);
    return current();
  }
  function schoolByCode(code) { return db().schools.find(s => s.code === String(code || '').trim().toUpperCase()) || null; }
  async function joinSchool({ code, name, email, password, teacherId }) {
    const d = db(), school = d.schools.find(s => s.code === String(code || '').trim().toUpperCase());
    if (!school) fail('Kod sekolah tidak dijumpai.');
    if (teacherId && d.users.some(u => u.schoolId === school.id && u.teacherId === teacherId)) fail('Nama guru ini sudah ada akaun. Hubungi pentadbir.');
    const user = await makeUser(d, { schoolId: school.id, name, email, password, role: 'guru', teacherId: teacherId || null });
    put(d); startSession(user);
    return current();
  }
  async function login({ email, password }) {
    const d = db(), user = d.users.find(u => u.email === norm(email));
    if (!user || user.passHash !== await hash(password, user.salt)) fail('E-mel atau kata laluan salah.');
    if (!user.active) fail('Akaun ini telah dinyahaktifkan oleh pentadbir.');
    startSession(user);
    return current();
  }
  function logout() { localStorage.removeItem(SES_KEY); me = null; }

  /* ---- management: only a signed-in Guru Besar / Pengetua of that school ---- */
  const users = schoolId => db().users.filter(u => u.schoolId === schoolId);
  function requireKetua(schoolId) {
    current();
    if (!me || !['gb', 'pengetua'].includes(me.user.role) || me.school.id !== schoolId) fail('Hanya Guru Besar / Pengetua sekolah ini boleh membuat perubahan ini.');
  }
  const pjStamp = on => (on ? { pengurusJadual: true, pjBy: me.user.name, pjAt: Date.now() } : { pengurusJadual: false, pjBy: null, pjAt: null });
  async function createUser(fields) {
    requireKetua(fields.schoolId);
    const d = db(); const u = await makeUser(d, { ...fields, pengurusJadual: false }); put(d); return u;
  }
  /** Demo set-up only (runs before anyone is signed in). */
  async function seedUser(fields) {
    const d = db(); const u = await makeUser(d, fields);
    if (u.pengurusJadual) Object.assign(u, { pjBy: 'Data demo', pjAt: Date.now() });
    put(d); return u;
  }
  function updateUser(id, patch) {
    const d = db(), u = d.users.find(x => x.id === id); if (!u) fail('Pengguna tidak dijumpai.');
    requireKetua(u.schoolId);
    if ('pengurusJadual' in patch) fail('Guna butang Lantik / Tukar / Batal dalam kad Pengurus Jadual.');
    if ('ppki' in patch || 'ppkiIncharge' in patch) fail('Guna kad Pasukan PPKI untuk menukar ahli atau penyelaras PPKI.');
    const after = { ...u, ...patch };
    if (after.role !== 'guru' && u.pengurusJadual) Object.assign(patch, pjStamp(false)); // only a Guru holds the post
    if (u.ppkiIncharge && (after.role !== 'guru' || !after.active)) Object.assign(patch, ppkiStamp(false));
    const ketuaLeft = d.users.filter(x => x.schoolId === u.schoolId && x.active && ['gb', 'pengetua'].includes(x.id === id ? after.role : x.role) && (x.id === id ? after.active : true));
    if (!ketuaLeft.length) fail('Sekolah mesti ada sekurang-kurangnya seorang Guru Besar / Pengetua yang aktif.');
    if (patch.teacherId && d.users.some(x => x.id !== id && x.schoolId === u.schoolId && x.teacherId === patch.teacherId)) fail('Guru ini sudah dipautkan kepada akaun lain.');
    Object.assign(u, patch); put(d); current();
    return u;
  }
  /* Pengurus Jadual: appointed, changed or cancelled by Guru Besar / Pengetua only. */
  function pjTarget(d, id) {
    const u = d.users.find(x => x.id === id); if (!u) fail('Pengguna tidak dijumpai.');
    requireKetua(u.schoolId);
    return u;
  }
  function appointPJ(id) {
    const d = db(), u = pjTarget(d, id);
    if (u.role !== 'guru') fail('Hanya guru boleh dilantik sebagai Pengurus Jadual. GPK dan pentadbir sudah ada akses jadual.');
    if (!u.active) fail('Akaun ini tidak aktif.');
    if (u.pengurusJadual) fail(`${u.name} sudah menjadi Pengurus Jadual.`);
    Object.assign(u, pjStamp(true)); put(d); current(); return u;
  }
  function revokePJ(id) {
    const d = db(), u = pjTarget(d, id);
    Object.assign(u, pjStamp(false)); put(d); current(); return u;
  }
  /** Hand the post from one teacher to another in a single step. */
  function changePJ(fromId, toId) {
    const d = db(), from = pjTarget(d, fromId), to = pjTarget(d, toId);
    if (!from.pengurusJadual) fail(`${from.name} bukan Pengurus Jadual.`);
    if (to.role !== 'guru' || !to.active) fail('Pengganti mesti guru yang aktif.');
    if (to.pengurusJadual) fail(`${to.name} sudah menjadi Pengurus Jadual.`);
    Object.assign(from, pjStamp(false)); Object.assign(to, pjStamp(true)); put(d); current(); return to;
  }
  /* PPKI team: managed by GPK Pendidikan Khas only. One Penyelaras edits Jadual PPKI. */
  const ppkiStamp = on => (on ? { ppkiIncharge: true, ppkiBy: me.user.name, ppkiAt: Date.now() } : { ppkiIncharge: false, ppkiBy: null, ppkiAt: null });
  function ppkiTarget(d, id) {
    current();
    if (!can('ppkiManage')) fail('Hanya GPK Pendidikan Khas boleh mengurus pasukan PPKI.');
    const u = d.users.find(x => x.id === id && x.schoolId === me.school.id); if (!u) fail('Pengguna tidak dijumpai.');
    return u;
  }
  function setPpkiMember(id, on) {
    const d = db(), u = ppkiTarget(d, id);
    if (on && u.role !== 'guru') fail('Hanya guru ditanda sebagai ahli PPKI.');
    Object.assign(u, on ? { ppki: true } : { ppki: false, ...ppkiStamp(false) }); put(d); current(); return u;
  }
  function setPpkiIncharge(id) {
    const d = db(), u = ppkiTarget(d, id);
    if (u.role !== 'guru' || !u.ppki) fail('Penyelaras mesti guru dalam pasukan PPKI.');
    if (!u.active) fail('Akaun ini tidak aktif.');
    d.users.filter(x => x.schoolId === u.schoolId && x.ppkiIncharge && x.id !== id).forEach(x => Object.assign(x, ppkiStamp(false)));
    Object.assign(u, ppkiStamp(true)); put(d); current(); return u;
  }
  function clearPpkiIncharge() {
    current(); if (!can('ppkiManage')) fail('Hanya GPK Pendidikan Khas boleh mengurus pasukan PPKI.');
    const d = db(); d.users.filter(x => x.schoolId === me.school.id && x.ppkiIncharge).forEach(x => Object.assign(x, ppkiStamp(false))); put(d); current();
  }
  async function setPassword(id, password) {
    const p = pwProblem(password); if (p) fail(p);
    const d = db(), u = d.users.find(x => x.id === id); if (!u) fail('Pengguna tidak dijumpai.');
    requireKetua(u.schoolId);
    u.salt = uid('salt'); u.passHash = await hash(password, u.salt); put(d);
  }
  /* Teacher leave requests (local demo: same browser storage). Cloud mode uses the submit_leave / cancel_leave RPCs. */
  function submitLeave(a) {
    current(); const tid = me.user.teacherId; if (!tid) fail('Akaun anda belum dipautkan kepada nama guru.');
    const rec = { id: uid('a'), teacherId: tid, date: a.date, dateTo: a.dateTo || null, from: a.from, to: a.to, reason: a.reason, note: a.note || '',
      approval: 'pending', requestedBy: me.user.id, requestedAt: new Date().toISOString() };
    Store.s.absences.push(rec); Store.save(); return rec;
  }
  function cancelLeave(id) {
    current();
    const i = Store.s.absences.findIndex(a => a.id === id && a.requestedBy === me.user.id && a.approval === 'pending');
    if (i < 0) fail('Permohonan tidak dijumpai atau sudah diproses.');
    Store.s.absences.splice(i, 1); Store.save();
  }
  function updateSchool(id, patch) { const d = db(), s = d.schools.find(x => x.id === id); if (s) { Object.assign(s, patch); put(d); current(); } return s; }
  function newJoinCode(id) { requireKetua(id); return updateSchool(id, { code: newCode() }).code; }
  function demoSchool() { return db().schools.find(s => s.demo) || null; }
  /** Join form: the school for a code and its teachers (taken = already has an account). */
  async function lookupCode(code) {
    const school = schoolByCode(code); if (!school) return null;
    const taken = new Set(users(school.id).map(u => u.teacherId).filter(Boolean));
    const data = JSON.parse(localStorage.getItem(Store.keyFor(school.id)) || 'null');
    return { school, teachers: (data?.teachers || []).map(t => ({ id: t.id, name: t.name, taken: taken.has(t.id) })).sort((a, b) => a.name.localeCompare(b.name)) };
  }

  /* ---- permissions ---- */
  function can(perm, m = me) {
    if (!m) return false;
    const r = m.user.role, ketua = r === 'gb' || r === 'pengetua', pentadbir = ketua || r === 'gpk';
    const gpkPpki = r === 'gpk' && m.user.gpkTitle === PPKI_GPK;
    switch (perm) {
      case 'users': return ketua;                                   // manage accounts & roles, appoint Pengurus Jadual
      case 'school': return ketua;                                  // rename school, session start
      case 'schedule': return pentadbir || !!m.user.pengurusJadual; // data, timetable, attendance, relief, settings
      case 'report': return pentadbir;                              // RPH reports, review RPH
      case 'approveLeave': return pentadbir;                        // approve teachers' leave before relief is assigned
      case 'teach': return !!m.user.teacherId;                      // own timetable, RPH
      case 'ppkiManage': return gpkPpki;                             // PPKI matters: GPK Pendidikan Khas only
      case 'ppkiEdit': return gpkPpki || (!!m.user.ppki && !!m.user.ppkiIncharge); // Jadual PPKI
      case 'ppki': return ketua || gpkPpki || !!m.user.ppki;         // open Jadual PPKI (GB / Pengetua: read-only)
      default: return false;
    }
  }
  function roleLabel(u, school) {
    let l = u.role === 'gpk' && u.gpkTitle ? u.gpkTitle : ROLE_LABEL[u.role] || u.role;
    if (u.pengurusJadual) l += ' · Pengurus Jadual';
    if (u.ppki) l += u.ppkiIncharge ? ' · Penyelaras Jadual PPKI' : ' · PPKI';
    return l;
  }

  return {
    mode: 'local', get me() { return me; }, current, lookupCode, registerSchool, schoolByCode, joinSchool, login, logout,
    users, createUser, seedUser, updateUser, appointPJ, revokePJ, changePJ, setPpkiMember, setPpkiIncharge, clearPpkiIncharge, submitLeave, cancelLeave, setPassword, updateSchool, newJoinCode, demoSchool, can, roleLabel, pwProblem,
    _db: db, _put: put,
  };
})();
