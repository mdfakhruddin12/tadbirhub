'use strict';
/* Start-up: show login when there is no session, else load that school's data. */
function startApp() {
  const m = Auth.current();
  if (!m) {
    document.body.classList.add('auth');
    renderAuth();
    return;
  }
  document.body.classList.remove('auth');
  $('#authView').innerHTML = '';
  if (!Store.load(m.school.id)) { Store.s = schoolStarter('empty', m.school); Store.save(); }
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
startApp();
