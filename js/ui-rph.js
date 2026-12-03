'use strict';
/* ==========================================================
   Teacher-facing pages: dashboard, Jadual saya, Relief saya,
   RPH (daily lesson plan, one per timetable slot), Laporan RPH
   (pentadbir review) and RPT (yearly plan per subject + level).

   rph: { id, teacherId, slotKey: "date|unit", date, week, lessonId, subjectId,
          classIds, periods[], fields{...}, status, ulasan, reviewedBy,
          reviewedAt, submittedAt, updatedAt }
        status: draf -> hantar -> disemak | pembetulan (back to teacher)
   rpt: { id, subjectId, level, items: [{ week, tema, tajuk, sk, sp, catatan }], updatedAt }
   ========================================================== */
const RPH_STATUS = { none: ['Belum ditulis', ''], draf: ['Draf', 'warn'], hantar: ['Dihantar', 'acc'], disemak: ['Disemak', 'ok'], pembetulan: ['Perlu pembetulan', 'bad'] };
const RPH_FIELDS = [
  ['tema', 'Tema / Unit', 'text'], ['tajuk', 'Tajuk', 'text'],
  ['sk', 'Standard Kandungan', 'area'], ['sp', 'Standard Pembelajaran', 'area'],
  ['objektif', 'Objektif pembelajaran', 'area'], ['kriteria', 'Kriteria kejayaan', 'area'],
  ['aktiviti', 'Aktiviti pengajaran & pembelajaran', 'area'], ['bbm', 'Bahan bantu mengajar (BBM)', 'text'],
  ['nilai', 'Nilai / EMK', 'text'], ['refleksi', 'Refleksi (selepas PdP)', 'area'],
];
const RPT_FIELDS = [['tema', 'Tema / Unit'], ['tajuk', 'Tajuk'], ['sk', 'Standard Kandungan'], ['sp', 'Standard Pembelajaran'], ['catatan', 'Catatan']];

function myTeacher() { const id = Auth.me?.user.teacherId; return id ? S().teachers.find(t => t.id === id) || null : null; }
function canTeach() { return !!myTeacher(); }
const statusTag = st => { const [l, c] = RPH_STATUS[st] || RPH_STATUS.none; return `<span class="tag ${c}">${l}</span>`; };
const weekDates = ws => DAYS.map((_, i) => addDays(ws, i));
const weekLabel = ws => { const a = parseISO(ws), b = parseISO(addDays(ws, 4)); return `Minggu ${weekNo(S(), ws)} · ${a.getDate()}/${a.getMonth() + 1} – ${b.getDate()}/${b.getMonth() + 1}/${b.getFullYear()}`; };
const weekNav = () => `<div class="row"><button data-act="weekShift" data-n="-1">‹</button><b style="min-width:210px;text-align:center">${weekLabel(UI.week)}</b><button data-act="weekShift" data-n="1">›</button><button data-act="weekNow">Minggu ini</button></div>`;
const slotPeriods = (sl, s = S()) => s.periods.slice(sl.start, sl.start + sl.len);
const slotTime = sl => { const ps = slotPeriods(sl); return `Waktu ${ps.map(p => p.label).join('–')} · ${ps[0].start}–${ps[ps.length - 1].end}`; };

/** Every timetable slot a teacher teaches in the week starting `ws`. */
function teacherSlots(s, tid, ws) {
  const L = byId(s.lessons), out = [];
  weekDates(ws).forEach((date, d) => {
    s.placements.filter(p => p.day === d && L[p.lessonId]?.teacherIds.includes(tid)).sort((a, b) => a.start - b.start).forEach(p => {
      out.push({ key: `${date}|${p.unit}`, date, day: d, unit: p.unit, lessonId: p.lessonId, start: p.start, len: p.len, absent: !!Relief.absenceAt(s, tid, date, p.start) });
    });
  });
  return out;
}
const rphFor = (s, tid, key) => s.rph.find(r => r.teacherId === tid && r.slotKey === key);
function rphCounts(s, tid, ws) {
  const c = { expected: 0, none: 0, draf: 0, hantar: 0, disemak: 0, pembetulan: 0 };
  for (const sl of teacherSlots(s, tid, ws)) { if (sl.absent) continue; c.expected++; c[rphFor(s, tid, sl.key)?.status || 'none']++; }
  c.done = c.hantar + c.disemak;
  return c;
}
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
function rptFind(s, subjectId, level) { return s.rpt.find(r => r.subjectId === subjectId && r.level === level) || null; }
function rptItemFor(s, lessonId, date) {
  const l = byId(s.lessons)[lessonId], c = byId(s.classes)[l?.classIds[0]];
  const r = l && c ? rptFind(s, l.subjectId, c.level) : null;
  return r?.items.find(i => i.week === weekNo(s, date)) || null;
}

/* ================= Guru dashboard ================= */
function guruDashboard() {
  const s = S(), m = Auth.me, t = myTeacher(), date = UI.date;
  const head = `<div class="head"><div><h1>Selamat datang, ${esc(m.user.name.split(' ')[0])}</h1><div class="mute">${esc(s.school.name)} · ${fmtDate(date)}</div></div></div>`;
  if (!t) return head + `<div class="card notice">Akaun anda belum dipautkan kepada nama dalam jadual. Minta ${ROLE_LABEL[ketuaRole(m.school.type)]} pautkan di halaman Pengguna.</div>`;
  const day = Relief.teacherDay(s, date).find(r => r.teacher.id === t.id);
  const mine = s.reliefs.filter(r => r.reliefTeacherId === t.id && r.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date));
  const c = rphCounts(s, t.id, weekStart(date));
  const Sb = byId(s.subjects);
  const rows = s.periods.map((p, i) => {
    if (p.type !== 'lesson') return '';
    const cell = day?.cells[i] || { type: 'free' };
    const txt = cell.type === 'free' ? '<span class="mute">Tiada kelas</span>' : cell.type === 'relief' ? `<span class="tag acc">RELIEF</span> ${esc(cell.text)}` : cell.type === 'absent' ? `<span class="tag bad">${esc(cell.text)}</span> ${esc(cell.sub || '')}` : esc(cell.text);
    return `<tr><td style="width:120px"><b>${esc(p.label)}</b> <small>${p.start}–${p.end}</small></td><td>${txt}</td></tr>`;
  }).join('');
  return head + `
  <div class="stats">${stat(c.expected, 'RPH minggu ini')}${stat(c.done, 'dihantar')}${stat(c.disemak, 'disemak')}${stat(c.none + c.draf + c.pembetulan, 'belum dihantar')}${stat(mine.length, 'tugas relief akan datang')}</div>
  <div class="grid2">
    <div class="card"><h2>Jadual hari ini</h2>${dayIndex(date) < 0 ? '<div class="empty">Hujung minggu.</div>' : `<table class="t">${rows}</table>`}</div>
    <div class="card"><h2>Tugas relief saya</h2>
      ${mine.length ? `<table class="t">${mine.map(r => `<tr><td><b>${fmtDate(r.date)}</b><br><small>Waktu ${r.periods.map(p => s.periods[p]?.label).join('–')}</small></td><td>${esc(Sb[r.subjectId]?.short || '')} ${esc(classNames(s, r.classIds))}</td></tr>`).join('')}</table>` : '<div class="empty">Tiada tugas relief.</div>'}
      <div class="row" style="margin-top:12px"><button class="pri" data-act="go" data-page="rph">${ic('notebook')} Tulis RPH minggu ini</button></div></div>
  </div>`;
}

function rphSummaryCard() {
  const s = S(), ws = weekStart(UI.date);
  let exp = 0, done = 0, rev = 0;
  for (const t of s.teachers) { const c = rphCounts(s, t.id, ws); exp += c.expected; done += c.done; rev += c.disemak; }
  return `<div class="card"><div class="row"><h2 style="margin:0">RPH ${weekLabel(ws)}</h2><span class="spacer"></span><button data-act="go" data-page="laporan">${ic('chart')} Laporan RPH</button></div>
    <div class="row" style="margin-top:12px;gap:24px"><span><b style="font-size:22px">${pct(done, exp)}%</b> <span class="mute">dihantar (${done}/${exp})</span></span><span><b style="font-size:22px">${rev}</b> <span class="mute">disemak</span></span></div>
    <div class="bar-bg"><div class="bar" style="width:${pct(done, exp)}%"></div></div></div>`;
}

/* ================= Jadual saya / Relief saya ================= */
PAGES.mytt = () => {
  const s = S(), t = myTeacher();
  if (!UI.myttClass) UI.myttClass = s.classes[0]?.id || '';
  const tabs = [['me', 'Jadual saya'], ['class', 'Jadual kelas']];
  const mode = UI.myttMode || 'me';
  return `<div class="head"><div><h1>${mode === 'me' ? 'Jadual saya' : 'Jadual kelas'}</h1><div class="mute">${esc(t.name)} · ${myLoadText(s, t.id)}</div></div><div class="row">${mode === 'me' ? anaToggle() : ''}<button data-act="printMine">${ic('printer')} Cetak</button></div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<a class="${mode === k ? 'on' : ''}" data-act="myttMode" data-mode="${k}">${l}</a>`).join('')}</div>
    <div class="card">${mode === 'class' ? `<select data-chg="myttClass" style="margin-bottom:10px">${s.classes.map(c => opt(c.id, c.name, c.id === UI.myttClass)).join('')}</select>` : ''}
    <div class="tt-wrap">${mode === 'me' ? gridHTML('teacher', t.id, true) : gridHTML('class', UI.myttClass, true)}</div></div>`;
};
function myLoadText(s, tid) {
  const L = byId(s.lessons);
  const n = s.placements.filter(p => L[p.lessonId]?.teacherIds.includes(tid)).reduce((a, p) => a + p.len, 0);
  return `${n} waktu seminggu`;
}

PAGES.myrelief = () => {
  const s = S(), t = myTeacher(), date = UI.date, T = byId(s.teachers), Sb = byId(s.subjects), C = byId(s.classes);
  const mine = s.reliefs.filter(r => r.reliefTeacherId === t.id && r.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date) || a.periods[0] - b.periods[0]);
  const all = Relief.reliefsOn(s, date).sort((a, b) => a.periods[0] - b.periods[0]);
  const pt = r => r.periods.map(p => s.periods[p]?.label).join('–');
  return `<div class="head"><div><h1>Relief saya</h1></div></div>
  <div class="card"><h2>Tugas relief akan datang</h2>
    ${mine.length ? `<table class="t"><tr><th>Tarikh</th><th>Waktu</th><th>Kelas</th><th>Ganti</th></tr>${mine.map(r => `<tr><td>${fmtDate(r.date)}</td><td>${pt(r)}</td><td>${esc(Sb[r.subjectId]?.short || '')} ${esc(classNames(s, r.classIds))}</td><td>${esc(T[r.absentTeacherId]?.name || '')}</td></tr>`).join('')}</table>` : '<div class="empty">Tiada tugas relief.</div>'}</div>
  <div class="card"><div class="row" style="margin-bottom:10px"><h2 style="margin:0">Relief sekolah · ${fmtDate(date)}</h2><span class="spacer"></span>
    <button data-act="shiftDate" data-n="-1">‹</button><input type="date" value="${date}" data-chg="date"><button data-act="shiftDate" data-n="1">›</button></div>
    ${all.length ? `<table class="t">${all.map(r => `<tr><td><b>${pt(r)}</b></td><td>${esc(classNames(s, r.classIds))} <small>${esc(Sb[r.subjectId]?.short || '')}</small></td><td>${r.reliefTeacherId ? esc(T[r.reliefTeacherId]?.name) : 'Gabung dengan ' + esc(C[r.mergeClassId]?.name || '')}${r.reliefTeacherId === t.id ? ' <span class="tag acc">Anda</span>' : ''}</td></tr>`).join('')}</table>` : '<div class="empty">Tiada relief pada tarikh ini.</div>'}</div>`;
};

/* ================= RPH saya ================= */
PAGES.rph = () => {
  const s = S(), t = myTeacher(), ws = UI.week;
  const slots = teacherSlots(s, t.id, ws), c = rphCounts(s, t.id, ws), Sb = byId(s.subjects), L = byId(s.lessons);
  const days = weekDates(ws).map((date, d) => {
    const list = slots.filter(x => x.day === d);
    if (!list.length) return '';
    return `<div class="card rph-day"><h2>${fmtDate(date)}</h2>${list.map(sl => {
      const l = L[sl.lessonId], r = rphFor(s, t.id, sl.key), sb = Sb[l.subjectId];
      return `<div class="rph-row ${sl.absent ? 'off' : ''}" data-act="rphOpen" data-key="${sl.key}" data-tid="${t.id}">
        <div class="tm">${slotTime(sl)}</div>
        <div class="what"><span class="dot" style="background:${sb?.color}"></span><b>${esc(sb?.name)}</b> · ${esc(classNames(s, l.classIds))}${r?.fields?.tajuk ? `<br><small>${esc(r.fields.tajuk)}</small>` : ''}</div>
        <div>${sl.absent ? '<span class="tag">Tidak hadir</span>' : statusTag(r?.status)}</div>
        <button class="sm">${r ? 'Buka' : 'Tulis'}</button></div>`;
    }).join('')}</div>`;
  }).join('');
  return `<div class="head"><div><h1>RPH saya</h1><div class="mute">Rancangan Pengajaran Harian bagi setiap waktu dalam jadual anda.</div></div>${weekNav()}</div>
  <div class="stats">${stat(c.expected, 'perlu ditulis')}${stat(c.draf, 'draf')}${stat(c.hantar, 'dihantar')}${stat(c.disemak, 'disemak')}${c.pembetulan ? stat(c.pembetulan, 'perlu pembetulan') : ''}</div>
  <div class="row" style="margin-bottom:14px"><button data-act="rphSubmitWeek">${ic('send')} Hantar semua draf minggu ini</button><button data-act="rphPrint" data-tid="${t.id}">${ic('printer')} Cetak RPH minggu ini</button>${gcSendButton('rph', ws, t.id)}</div>
  ${days || '<div class="card empty">Tiada kelas dalam jadual anda pada minggu ini.</div>'}`;
};

function rphModal(tid, key, review) {
  const s = S(), [date, unit] = key.split('|');
  const sl = teacherSlots(s, tid, weekStart(date)).find(x => x.key === key);
  if (!sl) return toast('Waktu ini tiada lagi dalam jadual.');
  const l = byId(s.lessons)[sl.lessonId], sb = byId(s.subjects)[l.subjectId], T = byId(s.teachers);
  const r = rphFor(s, tid, key), f = r?.fields || {};
  const own = !review && tid === myTeacher()?.id;
  const ro = !own || r?.status === 'disemak';
  const rpt = own && !ro ? rptItemFor(s, l.id, date) : null;
  const prev = own && !ro ? s.rph.filter(x => x.teacherId === tid && x.lessonId === l.id && x.date < date).sort((a, b) => b.date.localeCompare(a.date))[0] : null;
  const field = ([k, label, type]) => type === 'area'
    ? `<label class="f" style="grid-column:1/-1"><span>${label}</span><textarea name="${k}" rows="${k === 'aktiviti' ? 5 : 2}" ${ro ? 'disabled' : ''}>${esc(f[k] || '')}</textarea></label>`
    : `<label class="f"><span>${label}</span><input name="${k}" value="${esc(f[k] || '')}" ${ro ? 'disabled' : ''}></label>`;
  openModal(`<div class="rph-head"><div><h2 style="margin:0">${esc(sb?.name)} · ${esc(classNames(s, l.classIds))}</h2>
      <div class="mute">${fmtDate(date)} · ${slotTime(sl)} · Minggu ${weekNo(s, date)}${review ? ` · ${esc(T[tid]?.name)}` : ''}</div></div>${statusTag(r?.status)}</div>
    ${r?.ulasan ? `<div class="notice ${r.status === 'disemak' ? 'info' : ''}"><b>Ulasan pentadbir:</b> ${esc(r.ulasan)}<br><small>${esc(r.reviewedBy || '')}${r.reviewedAt ? ' · ' + new Date(r.reviewedAt).toLocaleString('ms-MY') : ''}</small></div>` : ''}
    ${own && !ro && (rpt || prev) ? `<div class="row" style="margin-bottom:10px">${rpt ? '<button type="button" data-act="rphFromRpt">' + ic('book') + ' Isi dari RPT minggu ini</button>' : ''}${prev ? `<button type="button" data-act="rphFromPrev" data-id="${prev.id}">↺ Salin RPH lepas (${fmtDate(prev.date)})</button>` : ''}</div>` : ''}
    ${review && !r ? '<div class="empty">Guru belum menulis RPH untuk waktu ini.</div>' : `
    <form data-form="${own ? 'rph' : 'rphReview'}" data-key="${key}" data-tid="${tid}" id="rphForm">
      <div class="form">${RPH_FIELDS.map(field).join('')}</div>
      ${review && Auth.can('report') ? `<label class="f" style="margin-top:14px"><span>Ulasan pentadbir</span><textarea name="ulasan" rows="2" placeholder="Wajib jika minta pembetulan">${esc(r?.ulasan || '')}</textarea></label>` : ''}
      <div class="row" style="margin-top:16px;justify-content:flex-end">
        <button type="button" data-act="closeModal">Tutup</button>
        ${own && !ro ? '<button type="submit" value="draf">Simpan draf</button><button class="pri" type="submit" value="hantar">Hantar</button>' : ''}
        ${review && Auth.can('report') ? '<button class="danger" type="submit" value="pembetulan">Minta pembetulan</button><button class="pri" type="submit" value="disemak">' + ic('check') + ' Sahkan disemak</button>' : ''}
      </div>
    </form>`}`);
  if (rpt) UI.rphRpt = rpt;
}

function fillRph(values, skip = []) {
  const form = $('#rphForm'); if (!form) return;
  for (const [k] of RPH_FIELDS) if (!skip.includes(k) && values[k] != null && form.elements[k]) form.elements[k].value = values[k];
}

function saveRph(form, submitter) {
  const s = S(), key = form.dataset.key, tid = form.dataset.tid;
  if (tid !== myTeacher()?.id) return toast('Anda hanya boleh mengubah RPH sendiri.');
  const mode = submitter?.value === 'hantar' ? 'hantar' : 'draf';
  const [date, unit] = key.split('|');
  const sl = teacherSlots(s, tid, weekStart(date)).find(x => x.key === key);
  const l = byId(s.lessons)[sl.lessonId];
  const fields = Object.fromEntries(RPH_FIELDS.map(([k]) => [k, form.elements[k].value.trim()]));
  if (mode === 'hantar' && (!fields.tajuk || !fields.objektif || !fields.aktiviti)) return toast('Isi sekurang-kurangnya Tajuk, Objektif dan Aktiviti sebelum menghantar.');
  let r = rphFor(s, tid, key);
  if (r?.status === 'disemak') return toast('RPH ini sudah disemak dan dikunci.');
  if (!r) { r = { id: uid('rph'), teacherId: tid, slotKey: key, createdAt: Date.now() }; s.rph.push(r); }
  Object.assign(r, { date, week: weekNo(s, date), lessonId: l.id, subjectId: l.subjectId, classIds: l.classIds, periods: slotPeriods(sl).map((_, i) => sl.start + i), fields, status: mode, updatedAt: Date.now() });
  if (mode === 'hantar') r.submittedAt = Date.now();
  closeModal();
  commit(mode === 'hantar' ? 'RPH dihantar kepada pentadbir' : 'Draf disimpan');
}

function reviewRph(form, submitter) {
  if (!Auth.can('report')) return toast('Hanya pentadbir boleh menyemak RPH.');
  const s = S(), r = rphFor(s, form.dataset.tid, form.dataset.key);
  if (!r) return;
  const mode = submitter?.value, ulasan = form.elements.ulasan.value.trim();
  if (mode === 'pembetulan' && !ulasan) return toast('Tulis ulasan supaya guru tahu apa yang perlu dibetulkan.');
  Object.assign(r, { status: mode === 'disemak' ? 'disemak' : 'pembetulan', ulasan, reviewedBy: `${Auth.me.user.name} (${Auth.roleLabel(Auth.me.user)})`, reviewedAt: Date.now() });
  closeModal();
  commit(mode === 'disemak' ? 'RPH disahkan' : 'Dihantar semula kepada guru untuk pembetulan');
}

/** One teacher's RPH for a week as a stand-alone HTML document (print, Google Doc, PDF). */
function rphWeekDoc(s, tid, ws, { statuses = null } = {}) {
  const T = byId(s.teachers), Sb = byId(s.subjects), L = byId(s.lessons);
  const slots = teacherSlots(s, tid, ws).filter(sl => { const r = rphFor(s, tid, sl.key); return r && (!statuses || statuses.includes(r.status)); });
  return `<!doctype html><html><head><meta charset="utf-8"><title>RPH ${esc(T[tid]?.name)} ${ws}</title><style>body{font:13px Arial,sans-serif;padding:24px;color:#111}h1{font-size:18px;margin:0}h2{font-size:15px;margin:22px 0 6px;border-top:2px solid #333;padding-top:10px}table{border-collapse:collapse;width:100%}td{border:1px solid #bbb;padding:5px 8px;vertical-align:top}td.k{width:180px;background:#f4f4f4;font-weight:bold}</style></head><body>
    ${schoolLetterhead(s, `Rancangan Pengajaran Harian · <b>${esc(T[tid]?.name)}</b> · ${weekLabel(ws)}`)}
    ${slots.map(sl => { const r = rphFor(s, tid, sl.key), l = L[sl.lessonId]; return `<h2>${fmtDate(sl.date)} · ${esc(Sb[l.subjectId]?.name)} · ${esc(classNames(s, l.classIds))} · ${slotTime(sl)}</h2>
      <table>${RPH_FIELDS.map(([k, label]) => `<tr><td class="k">${label}</td><td>${esc(r.fields[k] || '').replace(/\n/g, '<br>')}</td></tr>`).join('')}<tr><td class="k">Status</td><td>${RPH_STATUS[r.status][0]}${r.reviewedBy && r.status === 'disemak' ? ' oleh ' + esc(r.reviewedBy) : ''}${r.ulasan ? ' · Ulasan: ' + esc(r.ulasan) : ''}</td></tr></table>`; }).join('') || '<p>Tiada RPH untuk minggu ini.</p>'}
    </body></html>`;
}
function printRphWeek(tid) {
  const w = window.open('', '_blank');
  w.document.write(rphWeekDoc(S(), tid, UI.week).replace('</body>', '<script>print()<\/script></body>'));
  w.document.close();
}

/* ================= Laporan RPH (pentadbir) ================= */
PAGES.laporan = () => {
  const s = S(), ws = UI.week;
  if (UI.rphTeacher) return laporanTeacher();
  const rows = sortByName(s.teachers).map(t => ({ t, c: rphCounts(s, t.id, ws) })).filter(x => x.c.expected);
  const tot = rows.reduce((a, { c }) => { for (const k in c) a[k] = (a[k] || 0) + c[k]; return a; }, {});
  const filter = UI.rphFilter || 'all';
  const shown = rows.filter(({ c }) => filter === 'all' || (filter === 'late' && c.none + c.draf + c.pembetulan > 0) || (filter === 'review' && c.hantar > 0));
  return `<div class="head"><div><h1>Laporan RPH</h1><div class="mute">Status RPH semua guru. Klik guru untuk menyemak.</div></div>${weekNav()}</div>
  <div class="stats">${stat(`${pct(tot.done || 0, tot.expected || 0)}%`, 'dihantar')}${stat(tot.expected || 0, 'RPH dijangka')}${stat(tot.hantar || 0, 'menunggu semakan')}${stat(tot.disemak || 0, 'disemak')}${stat((tot.none || 0) + (tot.draf || 0), 'belum dihantar')}</div>
  <div class="card">
    <div class="row" style="margin-bottom:10px"><div class="tabs" style="margin:0;border:0">${[['all', 'Semua guru'], ['review', 'Menunggu semakan'], ['late', 'Belum lengkap']].map(([k, l]) => `<a class="${filter === k ? 'on' : ''}" data-act="rphFilter" data-f="${k}">${l}</a>`).join('')}</div><span class="spacer"></span><button data-act="rphCsv">${ic('download')} CSV</button></div>
    ${shown.length ? `<table class="t"><tr><th>Guru</th><th style="width:30%">Dihantar</th><th>Dijangka</th><th>Belum</th><th>Draf</th><th>Menunggu semakan</th><th>Disemak</th><th>Pembetulan</th>${gcOn() ? '<th>JPN</th>' : ''}<th></th></tr>
    ${shown.map(({ t, c }) => `<tr><td><b>${esc(t.name)}</b><br><small>${esc(t.dept || '')}</small></td>
      <td><div class="row" style="gap:8px;flex-wrap:nowrap"><div class="bar-bg" style="flex:1;margin:0"><div class="bar" style="width:${pct(c.done, c.expected)}%;${pct(c.done, c.expected) < 50 ? 'background:#f59e0b' : ''}"></div></div><small>${pct(c.done, c.expected)}%</small></div></td>
      <td>${c.expected}</td><td>${c.none || ''}</td><td>${c.draf || ''}</td><td>${c.hantar ? `<b>${c.hantar}</b>` : ''}</td><td>${c.disemak || ''}</td><td>${c.pembetulan || ''}</td>${gcOn() ? `<td>${gcTag(gcRec(s, 'rph', ws, t.id), true)}</td>` : ''}
      <td style="text-align:right"><button class="sm" data-act="rphTeacher" data-id="${t.id}">Lihat</button></td></tr>`).join('')}</table>` : '<div class="empty">Tiada guru dalam senarai ini.</div>'}
  </div>`;
};

function laporanTeacher() {
  const s = S(), tid = UI.rphTeacher, t = byId(s.teachers)[tid], ws = UI.week, L = byId(s.lessons), Sb = byId(s.subjects);
  if (!t) { UI.rphTeacher = null; return PAGES.laporan(); }
  const slots = teacherSlots(s, tid, ws), c = rphCounts(s, tid, ws);
  return `<div class="head"><div><button class="sm" data-act="rphTeacher" data-id="">‹ Semua guru</button><h1 style="margin-top:8px">${esc(t.name)}</h1><div class="mute">${esc(t.dept || '')} · ${c.done}/${c.expected} RPH dihantar ${gcOn() ? gcTag(gcRec(s, 'rph', ws, tid)) || '<span class="tag">Belum dihantar ke JPN</span>' : ''}</div></div>${weekNav()}</div>
  <div class="row" style="margin-bottom:14px"><button data-act="rphApproveAll" data-id="${tid}" ${c.hantar ? '' : 'disabled'}>${ic('check')} Sahkan semua yang dihantar (${c.hantar})</button><button data-act="rphPrint" data-tid="${tid}">${ic('printer')} Cetak</button></div>
  <div class="card"><table class="t"><tr><th>Tarikh</th><th>Waktu</th><th>Kelas</th><th>Tajuk</th><th>Status</th><th></th></tr>
  ${slots.map(sl => { const l = L[sl.lessonId], r = rphFor(s, tid, sl.key); return `<tr class="${sl.absent ? 'off' : ''}"><td>${fmtDate(sl.date)}</td><td><small>${slotTime(sl)}</small></td><td>${esc(Sb[l.subjectId]?.short)} ${esc(classNames(s, l.classIds))}</td><td>${esc(r?.fields?.tajuk || '')}</td>
    <td>${sl.absent ? '<span class="tag">Tidak hadir</span>' : statusTag(r?.status)}</td><td style="text-align:right">${r ? `<button class="sm ${r.status === 'hantar' ? 'pri' : ''}" data-act="rphReview" data-key="${sl.key}" data-tid="${tid}">${r.status === 'hantar' ? 'Semak' : 'Lihat'}</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">Tiada kelas minggu ini.</td></tr>'}
  </table></div>`;
}

function rphCsv() {
  const s = S(), ws = UI.week, L = byId(s.lessons), Sb = byId(s.subjects);
  const head = ['Guru', 'Tarikh', 'Waktu', 'Subjek', 'Kelas', 'Tajuk', 'Status', 'Ulasan'];
  const rows = [];
  for (const t of sortByName(s.teachers)) for (const sl of teacherSlots(s, t.id, ws)) {
    if (sl.absent) continue;
    const r = rphFor(s, t.id, sl.key), l = L[sl.lessonId];
    rows.push([t.name, sl.date, slotPeriods(sl).map(p => p.label).join('-'), Sb[l.subjectId]?.short, classNames(s, l.classIds), r?.fields?.tajuk || '', RPH_STATUS[r?.status || 'none'][0], r?.ulasan || '']);
  }
  download(`laporan-rph-minggu-${weekNo(s, ws)}.csv`, '﻿' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
}

/* ================= RPT ================= */
function rptCombos(s) {
  const L = s.lessons, C = byId(s.classes), t = myTeacher(), all = Auth.can('report');
  const map = {};
  for (const l of L) {
    if (!all && !(t && l.teacherIds.includes(t.id))) continue;
    for (const cid of l.classIds) { const lv = C[cid]?.level; if (lv == null) continue; const k = `${l.subjectId}|${lv}`; (map[k] = map[k] || { subjectId: l.subjectId, level: lv, classes: new Set(), teachers: new Set() }); map[k].classes.add(C[cid].name); l.teacherIds.forEach(x => map[k].teachers.add(x)); }
  }
  return Object.entries(map).map(([k, v]) => ({ key: k, ...v })).sort((a, b) => a.level - b.level || (byId(s.subjects)[a.subjectId]?.name || '').localeCompare(byId(s.subjects)[b.subjectId]?.name || ''));
}
function rptCanEdit(s, subjectId, level) {
  if (Auth.can('report')) return true;
  const t = myTeacher(), C = byId(s.classes);
  return !!t && s.lessons.some(l => l.subjectId === subjectId && l.teacherIds.includes(t.id) && l.classIds.some(c => C[c]?.level === level));
}
const weekRange = n => { const st = addDays(weekStart(S().school.yearStart), (n - 1) * 7), a = parseISO(st), b = parseISO(addDays(st, 4)); return `${a.getDate()}/${a.getMonth() + 1} – ${b.getDate()}/${b.getMonth() + 1}`; };

PAGES.rpt = () => {
  const s = S();
  if (UI.rptKey) return rptEditor();
  const Sb = byId(s.subjects), lw = levelWord(Auth.me.school.type), now = weekNo(s, UI.date);
  const combos = rptCombos(s);
  return `<div class="head"><div><h1>RPT</h1><div class="mute">Rancangan Pengajaran Tahunan bagi setiap subjek dan ${lw.toLowerCase()}. Dikongsi oleh semua guru yang mengajar subjek itu. Minggu semasa: ${now}.</div></div></div>
  ${combos.length ? `<div class="rpt-grid">${combos.map(c => {
    const r = rptFind(s, c.subjectId, c.level), sb = Sb[c.subjectId], cur = r?.items.find(i => i.week === now);
    return `<div class="card rpt-card" data-act="rptOpen" data-key="${c.key}"><div class="row"><span class="dot" style="background:${sb?.color}"></span><b>${esc(sb?.name)}</b><span class="spacer"></span><span class="tag">${lw} ${c.level}</span></div>
      <div class="mute" style="font-size:12px;margin-top:6px">${esc([...c.classes].join(', '))}</div>
      <div style="margin-top:10px;font-size:13px">${r?.items.length ? `${r.items.length} minggu dirancang` : '<span class="mute">Belum ada RPT</span>'}</div>
      ${cur ? `<div class="why" style="margin-top:4px">Minggu ini: ${esc(cur.tajuk || cur.tema || '')}</div>` : ''}${gcOn() ? `<div style="margin-top:8px">${gcTag(gcRec(s, 'rpt', c.key))}</div>` : ''}</div>`;
  }).join('')}</div>` : '<div class="card empty">Tiada subjek untuk dipaparkan.</div>'}`;
};

function rptEditor() {
  const s = S(), [subjectId, lvS] = UI.rptKey.split('|'), level = +lvS, sb = byId(s.subjects)[subjectId];
  const r = rptFind(s, subjectId, level), items = r ? [...r.items].sort((a, b) => a.week - b.week) : [];
  const edit = rptCanEdit(s, subjectId, level), now = weekNo(s, UI.date), lw = levelWord(Auth.me.school.type);
  return `<div class="head"><div><button class="sm" data-act="rptOpen" data-key="">‹ Semua RPT</button><h1 style="margin-top:8px">${esc(sb?.name)} · ${lw} ${level}</h1>
    <div class="mute">${edit ? 'Perubahan disimpan automatik.' : 'Paparan sahaja.'}${r?.updatedAt ? ` Dikemas kini ${new Date(r.updatedAt).toLocaleString('ms-MY')}.` : ''}</div></div>
    <div class="row">${edit ? `<button data-act="rptFill">Jana minggu 1–42</button><button data-act="rptAdd">+ Tambah minggu</button>` : ''}<button data-act="rptCsv">${ic('download')} CSV</button>${edit && items.length ? gcSendButton('rpt', UI.rptKey) : ''}</div></div>
  <div class="card tt-wrap">${items.length ? `<table class="t rpt-table"><tr><th style="width:70px">Minggu</th>${RPT_FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}${edit ? '<th></th>' : ''}</tr>
    ${items.map(it => `<tr class="${it.week === now ? 'now' : ''}"><td><b>${it.week}</b><br><small>${weekRange(it.week)}</small></td>
      ${RPT_FIELDS.map(([k]) => `<td>${edit ? `<textarea rows="2" data-chg="rptCell" data-week="${it.week}" data-f="${k}">${esc(it[k] || '')}</textarea>` : esc(it[k] || '')}</td>`).join('')}
      ${edit ? `<td><button class="sm danger" data-act="rptDel" data-week="${it.week}" title="Padam minggu">${ic('x')}</button></td>` : ''}</tr>`).join('')}</table>`
    : `<div class="empty">Belum ada RPT. ${edit ? 'Tekan <b>Jana minggu 1–42</b> untuk mula.' : ''}</div>`}</div>`;
}
function ensureRpt(s, subjectId, level) {
  let r = rptFind(s, subjectId, level);
  if (!r) { r = { id: uid('rpt'), subjectId, level, items: [] }; s.rpt.push(r); }
  return r;
}
const rptCtx = () => { const s = S(), [subjectId, lv] = UI.rptKey.split('|'); return { s, subjectId, level: +lv }; };

/* ================= Demo seed ================= */
function seedDemoRph(s, tid) {
  if (!tid) return;
  const L = byId(s.lessons), C = byId(s.classes);
  const ws = weekStart(nextSchoolDay(todayISO())), now = weekNo(s, ws);
  const first = s.lessons.find(l => l.teacherIds.includes(tid));
  if (first) {
    const lv = C[first.classIds[0]].level, r = ensureRpt(s, first.subjectId, lv);
    const units = ['Unit 1: Asas reka bentuk', 'Unit 2: Warna dan harmoni', 'Unit 3: Corak dan ragam hias', 'Unit 4: Lukisan objek', 'Unit 5: Seni kraf tradisional', 'Unit 6: Projek akhir'];
    for (let w = Math.max(1, now - 2); w <= now + 3; w++) {
      const u = units[(w - 1) % units.length];
      r.items.push({ week: w, tema: u.split(':')[0], tajuk: u.split(': ')[1], sk: `${((w - 1) % 6) + 1}.1 (contoh)`, sp: `${((w - 1) % 6) + 1}.1.1, ${((w - 1) % 6) + 1}.1.2 (contoh)`, catatan: '' });
    }
    r.updatedAt = Date.now();
  }
  const slots = teacherSlots(s, tid, ws).slice(0, 3);
  slots.forEach((sl, i) => {
    const l = L[sl.lessonId], it = rptItemFor(s, l.id, sl.date) || {};
    s.rph.push({
      id: uid('rph'), teacherId: tid, slotKey: sl.key, date: sl.date, week: weekNo(s, sl.date), lessonId: l.id, subjectId: l.subjectId, classIds: l.classIds,
      periods: slotPeriods(sl, s).map((_, j) => sl.start + j), createdAt: Date.now(), updatedAt: Date.now(), submittedAt: i < 2 ? Date.now() : undefined,
      fields: { tema: it.tema || '', tajuk: it.tajuk || 'Pengenalan', sk: it.sk || '', sp: it.sp || '', objektif: 'Pada akhir PdP, murid dapat menyatakan dua ciri utama topik.', kriteria: 'Murid berjaya menyatakan sekurang-kurangnya dua ciri.', aktiviti: '1. Set induksi: tunjuk contoh hasil kerja.\n2. Perbincangan berkumpulan.\n3. Pembentangan dan rumusan.', bbm: 'Slaid, kertas lukisan', nilai: 'Kerjasama', refleksi: i === 0 ? '24/28 murid mencapai objektif.' : '' },
      status: i === 0 ? 'disemak' : i === 1 ? 'hantar' : 'draf', ulasan: i === 0 ? 'Baik. Teruskan.' : '', reviewedBy: i === 0 ? 'Mohd Firdaus Jamil (GPK Pentadbiran)' : undefined, reviewedAt: i === 0 ? Date.now() : undefined,
    });
  });
}

/* ================= Events ================= */
Object.assign(ACT, {
  printMine: () => ((UI.myttMode || 'me') === 'class' ? printClasses([UI.myttClass]) : printTeachers([myTeacher().id])),
  weekShift: el => { UI.week = addDays(UI.week, 7 * +el.dataset.n); render(); },
  weekNow: () => { UI.week = weekStart(nextSchoolDay(todayISO())); render(); },
  myttMode: el => { UI.myttMode = el.dataset.mode; render(); },
  rphOpen: el => rphModal(el.dataset.tid, el.dataset.key, false),
  rphReview: el => rphModal(el.dataset.tid, el.dataset.key, true),
  rphFromRpt: () => { if (UI.rphRpt) fillRph(UI.rphRpt, ['objektif', 'kriteria', 'aktiviti', 'bbm', 'nilai', 'refleksi']); toast('Diisi dari RPT'); },
  rphFromPrev: el => { const r = S().rph.find(x => x.id === el.dataset.id); if (r) fillRph(r.fields, ['refleksi']); toast('Disalin dari RPH lepas'); },
  rphSubmitWeek: () => {
    const s = S(), t = myTeacher(), keys = new Set(teacherSlots(s, t.id, UI.week).map(x => x.key));
    const list = s.rph.filter(r => r.teacherId === t.id && keys.has(r.slotKey) && (r.status === 'draf' || r.status === 'pembetulan'));
    const ok = list.filter(r => r.fields.tajuk && r.fields.objektif && r.fields.aktiviti);
    if (!list.length) return toast('Tiada draf untuk dihantar.');
    ok.forEach(r => Object.assign(r, { status: 'hantar', submittedAt: Date.now() }));
    commit(`${ok.length} RPH dihantar${list.length - ok.length ? `, ${list.length - ok.length} belum lengkap (perlu Tajuk, Objektif, Aktiviti)` : ''}`);
  },
  rphPrint: el => printRphWeek(el.dataset.tid),
  rphFilter: el => { UI.rphFilter = el.dataset.f; render(); },
  rphTeacher: el => { UI.rphTeacher = el.dataset.id || null; render(); },
  rphApproveAll: el => {
    if (!Auth.can('report') || !confirm('Sahkan semua RPH yang dihantar oleh guru ini pada minggu ini?')) return;
    const s = S(), keys = new Set(teacherSlots(s, el.dataset.id, UI.week).map(x => x.key));
    const by = `${Auth.me.user.name} (${Auth.roleLabel(Auth.me.user)})`;
    let n = 0;
    s.rph.forEach(r => { if (r.teacherId === el.dataset.id && keys.has(r.slotKey) && r.status === 'hantar') { Object.assign(r, { status: 'disemak', reviewedBy: by, reviewedAt: Date.now() }); n++; } });
    commit(`${n} RPH disahkan`);
  },
  rphCsv,
  rptOpen: el => { UI.rptKey = el.dataset.key || null; render(); window.scrollTo(0, 0); },
  rptAdd: () => { const { s, subjectId, level } = rptCtx(); const r = ensureRpt(s, subjectId, level); const next = Math.max(0, ...r.items.map(i => i.week)) + 1; r.items.push({ week: next }); r.updatedAt = Date.now(); commit(); },
  rptFill: () => { const { s, subjectId, level } = rptCtx(); const r = ensureRpt(s, subjectId, level); const have = new Set(r.items.map(i => i.week)); for (let w = 1; w <= 42; w++) if (!have.has(w)) r.items.push({ week: w }); r.updatedAt = Date.now(); commit('Minggu 1–42 disediakan'); },
  rptDel: el => { if (!confirm('Padam minggu ini daripada RPT?')) return; const { s, subjectId, level } = rptCtx(); const r = rptFind(s, subjectId, level); r.items = r.items.filter(i => i.week !== +el.dataset.week); r.updatedAt = Date.now(); commit(); },
  rptCsv: () => {
    const { s, subjectId, level } = rptCtx(), r = rptFind(s, subjectId, level), sb = byId(s.subjects)[subjectId];
    const rows = (r?.items || []).sort((a, b) => a.week - b.week).map(i => [i.week, weekRange(i.week), ...RPT_FIELDS.map(([k]) => i[k] || '')]);
    download(`RPT-${sb?.short}-${level}.csv`, '﻿' + [['Minggu', 'Tarikh', ...RPT_FIELDS.map(([, l]) => l)], ...rows].map(x => x.map(csvCell).join(',')).join('\n'), 'text/csv');
  },
});
Object.assign(CHG, {
  myttClass: el => { UI.myttClass = el.value; render(); },
  rptCell: el => {
    const { s, subjectId, level } = rptCtx();
    if (!rptCanEdit(s, subjectId, level)) return toast('Paparan sahaja.');
    const r = ensureRpt(s, subjectId, level), it = r.items.find(i => i.week === +el.dataset.week);
    if (!it) return;
    it[el.dataset.f] = el.value.trim(); r.updatedAt = Date.now();
    Store.save(); // no re-render, so typing focus is kept
  },
});
Object.assign(SUBMIT, { rph: saveRph, rphReview: reviewRph });
