'use strict';
/** For same-origin frames (ppki/ppki-sync.js): `let Auth` / `const Cloud` are not window properties. */
window.TadbirHub = {
  get auth() { return Auth; }, get cloud() { return Cloud; },
  /** School details from Tetapan, for the Jadual PPKI printouts. */
  get school() { const s = Store.s; return s ? { name: s.school.name, address: s.school.address || '', logo: schoolLogo(s) } : null; },
};
/* Start-up: show login when there is no session, else load that school's data.
   With js/config.js filled in, accounts and data come from Supabase (js/cloud.js). */
async function startApp() {
  const m = Auth.current();
  if (!m) {
    document.body.classList.add('auth');
    renderAuth();
    if (UI.authMsg) { authErr(UI.authMsg); UI.authMsg = ''; }
    return;
  }
  document.body.classList.remove('auth');
  $('#authView').innerHTML = '';
  let loaded;
  if (Auth.mode === 'cloud') {
    $('#main').innerHTML = '<div class="empty">Memuatkan data sekolah…</div>';
    try { loaded = await Cloud.loadData(m.school.id); }
    catch (e) { $('#main').innerHTML = `<div class="card notice">${esc(e.message)}</div>`; return; }
  } else loaded = Store.load(m.school.id);
  if (!loaded) {
    Store.s = schoolStarter(UI.pendingStart || 'empty', m.school);
    UI.pendingStart = null;
    if (Auth.can('schedule')) Store.save();
  }
  Store.s.school.name = m.school.name;
  Store.s.school.type = m.school.type;
  UI.date = nextSchoolDay(todayISO());
  UI.calMonth = UI.month = UI.date.slice(0, 7);
  UI.week = weekStart(UI.date);
  UI.rphTeacher = null; UI.rptKey = null; UI.myttMode = 'me';
  const p = location.hash.slice(1);
  UI.page = PAGES[p] ? p : 'dashboard';
  render();
}
(async () => {
  try { await Cloud.boot(); }
  catch (e) { // Supabase is configured but unreachable: never fall back to the local demo silently.
    document.body.classList.add('auth');
    $('#authView').innerHTML = `<div class="auth-card notice">${esc(e.message)}</div>`;
    return;
  }
  startApp();
})();
