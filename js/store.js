'use strict';
/* ---------- Constants & helpers ---------- */
const DAYS = ['Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat'];
const REASONS = ['MC', 'Cuti Rehat', 'Cuti Kecemasan', 'Kursus / Bengkel', 'Urusan Rasmi', 'Cuti Bersalin', 'Lain-lain'];
const STORE_KEY = 'jadual-pintar-v1';

const uid = (p = 'x') => p + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byId = arr => Object.fromEntries((arr || []).map(x => [x.id, x]));
const inc = (map, key, n) => map.set(key, (map.get(key) || 0) + n);

/* ---------- Dates ---------- */
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => iso(new Date());
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
/** 0 = Isnin ... 4 = Jumaat, -1 = hujung minggu */
const dayIndex = s => { const g = parseISO(s).getDay(); return g >= 1 && g <= 5 ? g - 1 : -1; };
const nextSchoolDay = (s, step = 1) => { let d = s; while (dayIndex(d) < 0) d = addDays(d, step); return d; };
const weekStart = s => { const d = parseISO(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const WEEKDAY_NAMES = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];
const MONTH_NAMES = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
const fmtDate = s => { const d = parseISO(s); return `${WEEKDAY_NAMES[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`; };
const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return `${MONTH_NAMES[m - 1]} ${y}`; };

/* ---------- State ---------- */
function defaultRelief() {
  return {
    maxPerDay: 3, maxPerWeek: 0, excludeRoles: 'GPK, Pengetua',
    wSubject: 30, wCont: 20, wKnows: 15, wToday: 12, wDept: 10, wHome: 10, wFair: 8, wLoad: 0.5,
  };
}
function defaultPeriods() {
  return [
    ['1', '07:30', '08:10'], ['2', '08:10', '08:50'], ['3', '08:50', '09:30'], ['4', '09:30', '10:10'],
    ['Rehat', '10:10', '10:40', 'break'],
    ['5', '10:40', '11:20'], ['6', '11:20', '12:00'], ['7', '12:00', '12:40'], ['8', '12:40', '13:20'],
  ].map(([label, start, end, type]) => ({ label, start, end, type: type || 'lesson' }));
}
function emptyState() {
  return {
    version: 1, school: { name: 'Sekolah Saya', type: 'menengah', yearStart: defaultYearStart() }, periods: defaultPeriods(),
    teachers: [], classes: [], subjects: [], rooms: [], lessons: [], placements: [],
    absences: [], reliefs: [], rph: [], rpt: [], gcs: [], settings: { relief: defaultRelief(), gc: defaultGc() },
  };
}
/** Google Classroom link (see js/gclass.js). mode: off | sim | google. Empty rphWorkId = pick each week. */
function defaultGc() { return { mode: 'off', clientId: '', courseId: '', courseName: '', rphWorkId: '', rphWorkTitle: '', rptWorkId: '', rptWorkTitle: '', format: 'pdf', needReview: true }; }
/** First Monday of the current year: default start of the school session (week 1). */
function defaultYearStart() {
  let d = `${new Date().getFullYear()}-01-01`;
  while (parseISO(d).getDay() !== 1) d = addDays(d, 1);
  return d;
}
/** School week number (1 = week of yearStart). */
function weekNo(s, date) {
  const start = weekStart(s.school.yearStart || defaultYearStart());
  return Math.floor((parseISO(weekStart(date)) - parseISO(start)) / (7 * 864e5)) + 1;
}
function migrate(s) {
  const e = emptyState();
  for (const k in e) if (s[k] === undefined) s[k] = e[k];
  s.school = { ...e.school, ...s.school };
  s.settings = s.settings || {};
  s.settings.relief = { ...defaultRelief(), ...(s.settings.relief || {}) };
  s.settings.gc = { ...defaultGc(), ...(s.settings.gc || {}) };
  return s;
}

/* ---------- Sample school (fictional) ---------- */
function sampleState() {
  const s = emptyState();
  s.school.name = 'SMK Contoh Harmoni';
  // name, short, colour, heavy, perWeek, doubles
  const SUBJ = [
    ['Bahasa Melayu', 'BM', '#e11d48', 1, 5, 1], ['Bahasa Inggeris', 'BI', '#2563eb', 1, 5, 1],
    ['Matematik', 'MT', '#7c3aed', 1, 5, 1], ['Sains', 'SN', '#059669', 1, 4, 1],
    ['Sejarah', 'SEJ', '#b45309', 0, 3, 0], ['Geografi', 'GEO', '#0891b2', 0, 2, 0],
    ['Pendidikan Islam', 'PI', '#16a34a', 0, 3, 0], ['Pendidikan Jasmani', 'PJK', '#ea580c', 0, 2, 1],
    ['Reka Bentuk Teknologi', 'RBT', '#475569', 0, 2, 1], ['Pendidikan Seni Visual', 'PSV', '#db2777', 0, 2, 1],
  ];
  s.subjects = SUBJ.map(([name, short, color, heavy]) => ({ id: uid('s'), name, short, color, heavy: !!heavy }));
  const sub = i => s.subjects[i].id;

  s.rooms = [['Makmal Sains 1', 'Makmal'], ['Makmal Sains 2', 'Makmal'], ['Bengkel RBT', 'Bengkel'], ['Bilik Seni', 'Bilik khas']]
    .map(([name, type]) => ({ id: uid('r'), name, type }));

  for (const lv of [1, 2, 3]) for (const st of ['Amanah', 'Bestari', 'Cemerlang'])
    s.classes.push({ id: uid('c'), name: `${lv} ${st}`, level: lv, homeroomId: null });

  // name, short, dept, subject indexes, role
  const T = [
    ['Aminah Yusof', 'AMY', 'Bahasa', [0]], ['Rosli Hamid', 'RSH', 'Bahasa', [0]],
    ['Siti Hajar Omar', 'SHO', 'Bahasa', [1]], ['Daniel Wong', 'DWG', 'Bahasa', [1]],
    ['Kavitha Rajan', 'KVR', 'Sains & Matematik', [2]], ['Hafiz Ismail', 'HFI', 'Sains & Matematik', [2]],
    ['Lim Mei Ling', 'LML', 'Sains & Matematik', [3]], ['Faridah Ahmad', 'FRA', 'Sains & Matematik', [3]],
    ['Tan Wei Jie', 'TWJ', 'Sains & Matematik', [2, 3]], ['Zulkifli Nordin', 'ZKN', 'Kemanusiaan', [4]],
    ['Noraini Salleh', 'NRS', 'Kemanusiaan', [5, 4]], ['Kamal Ariffin', 'KMA', 'Kemanusiaan', [6]],
    ['Azman Rahim', 'AZR', 'Teknik & Vokasional', [7]], ['Suresh Pillai', 'SRP', 'Teknik & Vokasional', [8]],
    ['Nur Izzati Hassan', 'NIH', 'Teknik & Vokasional', [9]], ['Mohd Firdaus Jamil', 'MFJ', 'Pentadbiran', [5], 'GPK'],
  ];
  s.teachers = T.map(([name, short, dept, subs, role]) => ({
    id: uid('t'), name, short, dept, role: role || '', subjectIds: subs.map(sub),
    maxPerDay: role ? 3 : 7, maxPerWeek: role ? 8 : 30, noRelief: false, unavailable: {},
  }));
  s.classes.forEach((c, i) => { c.homeroomId = s.teachers[i].id; });

  const load = Object.fromEntries(s.teachers.map(t => [t.id, 0]));
  let lab = 0;
  SUBJ.forEach(([, short, , , perWeek, doubles], si) => {
    for (const c of s.classes) {
      const elig = s.teachers.filter(t => t.subjectIds.includes(sub(si)) && load[t.id] + perWeek <= t.maxPerWeek);
      elig.sort((a, b) => load[a.id] - load[b.id]);
      const t = elig[0];
      if (!t) continue;
      load[t.id] += perWeek;
      let roomId = null;
      if (short === 'SN') roomId = s.rooms[lab++ % 2].id;
      if (short === 'RBT') roomId = s.rooms[2].id;
      if (short === 'PSV') roomId = s.rooms[3].id;
      s.lessons.push({ id: uid('l'), subjectId: sub(si), classIds: [c.id], teacherIds: [t.id], perWeek, doubles, roomId });
    }
  });

  // Two sample absences on the next school day
  const d = nextSchoolDay(todayISO());
  s.absences.push({ id: uid('a'), teacherId: s.teachers[1].id, date: d, dateTo: null, from: null, to: null, reason: 'MC', note: '' });
  s.absences.push({ id: uid('a'), teacherId: s.teachers[6].id, date: d, dateTo: null, from: 5, to: 8, reason: 'Kursus / Bengkel', note: 'Kursus PdP digital' });
  return s;
}

/* ---------- Persistence ---------- */
/* Each school's data has its own key. A future server backend replaces load/save. */
const Store = {
  s: null, key: null,
  keyFor: schoolId => `${STORE_KEY}:${schoolId}`,
  load(schoolId) {
    this.key = this.keyFor(schoolId);
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) { this.s = migrate(JSON.parse(raw)); return true; }
    } catch (e) { console.warn('Gagal baca data', e); }
    this.s = null;
    return false;
  },
  save() { if (this.key) localStorage.setItem(this.key, JSON.stringify(this.s)); },
  saveFor(schoolId, s) { localStorage.setItem(this.keyFor(schoolId), JSON.stringify(s)); },
  /** Data saved by the version before accounts existed (one school per browser). */
  legacy() { try { const raw = localStorage.getItem(STORE_KEY); return raw ? migrate(JSON.parse(raw)) : null; } catch { return null; } },
};

/* ---------- Label helpers ---------- */
function classNames(s, ids) { const C = byId(s.classes); return (ids || []).map(id => C[id]?.name || '?').join(' + '); }
function teacherNames(s, ids, short) { const T = byId(s.teachers); return (ids || []).map(id => (short ? T[id]?.short : T[id]?.name) || '?').join(', '); }
function lessonLabel(s, l) { const S = byId(s.subjects); return `${S[l.subjectId]?.short || '?'} ${classNames(s, l.classIds)}`; }
function periodText(s, idx) { const p = s.periods[idx]; return p ? `Waktu ${p.label} (${p.start}–${p.end})` : '?'; }
