'use strict';
/* ==========================================================
   UI: plain JS, re-renders the current page from Store.s.
   Clicks use data-act, selects use data-chg, forms use data-form.
   ========================================================== */
const UI = { page: 'dashboard', dataTab: 'teachers', mode: 'class', viewId: null, date: null, calMonth: null, month: null, reliefTab: 'list', lessonClass: '' };
const S = () => Store.s;
const $ = (q, el = document) => el.querySelector(q);
const $$ = (q, el = document) => [...el.querySelectorAll(q)];

function commit(msg) { Store.save(); render(); if (msg) toast(msg); }

/* ---------- school details (Tetapan → Maklumat sekolah) ---------- */
/** Only a PNG/JPEG/WebP data URL made by our own canvas is shown; anything else (e.g. edited via the API) is ignored. */
const schoolLogo = s => (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.school.logo || '') ? s.school.logo : '');
/** Letterhead for printed / exported documents: logo, name, address, phone, fax. */
function schoolLetterhead(s, title = '') {
  const sc = s.school, logo = schoolLogo(s);
  const contact = [sc.phone && `Tel: ${esc(sc.phone)}`, sc.fax && `Faks: ${esc(sc.fax)}`, sc.email && `E-mel: ${esc(sc.email)}`].filter(Boolean).join(' &nbsp;·&nbsp; ');
  return `<table style="border-collapse:collapse;width:100%;margin:0 0 14px;border-bottom:2px solid #333"><tr>
    ${logo ? `<td style="width:76px;border:0;padding:0 12px 10px 0;vertical-align:middle"><img src="${logo}" alt="" style="max-width:72px;max-height:72px;display:block"></td>` : ''}
    <td style="border:0;padding:0 0 10px;vertical-align:middle"><div style="font-size:18px;font-weight:bold">${esc(sc.name)}</div>
      ${sc.address ? `<div style="font-size:12px;color:#333">${esc(sc.address).replace(/\n/g, ', ')}</div>` : ''}
      ${contact ? `<div style="font-size:12px;color:#333">${contact}</div>` : ''}
      ${title ? `<div style="font-size:13px;margin-top:4px">${title}</div>` : ''}</td></tr></table>`;
}
/** Shrinks an uploaded image to at most 256 px and re-encodes it as PNG (keeps transparency, drops any SVG script). */
function readLogo(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) return reject(new Error('Pilih fail imej PNG, JPG, WebP, GIF atau SVG.'));
    if (file.size > 5 * 1024 * 1024) return reject(new Error('Fail logo terlalu besar (maksimum 5 MB).'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 256 / Math.max(img.naturalWidth || 256, img.naturalHeight || 256));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.naturalWidth || 256) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 256) * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Imej tidak dapat dibaca.')); };
    img.src = url;
  });
}
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2800); }
function openModal(html) { $('#modalBox').innerHTML = html; $('#modal').hidden = false; $('#modalBox input:not([type=checkbox]), #modalBox textarea')?.focus(); }
function closeModal() { $('#modal').hidden = true; }
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); }
  toast('Disalin. Tampal dalam kumpulan WhatsApp.');
}
function download(name, text, type = 'text/plain') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const csvCell = v => /[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
const stat = (v, l) => `<div class="stat"><b>${v}</b><span class="mute">${l}</span></div>`;
const opt = (v, label, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(label)}</option>`;
const sortByName = arr => [...arr].sort((a, b) => a.name.localeCompare(b.name));
const lessonPeriodIdx = () => S().periods.map((p, i) => i).filter(i => S().periods[i].type === 'lesson');

/* ---------------- Router ---------------- */
const PAGES = {};
const AFTER = {};
/* Menu: [page, icon, label, who can see it] */
const NAV = [
  ['dashboard', 'home', 'Papan utama', () => true],
  ['mytt', 'calendar', 'Jadual saya', () => canTeach()],
  ['myrelief', 'swap', 'Relief saya', () => canTeach() && !Auth.can('schedule')],
  ['rph', 'notebook', 'RPH saya', () => canTeach()],
  ['rpt', 'book', 'RPT', () => canTeach() || Auth.can('report')],
  ['laporan', 'chart', 'Laporan RPH', () => Auth.can('report')],
  ['data', 'database', 'Data sekolah', () => Auth.can('schedule')],
  ['timetable', 'grid', 'Penjadualan', () => Auth.can('schedule')],
  ['attendance', 'clipboard', 'Kehadiran', () => Auth.can('schedule')],
  ['relief', 'swap', 'Relief guru', () => Auth.can('schedule')],
  ['users', 'users', 'Pengguna', () => Auth.can('users')],
  ['settings', 'sliders', 'Tetapan', () => Auth.can('schedule')],
];
function render() {
  const s = S(), m = Auth.me;
  if (!m) return startApp();
  const allowed = NAV.filter(n => n[3]());
  if (!allowed.some(n => n[0] === UI.page)) UI.page = 'dashboard';
  $('#schoolName').textContent = s.school.name;
  const logo = schoolLogo(s), brandLogo = $('.side .brand .logo');
  brandLogo.innerHTML = logo ? `<img src="${logo}" alt="">` : '<img src="assets/logo-96.png" alt="TadbirHub">';
  brandLogo.classList.toggle('img', !!logo); brandLogo.classList.toggle('app', !logo);
  $('#nav').innerHTML = allowed.map(([k, icon, l]) => `<a data-act="go" data-page="${k}" class="${k === UI.page ? 'on' : ''}">${ic(icon)}<span>${l}</span></a>`).join('');
  $('#sideUser').innerHTML = `<div class="who"><b>${esc(m.user.name)}</b><small>${esc(Auth.roleLabel(m.user, m.school))}</small></div><button class="sm" data-act="logout">Log keluar</button>`;
  $('#main').innerHTML = PAGES[UI.page]();
  AFTER[UI.page]?.();
}

/* ================= Dashboard ================= */
PAGES.dashboard = () => {
  if (!Auth.can('schedule')) return guruDashboard();
  const s = S(), date = UI.date;
  const units = Engine.buildUnits(s);
  const needs = Relief.needs(s, date), rel = Relief.reliefsOn(s, date), abs = Relief.absencesOn(s, date);
  const done = needs.filter(n => rel.some(r => r.key === n.key)).length;
  const T = byId(s.teachers);
  return `
  <div class="head"><div><h1>${esc(s.school.name)}</h1><div class="mute">${fmtDate(date)}</div></div></div>
  <div class="stats">
    ${stat(s.teachers.length, 'guru')}${stat(s.classes.length, 'kelas')}
    ${stat(`${s.placements.length}/${units.length}`, 'unit jadual diletak')}
    ${stat(abs.length, 'guru tidak hadir')}${stat(`${done}/${needs.length}`, 'waktu relief diagih')}
  </div>
  <div class="grid2">
    <div class="card"><h2>Tidak hadir</h2>
      ${abs.length ? `<table class="t">${abs.map(a => `<tr><td><b>${esc(T[a.teacherId]?.name)}</b></td><td><span class="tag warn">${esc(a.reason)}</span></td><td class="mute">${absWhen(a)}</td></tr>`).join('')}</table>` : '<div class="empty">Semua guru hadir.</div>'}
      <div class="row" style="margin-top:10px"><button data-act="go" data-page="attendance">${ic('clipboard')} Rekod ketidakhadiran</button></div>
    </div>
    <div class="card"><h2>Relief</h2>
      ${pendingLeaveNote()}
      ${needs.length ? `<p>${needs.length} waktu perlu guru ganti. <b>${done}</b> sudah diagih, <b>${needs.length - done}</b> belum.</p>` : '<div class="empty">Tiada relief diperlukan.</div>'}
      <div class="row"><button class="pri" data-act="go" data-page="relief">${ic('swap')} Urus relief</button></div>
    </div>
  </div>
  ${Auth.can('report') ? rphSummaryCard() : ''}
  <div class="card"><h2>Cara guna</h2>
    <ol style="margin:0;padding-left:18px;line-height:1.8">
      <li><b>Data sekolah</b>: masukkan guru, kelas, subjek, bilik, waktu dan beban mengajar (tab Pelajaran).</li>
      <li><b>Penjadualan</b>: tekan <i>Jana jadual</i>. Laras dengan seret dan lepas; kunci waktu yang tetap.</li>
      <li><b>Kehadiran</b>: rekod guru MC, kursus atau cuti, sepanjang hari atau waktu tertentu.</li>
      <li><b>Relief guru</b>: tekan <i>Agih automatik</i>, semak, kemudian salin mesej ke WhatsApp.</li>
    </ol>
  </div>`;
};
function absWhen(a) {
  const s = S();
  const days = a.dateTo && a.dateTo !== a.date ? `${fmtDate(a.date)} – ${fmtDate(a.dateTo)}` : '';
  const per = a.from == null && a.to == null ? 'Sepanjang hari'
    : `Waktu ${s.periods[a.from ?? lessonPeriodIdx()[0]]?.label ?? '?'}–${s.periods[a.to ?? lessonPeriodIdx().at(-1)]?.label ?? '?'}`;
  return [days, per].filter(Boolean).join(' · ');
}

/* ================= Data sekolah ================= */
const teacherOpts = () => sortByName(S().teachers).map(t => [t.id, t.name]);
const DEFS = {
  teachers: {
    label: 'Guru', fields: [
      { k: 'name', l: 'Nama', t: 'text', req: 1 }, { k: 'short', l: 'Singkatan', t: 'text' },
      { k: 'dept', l: 'Panitia / Jabatan', t: 'text' }, { k: 'role', l: 'Jawatan (cth. GPK)', t: 'text' },
      { k: 'maxPerDay', l: 'Had waktu sehari', t: 'number' }, { k: 'maxPerWeek', l: 'Had waktu seminggu', t: 'number' },
      { k: 'subjectIds', l: 'Subjek yang boleh diajar', t: 'multi', opts: () => S().subjects.map(x => [x.id, x.name]) },
      { k: 'noRelief', l: 'Kecualikan daripada relief', t: 'check' },
      { k: 'ppki', l: 'Guru PPKI (relief PPKI sahaja)', t: 'check' },
    ],
    defaults: { maxPerDay: 7, maxPerWeek: 30, subjectIds: [], unavailable: {} },
  },
  classes: {
    label: 'Kelas', fields: [
      { k: 'name', l: 'Nama kelas', t: 'text', req: 1 }, { k: 'level', l: 'Tingkatan / Tahun', t: 'number' },
      { k: 'homeroomId', l: 'Guru kelas', t: 'select', optional: 1, opts: teacherOpts },
      { k: 'ppki', l: 'Kelas PPKI (relief oleh guru PPKI sahaja)', t: 'check' },
    ], defaults: { level: 1 },
  },
  subjects: {
    label: 'Subjek', fields: [
      { k: 'name', l: 'Nama subjek', t: 'text', req: 1 }, { k: 'short', l: 'Singkatan', t: 'text', req: 1 },
      { k: 'color', l: 'Warna', t: 'color' }, { k: 'heavy', l: 'Subjek berat (elak waktu akhir)', t: 'check' },
    ], defaults: { color: '#0f766e' },
  },
  rooms: {
    label: 'Bilik', fields: [{ k: 'name', l: 'Nama bilik', t: 'text', req: 1 }, { k: 'type', l: 'Jenis', t: 'text' }],
  },
  lessons: {
    label: 'Pelajaran', fields: [
      { k: 'subjectId', l: 'Subjek', t: 'select', req: 1, opts: () => S().subjects.map(x => [x.id, `${x.short} · ${x.name}`]) },
      { k: 'perWeek', l: 'Waktu seminggu', t: 'number', req: 1 }, { k: 'doubles', l: 'Bilangan waktu berganda', t: 'number' },
      { k: 'roomId', l: 'Bilik (jika perlu)', t: 'select', optional: 1, opts: () => S().rooms.map(x => [x.id, x.name]) },
      { k: 'classIds', l: 'Kelas (pilih lebih satu untuk kelas gabungan)', t: 'multi', opts: () => S().classes.map(x => [x.id, x.name]) },
      { k: 'teacherIds', l: 'Guru', t: 'multi', opts: teacherOpts },
    ], defaults: { perWeek: 1, doubles: 0, classIds: [], teacherIds: [] },
  },
  periods: {
    label: 'Waktu', fields: [
      { k: 'label', l: 'Label', t: 'text', req: 1 }, { k: 'start', l: 'Mula', t: 'time', req: 1 }, { k: 'end', l: 'Tamat', t: 'time', req: 1 },
      { k: 'type', l: 'Jenis', t: 'select', opts: () => [['lesson', 'Pelajaran'], ['break', 'Rehat']] },
    ], defaults: { type: 'lesson' },
  },
};

PAGES.data = () => {
  const s = S(), tab = UI.dataTab, D = DEFS[tab];
  const tabs = Object.entries(DEFS).map(([k, d]) => `<a class="${k === tab ? 'on' : ''}" data-act="dataTab" data-tab="${k}">${d.label} <small>${s[k].length}</small></a>`).join('');
  return `
  <div class="head"><div><h1>Data sekolah</h1><div class="mute">Semua data disimpan automatik dalam pelayar ini.</div></div>
    <div class="row">${tab === 'teachers' ? '<button data-act="bulkTeachers">Tampal senarai guru</button>' : ''}
      <button data-act="csvTemplate" title="Muat turun templat CSV untuk tab ini">${ic('download')} Templat CSV</button>
      <label class="btn" title="Import fail CSV untuk tab ini">${ic('upload')} Import CSV<input type="file" accept=".csv,text/csv" data-chg="csvImport" hidden></label>
      <button class="pri" data-act="edit" data-kind="${tab}">+ Tambah ${D.label.toLowerCase()}</button></div></div>
  <div class="tabs">${tabs}</div>
  <div class="mute csv-hint">Import CSV: muat turun templat, isi dalam Excel, simpan sebagai CSV, kemudian import. Nama yang sama dikemas kini, nama baharu ditambah. Beberapa nilai dalam satu sel (cth. dua kelas) dipisah dengan ; . Susunan: Subjek, Guru, Kelas, Bilik, kemudian Pelajaran.</div>
  <div class="card">${dataTable(tab)}</div>`;
};

function dataTable(kind) {
  const s = S(), Sb = byId(s.subjects), T = byId(s.teachers), R = byId(s.rooms);
  const subjTags = ids => (ids || []).map(id => Sb[id] ? `<span class="tag"><span class="dot" style="background:${Sb[id].color}"></span>${esc(Sb[id].short)}</span>` : '').join('');
  const tLoad = {}, cLoad = {};
  for (const l of s.lessons) { for (const t of l.teacherIds) tLoad[t] = (tLoad[t] || 0) + +l.perWeek; for (const c of l.classIds) cLoad[c] = (cLoad[c] || 0) + +l.perWeek; }
  const btns = (id) => `<td style="text-align:right;white-space:nowrap"><button class="sm" data-act="edit" data-kind="${kind}" data-id="${id}">Ubah</button> <button class="sm danger" data-act="del" data-kind="${kind}" data-id="${id}">Padam</button></td>`;
  let head = [], rows = [], extra = '';
  if (kind === 'teachers') {
    head = ['Nama', 'Panitia', 'Subjek', 'Beban', 'Had sehari', ''];
    rows = sortByName(s.teachers).map(x => `<tr><td><b>${esc(x.name)}</b> <small>${esc(x.short)}</small> ${x.role ? `<span class="tag acc">${esc(x.role)}</span>` : ''} ${x.noRelief ? '<span class="tag bad">Tiada relief</span>' : ''}</td><td>${esc(x.dept)}</td><td>${subjTags(x.subjectIds)}</td>
      <td>${tLoad[x.id] || 0}${x.maxPerWeek ? ` / ${x.maxPerWeek}` : ''}</td><td>${x.maxPerDay || '–'}</td>${btns(x.id)}</tr>`);
  } else if (kind === 'classes') {
    const slots = lessonPeriodIdx().length * DAYS.length;
    head = ['Kelas', 'Tingkatan', 'Guru kelas', 'Waktu seminggu', ''];
    rows = s.classes.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${x.level ?? ''}</td><td>${esc(T[x.homeroomId]?.name || '–')}</td><td>${cLoad[x.id] || 0} / ${slots}</td>${btns(x.id)}</tr>`);
  } else if (kind === 'subjects') {
    head = ['Subjek', 'Singkatan', 'Berat', ''];
    rows = s.subjects.map(x => `<tr><td><span class="dot" style="background:${x.color}"></span><b>${esc(x.name)}</b></td><td>${esc(x.short)}</td><td>${x.heavy ? ic('check') : ''}</td>${btns(x.id)}</tr>`);
  } else if (kind === 'rooms') {
    head = ['Bilik', 'Jenis', ''];
    rows = s.rooms.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.type)}</td>${btns(x.id)}</tr>`);
  } else if (kind === 'lessons') {
    head = ['Subjek', 'Kelas', 'Guru', 'Seminggu', 'Berganda', 'Bilik', ''];
    const list = s.lessons.filter(l => !UI.lessonClass || l.classIds.includes(UI.lessonClass));
    rows = list.map(l => `<tr><td>${subjTags([l.subjectId])} ${esc(Sb[l.subjectId]?.name || '')}</td><td>${esc(classNames(s, l.classIds))}</td><td>${esc(teacherNames(s, l.teacherIds))}</td>
      <td>${l.perWeek}</td><td>${l.doubles || 0}</td><td>${esc(R[l.roomId]?.name || '')}</td>${btns(l.id)}</tr>`);
    extra = `<div class="row" style="margin-bottom:10px"><label class="f" style="flex-direction:row;align-items:center"><span>Tapis kelas</span>
      <select data-chg="lessonClass"><option value="">Semua kelas</option>${s.classes.map(c => opt(c.id, c.name, c.id === UI.lessonClass)).join('')}</select></label>
      <span class="mute">${list.length} pelajaran · ${list.reduce((a, l) => a + +l.perWeek, 0)} waktu seminggu</span></div>`;
  } else if (kind === 'periods') {
    head = ['Label', 'Mula', 'Tamat', 'Jenis', ''];
    rows = s.periods.map((p, i) => `<tr><td><b>${esc(p.label)}</b></td><td>${p.start}</td><td>${p.end}</td><td>${p.type === 'break' ? '<span class="tag warn">Rehat</span>' : 'Pelajaran'}</td>${btns(i)}</tr>`);
    extra = '<div class="notice info">Waktu disusun ikut masa mula. Waktu berganda tidak akan merentas rehat.</div>';
  }
  if (!rows.length) return extra + `<div class="empty">Belum ada data. Tekan <b>+ Tambah</b>.</div>`;
  return extra + `<table class="t"><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.join('')}</table>`;
}

function fieldHTML(f, val) {
  if (f.t === 'check') return `<label class="chk" style="grid-column:1/-1"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''}> ${f.l}</label>`;
  if (f.t === 'select') {
    return `<label class="f"><span>${f.l}</span><select name="${f.k}" ${f.req ? 'required' : ''}>${f.optional || !val ? opt('', f.optional ? '— Tiada —' : '— Pilih —', !val) : ''}${f.opts().map(([v, l]) => opt(v, l, v === val)).join('')}</select></label>`;
  }
  if (f.t === 'multi') {
    const sel = new Set(val || []);
    return `<label class="f" style="grid-column:1/-1"><span>${f.l}</span><div class="multi">${f.opts().map(([v, l]) => `<label class="chk"><input type="checkbox" name="${f.k}" value="${esc(v)}" ${sel.has(v) ? 'checked' : ''}>${esc(l)}</label>`).join('') || '<span class="mute">Tiada pilihan lagi</span>'}</div></label>`;
  }
  return `<label class="f"><span>${f.l}</span><input name="${f.k}" type="${f.t}" value="${esc(val ?? '')}" ${f.req ? 'required' : ''} ${f.t === 'number' ? 'min="0"' : ''}></label>`;
}
function collect(form, fields) {
  const o = {};
  for (const f of fields) {
    if (f.t === 'check') o[f.k] = form.elements[f.k].checked;
    else if (f.t === 'multi') o[f.k] = $$(`input[name="${f.k}"]:checked`, form).map(i => i.value);
    else if (f.t === 'number') o[f.k] = form.elements[f.k].value === '' ? 0 : +form.elements[f.k].value;
    else if (f.t === 'select') o[f.k] = form.elements[f.k].value || null;
    else o[f.k] = form.elements[f.k].value.trim();
  }
  return o;
}

function editForm(kind, id) {
  const s = S(), D = DEFS[kind];
  const item = kind === 'periods' ? (id !== undefined && id !== '' ? s.periods[+id] : null) : s[kind].find(x => x.id === id);
  const val = item || D.defaults || {};
  openModal(`<h2>${item ? 'Ubah' : 'Tambah'} ${D.label.toLowerCase()}</h2>
    <form data-form="entity" data-kind="${kind}" data-id="${id ?? ''}"><div class="form">${D.fields.map(f => fieldHTML(f, val[f.k])).join('')}</div>
    <div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" data-act="closeModal">Batal</button><button class="pri" type="submit">Simpan</button></div></form>`);
}

function saveEntity(form) {
  const s = S(), kind = form.dataset.kind, id = form.dataset.id, D = DEFS[kind];
  const vals = collect(form, D.fields);
  if (kind === 'lessons') {
    if (!vals.classIds.length || !vals.teacherIds.length) return toast('Pilih sekurang-kurangnya satu kelas dan satu guru.');
    vals.doubles = Math.min(vals.doubles, Math.floor(vals.perWeek / 2));
  }
  if (kind === 'periods') {
    const old = [...s.periods];
    if (id !== '') Object.assign(s.periods[+id], vals); else s.periods.push(vals);
    s.periods.sort((a, b) => a.start.localeCompare(b.start));
    remapPeriods(old);
  } else if (id) {
    Object.assign(s[kind].find(x => x.id === id), vals);
  } else {
    s[kind].push({ id: uid(kind[0]), ...structuredClone(D.defaults || {}), ...vals });
  }
  const dropped = Engine.reconcile(s);
  closeModal();
  commit(dropped ? `Disimpan. ${dropped} unit jadual dialih ke senarai belum diletak.` : 'Disimpan');
}

/** After periods change order or are deleted, move placements/absences to the new indexes. */
function remapPeriods(old) {
  const s = S(), map = old.map(p => s.periods.indexOf(p));
  for (const p of s.placements) p.start = map[p.start] ?? -1;
  for (const a of s.absences) { if (a.from != null) a.from = map[a.from] ?? null; if (a.to != null) a.to = map[a.to] ?? null; }
  for (const r of s.reliefs) r.periods = r.periods.map(p => map[p] ?? -1);
}

function deleteEntity(kind, id) {
  const s = S();
  if (kind === 'periods') {
    const old = [...s.periods]; s.periods.splice(+id, 1); remapPeriods(old);
  } else {
    s[kind] = s[kind].filter(x => x.id !== id);
    if (kind === 'teachers') {
      s.lessons.forEach(l => (l.teacherIds = l.teacherIds.filter(t => t !== id)));
      s.classes.forEach(c => { if (c.homeroomId === id) c.homeroomId = null; });
      s.absences = s.absences.filter(a => a.teacherId !== id);
      s.reliefs = s.reliefs.filter(r => r.absentTeacherId !== id && r.reliefTeacherId !== id);
    }
    if (kind === 'classes') { s.lessons.forEach(l => (l.classIds = l.classIds.filter(c => c !== id))); s.lessons = s.lessons.filter(l => l.classIds.length); }
    if (kind === 'subjects') { s.lessons = s.lessons.filter(l => l.subjectId !== id); s.teachers.forEach(t => (t.subjectIds = (t.subjectIds || []).filter(x => x !== id))); }
    if (kind === 'rooms') s.lessons.forEach(l => { if (l.roomId === id) l.roomId = null; });
  }
  Engine.reconcile(s);
  commit('Dipadam');
}

/* ================= Penjadualan ================= */
PAGES.timetable = () => {
  const s = S();
  const lists = { class: s.classes, teacher: sortByName(s.teachers), room: s.rooms };
  if (UI.mode !== 'master') {
    const list = lists[UI.mode];
    if (!list.find(x => x.id === UI.viewId)) UI.viewId = list[0]?.id || null;
  }
  const units = Engine.buildUnits(s), unpl = Engine.unplacedUnits(s), warn = Engine.precheck(s);
  const modes = [['class', 'Kelas'], ['teacher', 'Guru'], ['room', 'Bilik'], ['master', 'Induk (semua kelas)']];
  const L = byId(s.lessons);
  const match = l => UI.mode === 'class' ? l.classIds.includes(UI.viewId) : UI.mode === 'teacher' ? l.teacherIds.includes(UI.viewId) : l.roomId === UI.viewId;
  const myUnpl = UI.mode === 'master' ? unpl : unpl.filter(u => L[u.lessonId] && match(L[u.lessonId]));
  const locked = s.placements.filter(p => p.locked).length;
  return `
  <div class="head"><div><h1>Penjadualan</h1><div class="mute">${s.placements.length} daripada ${units.length} unit diletak${locked ? ` · ${locked} dikunci` : ''}${unpl.length ? ` · <b style="color:var(--bad)">${unpl.length} belum diletak</b>` : ''}</div></div>
    <div class="row noprint"><button data-act="clearTT">Kosongkan</button>${UI.mode === 'class' ? `<button data-act="printClass">${ic('printer')} Cetak kelas ini</button><button data-act="printAllClasses">${ic('printer')} Cetak semua kelas</button>`
      : UI.mode === 'teacher' ? `${anaToggle()}<button data-act="printTeacher">${ic('printer')} Cetak guru ini</button><button data-act="printAllTeachers">${ic('printer')} Cetak semua guru</button>`
      : `<button data-act="print">${ic('printer')} Cetak</button>`}<button class="pri" id="genBtn" data-act="generate">${ic('zap')} Jana jadual</button></div></div>
  ${warn.length ? `<div class="notice"><b>Semak data dahulu:</b><br>${warn.map(esc).join('<br>')}</div>` : ''}
  <div class="tabs">${modes.map(([k, l]) => `<a class="${UI.mode === k ? 'on' : ''}" data-act="ttMode" data-mode="${k}">${l}</a>`).join('')}</div>
  ${UI.mode === 'master' ? `<div class="card tt-wrap">${masterHTML()}</div>` : `
  <div class="card">
    <div class="row noprint" style="margin-bottom:10px">
      <select data-chg="ttView">${lists[UI.mode].map(x => opt(x.id, x.name, x.id === UI.viewId)).join('')}</select>
      <span class="mute">Seret untuk alih. Petak hijau = boleh diletak. ${ic('unlock')} = kunci supaya tidak berubah bila jana semula.</span>
    </div>
    <h2 style="display:none" class="print-only">${esc(lists[UI.mode].find(x => x.id === UI.viewId)?.name || '')}</h2>
    <div class="tt-wrap">${UI.viewId ? gridHTML(UI.mode, UI.viewId) : '<div class="empty">Tiada data.</div>'}</div>
  </div>`}
  <div class="card noprint"><h2>Belum diletak ${UI.mode === 'master' ? '' : '(paparan ini)'} <small>${myUnpl.length}</small></h2>
    <div class="pool" id="pool">${myUnpl.map(u => chipHTML({ unit: u.id, lessonId: u.lessonId, len: u.len }, UI.mode === 'master' ? 'room' : UI.mode, true)).join('') || '<span class="mute">Semua unit sudah diletak. Seret unit ke sini untuk mengeluarkannya daripada jadual.</span>'}</div>
  </div>`;
};

function chipHTML(pl, mode, pool, ro) {
  const s = S(), l = byId(s.lessons)[pl.lessonId], sb = byId(s.subjects)[l.subjectId], room = byId(s.rooms)[l.roomId];
  const line2 = mode === 'class' ? teacherNames(s, l.teacherIds, true) : classNames(s, l.classIds);
  const line3 = mode === 'room' ? teacherNames(s, l.teacherIds, true) : (room?.name || '');
  const title = `${sb?.name} · ${classNames(s, l.classIds)} · ${teacherNames(s, l.teacherIds)}${room ? ' · ' + room.name : ''}${pl.len > 1 ? ' · berganda' : ''}`;
  return `<div class="chip ${pl.locked && !ro ? 'locked' : ''}" ${ro ? 'style="cursor:default;' : 'draggable="true" style="'}background:${sb?.color || '#64748b'}" data-unit="${pl.unit}" title="${esc(title)}">
    ${pool || ro ? '' : `<button class="lk" data-act="lock" data-unit="${pl.unit}" title="${pl.locked ? 'Buka kunci' : 'Kunci'}">${pl.locked ? ic('lock') : ic('unlock')}</button>`}
    <b>${esc(sb?.short)}${pl.len > 1 && pool ? ' ×2' : ''}</b>${esc(line2)}${line3 ? `<br><span style="opacity:.8">${esc(line3)}</span>` : ''}</div>`;
}

function gridHTML(mode, id, ro) {
  const s = S(), L = byId(s.lessons);
  const match = l => mode === 'class' ? l.classIds.includes(id) : mode === 'teacher' ? l.teacherIds.includes(id) : l.roomId === id;
  const pls = s.placements.filter(p => L[p.lessonId] && match(L[p.lessonId]));
  const cols = s.periods.map(p => `<col${p.type === 'break' ? ' class="brk"' : ''}>`).join('');
  let h = `<table class="tt"><colgroup><col style="width:70px">${cols}</colgroup><tr><th></th>${s.periods.map(p => p.type === 'break' ? '<th>R</th>' : `<th>${esc(p.label)}<small>${p.start}</small></th>`).join('')}</tr>`;
  for (let d = 0; d < DAYS.length; d++) {
    h += `<tr><th class="day">${DAYS[d]}</th>`;
    let p = 0;
    while (p < s.periods.length) {
      if (s.periods[p].type === 'break') { h += '<td class="brk"></td>'; p++; continue; }
      const pl = pls.find(x => x.day === d && x.start === p);
      const at = ro ? '' : ` data-d="${d}" data-p="${p}"`;
      if (pl) { h += `<td colspan="${pl.len}"${at}>${chipHTML(pl, mode, false, ro)}</td>`; p += pl.len; }
      else { h += `<td${at}></td>`; p++; }
    }
    h += '</tr>';
  }
  return h + '</table>';
}

function masterHTML() {
  const s = S(), L = byId(s.lessons), Sb = byId(s.subjects), lp = lessonPeriodIdx();
  if (!s.classes.length) return '<div class="empty">Tiada kelas.</div>';
  let h = `<table class="master"><tr><th></th>${DAYS.map(d => `<th colspan="${lp.length}" class="dsep">${d}</th>`).join('')}</tr><tr><th></th>`;
  for (let d = 0; d < DAYS.length; d++) h += lp.map((p, i) => `<th class="${i === 0 ? 'dsep' : ''}">${esc(s.periods[p].label)}</th>`).join('');
  h += '</tr>';
  for (const c of s.classes) {
    h += `<tr><td class="cl">${esc(c.name)}</td>`;
    for (let d = 0; d < DAYS.length; d++) lp.forEach((p, i) => {
      const pl = s.placements.find(x => x.day === d && p >= x.start && p < x.start + x.len && L[x.lessonId]?.classIds.includes(c.id));
      const l = pl && L[pl.lessonId], sb = l && Sb[l.subjectId];
      h += `<td class="${i === 0 ? 'dsep' : ''}" ${sb ? `style="color:${sb.color};font-weight:600" title="${esc(teacherNames(s, l.teacherIds))}"` : ''}>${sb ? esc(sb.short) : ''}</td>`;
    });
    h += '</tr>';
  }
  return h + '</table>';
}

AFTER.timetable = () => {
  const clear = () => $$('table.tt td').forEach(td => { td.classList.remove('ok', 'no'); td.removeAttribute('title'); });
  $$('.chip[draggable]').forEach(c => {
    c.addEventListener('dragstart', e => {
      const unit = c.dataset.unit;
      e.dataTransfer.setData('text/plain', unit); e.dataTransfer.effectAllowed = 'move';
      c.classList.add('dragging');
      const check = Engine.moveChecker(S(), unit);
      $$('table.tt td[data-d]').forEach(td => { const err = check(+td.dataset.d, +td.dataset.p); td.classList.add(err ? 'no' : 'ok'); td.title = err || 'Boleh letak di sini'; });
    });
    c.addEventListener('dragend', () => { c.classList.remove('dragging'); clear(); });
  });
  $$('table.tt td[data-d]').forEach(td => {
    td.addEventListener('dragover', e => { if (td.classList.contains('ok')) e.preventDefault(); });
    td.addEventListener('drop', e => { e.preventDefault(); placeUnit(e.dataTransfer.getData('text/plain'), +td.dataset.d, +td.dataset.p); });
  });
  const pool = $('#pool');
  if (pool) {
    pool.addEventListener('dragover', e => { e.preventDefault(); pool.classList.add('over'); });
    pool.addEventListener('dragleave', () => pool.classList.remove('over'));
    pool.addEventListener('drop', e => {
      e.preventDefault();
      const unit = e.dataTransfer.getData('text/plain');
      if (!S().placements.some(p => p.unit === unit)) return render();
      S().placements = S().placements.filter(p => p.unit !== unit);
      commit('Unit dikeluarkan daripada jadual');
    });
  }
};

function placeUnit(unit, d, st) {
  const s = S(), u = Engine.buildUnits(s).find(x => x.id === unit);
  if (!u) return;
  const err = Engine.moveChecker(s, unit)(d, st);
  if (err) return toast(err);
  const old = s.placements.find(p => p.unit === unit);
  s.placements = s.placements.filter(p => p.unit !== unit);
  s.placements.push({ unit, lessonId: u.lessonId, day: d, start: st, len: u.len, locked: old?.locked || false });
  commit(`Dialih ke ${DAYS[d]}, waktu ${s.periods[st].label}`);
}

function runGenerate() {
  const s = S();
  const unlocked = s.placements.filter(p => !p.locked).length;
  if (unlocked && !confirm(`Jana semula jadual? ${unlocked} unit yang tidak dikunci akan disusun semula. Unit yang dikunci kekal.`)) return;
  const b = $('#genBtn'); if (b) { b.disabled = true; b.innerHTML = '<span class="spin"></span> Menjana…'; }
  setTimeout(() => {
    const r = Engine.generate(s, { timeLimit: 5000 });
    s.placements = r.placements;
    commit(r.unplaced ? `${r.total - r.unplaced}/${r.total} unit diletak (${r.ms} ms). ${r.unplaced} perlu disemak.` : `Jadual siap: ${r.total} unit tanpa pertembungan (${r.ms} ms)`);
  }, 30);
}

/* ================= Kehadiran ================= */
PAGES.attendance = () => {
  const s = S(), date = UI.date, T = byId(s.teachers), lp = lessonPeriodIdx();
  const list = s.absences.filter(a => Relief.inDate(a, date)).sort((a, b) => (Relief.isApproved(b) - Relief.isApproved(a)));
  const periodOpts = (empty) => opt('', empty, true) + lp.map(i => opt(i, `Waktu ${s.periods[i].label} (${s.periods[i].start})`)).join('');
  return `
  <div class="head"><div><h1>Kehadiran guru</h1><div class="mute">Rekod guru yang tidak hadir. Relief dikira daripada rekod yang diluluskan Pentadbir.</div></div></div>
  ${pendingLeaveCard()}
  <div class="card"><h2>Rekod ketidakhadiran</h2>
    ${Auth.can('approveLeave') ? '' : '<p class="mute" style="margin-top:0">Rekod anda dihantar kepada Pentadbir untuk kelulusan. Guru juga boleh memohon sendiri di <b>Permohonan cuti</b>.</p>'}
    <form data-form="absence"><div class="form">
      <label class="f"><span>Guru</span><select name="teacherId" required>${opt('', '— Pilih guru —', true)}${sortByName(s.teachers).map(t => opt(t.id, t.name)).join('')}</select></label>
      <label class="f"><span>Tarikh</span><input type="date" name="date" value="${date}" required></label>
      <label class="f"><span>Hingga tarikh (jika lebih sehari)</span><input type="date" name="dateTo"></label>
      <label class="f"><span>Sebab</span><select name="reason">${REASONS.map(r => opt(r, r)).join('')}</select></label>
      <label class="f"><span>Dari waktu</span><select name="from">${periodOpts('Sepanjang hari')}</select></label>
      <label class="f"><span>Hingga waktu</span><select name="to">${periodOpts('Hingga akhir hari')}</select></label>
      <label class="f" style="grid-column:1/-1"><span>Catatan</span><input name="note" placeholder="cth. Kursus di PPD"></label>
    </div><div class="row" style="margin-top:12px"><button class="pri" type="submit">${Auth.can('approveLeave') ? 'Rekod' : 'Rekod &amp; hantar untuk kelulusan'}</button></div></form>
  </div>
  <div class="grid2">
    <div class="card"><div class="row" style="margin-bottom:10px"><h2 style="margin:0">${monthLabel(UI.calMonth)}</h2><span class="spacer"></span>
      <button class="sm" data-act="calMonth" data-n="-1">‹</button><button class="sm" data-act="calMonth" data-n="0">Bulan ini</button><button class="sm" data-act="calMonth" data-n="1">›</button></div>
      ${calendarHTML()}</div>
    <div class="card"><div class="row"><h2 style="margin:0">${fmtDate(date)}</h2><span class="spacer"></span><input type="date" value="${date}" data-chg="date"></div>
      ${list.length ? `<table class="t" style="margin-top:10px">${list.map(a => `<tr><td><b>${esc(T[a.teacherId]?.name)}</b><br><small>${esc(a.note)}</small></td><td><span class="tag warn">${esc(a.reason)}</span><br>${leaveTag(a)}${a.decisionNote ? `<div class="why">${esc(a.decisionNote)}</div>` : ''}</td><td class="mute">${absWhen(a)}</td>
        <td style="text-align:right;white-space:nowrap">${decideButtons(a)} ${a.approval === 'pending' && a.requestedBy ? '' : `<button class="sm danger" data-act="delAbsence" data-id="${a.id}">Padam</button>`}</td></tr>`).join('')}</table>
        <div class="row" style="margin-top:12px"><button class="pri" data-act="go" data-page="relief">${ic('swap')} Urus relief untuk tarikh ini</button></div>`
      : '<div class="empty">Tiada guru tidak hadir pada tarikh ini.</div>'}
    </div>
  </div>`;
};

function calendarHTML() {
  const s = S(), T = byId(s.teachers);
  const [y, m] = UI.calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, nDays = new Date(y, m, 0).getDate();
  let h = '<div class="cal">' + ['Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab', 'Ahd'].map(d => `<div class="dh">${d}</div>`).join('');
  for (let i = 0; i < lead; i++) h += '<div></div>';
  const today = todayISO();
  for (let n = 1; n <= nDays; n++) {
    const d = iso(new Date(y, m - 1, n)), we = dayIndex(d) < 0;
    const abs = we ? [] : s.absences.filter(a => a.approval !== 'rejected' && Relief.inDate(a, d));
    h += `<div class="d ${we ? 'we' : ''} ${d === UI.date ? 'sel' : ''} ${d === today ? 'today' : ''}" data-act="pickDate" data-date="${d}"><b>${n}</b><br>${abs.slice(0, 4).map(a => `<span class="tag ${Relief.isApproved(a) ? 'warn' : 'pend'}" title="${esc(T[a.teacherId]?.name)} · ${esc(a.reason)}${Relief.isApproved(a) ? '' : ' (menunggu kelulusan)'}">${esc(T[a.teacherId]?.short || '?')}</span>`).join('')}${abs.length > 4 ? `<small>+${abs.length - 4}</small>` : ''}</div>`;
  }
  return h + '</div>';
}

function saveAbsence(form) {
  const s = S(), f = form.elements;
  const from = f.from.value === '' ? null : +f.from.value, to = f.to.value === '' ? null : +f.to.value;
  if (from != null && to != null && to < from) return toast('"Hingga waktu" mesti selepas "Dari waktu".');
  if (f.dateTo.value && f.dateTo.value < f.date.value) return toast('"Hingga tarikh" mesti selepas tarikh mula.');
  const approver = Auth.can('approveLeave');
  s.absences.push({ id: uid('a'), teacherId: f.teacherId.value, date: f.date.value, dateTo: f.dateTo.value || null, from, to, reason: f.reason.value, note: f.note.value.trim(),
    ...(approver ? { approval: 'approved', decidedBy: Auth.me.user.name, decidedAt: new Date().toISOString() } : { approval: 'pending' }) });
  UI.date = f.date.value; UI.calMonth = UI.date.slice(0, 7);
  commit(approver ? 'Ketidakhadiran direkod' : 'Ketidakhadiran direkod dan dihantar kepada Pentadbir untuk kelulusan.');
}

/* ================= Relief ================= */
PAGES.relief = () => {
  const s = S(), date = UI.date;
  if (Relief.sync(s, date)) Store.save();
  const tabs = [['list', 'Senarai relief'], ['grid', 'Semua guru'], ['stats', 'Statistik kesaksamaan']];
  const body = dayIndex(date) < 0 ? '<div class="notice">Tarikh ini hujung minggu.</div>'
    : UI.reliefTab === 'list' ? reliefList() : UI.reliefTab === 'grid' ? reliefGrid() : '';
  return `
  <div class="head"><div><h1>Relief guru</h1><div class="mute">${fmtDate(date)}</div></div>
    <div class="row"><button data-act="shiftDate" data-n="-1">‹</button><input type="date" value="${date}" data-chg="date"><button data-act="shiftDate" data-n="1">›</button><button data-act="todayDate">Hari ini</button></div></div>
  <div class="tabs">${tabs.map(([k, l]) => `<a class="${UI.reliefTab === k ? 'on' : ''}" data-act="reliefTab" data-tab="${k}">${l}</a>`).join('')}</div>
  ${UI.reliefTab === 'stats' ? reliefStats() : body}`;
};

function reliefList() {
  const s = S(), date = UI.date, T = byId(s.teachers), Sb = byId(s.subjects), C = byId(s.classes);
  const needs = Relief.needs(s, date), rel = Object.fromEntries(Relief.reliefsOn(s, date).map(r => [r.key, r]));
  const abs = Relief.absencesOn(s, date);
  if (!abs.length) return pendingLeaveNote(date) + `<div class="card empty">Tiada ketidakhadiran yang diluluskan pada ${fmtDate(date)}.<br><br><button data-act="go" data-page="attendance">${ic('clipboard')} Rekod ketidakhadiran</button></div>`;
  const done = needs.filter(n => rel[n.key]).length;
  const rows = needs.map(n => {
    const r = rel[n.key], cands = Relief.candidates(s, n), merges = Relief.mergeOptions(s, n);
    const cur = r ? (r.reliefTeacherId ? `t:${r.reliefTeacherId}` : `m:${r.mergeClassId}`) : '';
    let opts = opt('', '— Pilih guru ganti —', !cur);
    opts += cands.map((c, i) => opt(`t:${c.teacher.id}`, `${i === 0 ? '★ ' : ''}${c.teacher.name} · ${c.score}`, cur === `t:${c.teacher.id}`)).join('');
    if (r?.reliefTeacherId && !cands.some(c => c.teacher.id === r.reliefTeacherId)) opts += opt(cur, `${T[r.reliefTeacherId]?.name} (semasa)`, true);
    if (merges.length || r?.mergeClassId) opts += `<optgroup label="Gabung kelas">${merges.map(c => opt(`m:${c.id}`, `Gabung dengan ${c.name}`, cur === `m:${c.id}`)).join('')}${r?.mergeClassId && !merges.some(c => c.id === r.mergeClassId) ? opt(cur, `Gabung dengan ${C[r.mergeClassId]?.name} (semasa)`, true) : ''}</optgroup>`;
    const chosen = r?.reliefTeacherId ? cands.find(c => c.teacher.id === r.reliefTeacherId) : null;
    const why = chosen ? chosen.parts.map(([l, v]) => `${v > 0 ? '+' : ''}${v} ${l}`).join(' · ')
      : !r && cands[0] ? `Cadangan: <b>${esc(cands[0].teacher.name)}</b> (${cands[0].parts.map(([l]) => l).join(', ') || 'free'})` : '';
    const status = r ? (r.status === 'merged' ? '<span class="tag warn">Gabung</span>' : '<span class="tag ok">Diagih</span>')
      : cands.length ? '<span class="tag bad">Belum</span>' : `<span class="tag bad">Tiada guru free</span>`;
    const p0 = n.periods[0], pN = n.periods.at(-1);
    return `<tr><td><b>${esc(s.periods[p0].label)}${pN !== p0 ? '–' + esc(s.periods[pN].label) : ''}</b><br><small>${s.periods[p0].start}–${s.periods[pN].end}</small></td>
      <td><b>${esc(classNames(s, n.classIds))}</b><br><span class="dot" style="background:${Sb[n.subjectId]?.color}"></span>${esc(Sb[n.subjectId]?.short)}</td>
      <td>${esc(T[n.absentTeacherId]?.name)}<br><small>${esc(n.absence?.reason)}</small></td>
      <td><select data-chg="relief" data-key="${esc(n.key)}" style="max-width:280px">${opts}</select><div class="why">${why}</div></td>
      <td>${status}</td></tr>`;
  }).join('');
  return `
  <div class="card">
    <div class="row" style="margin-bottom:12px">
      <span><b>${abs.length}</b> guru tidak hadir · <b>${needs.length}</b> waktu perlu ganti · <b style="color:var(--ok)">${done}</b> diagih</span><span class="spacer"></span>
      <button data-act="clearRelief">Kosongkan</button><button class="pri" data-act="autoRelief">${ic('sparkles')} Agih automatik</button>
    </div>
    ${pendingLeaveNote(date)}
    ${needs.length ? `<table class="t"><tr><th>Waktu</th><th>Kelas</th><th>Guru tidak hadir</th><th>Guru ganti (skor)</th><th>Status</th></tr>${rows}</table>`
      : '<div class="empty">Guru yang tidak hadir tiada kelas pada waktu tersebut.</div>'}
  </div>
  <div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Mesej WhatsApp</h2><span class="spacer"></span><button data-act="printRelief">${ic('printer')} Cetak slip</button><button data-act="copyWA">${ic('copy')} Salin mesej</button><button class="pri" data-act="copyWALink">${ic('copy')} Salin mesej + pautan guru</button></div>
    <pre class="wa" id="waText">${esc(Relief.message(s, date))}</pre></div>
  ${shareCard()}`;
}

function shareCard() {
  return `<div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">${ic('phone')} Pautan guru (baca sahaja)</h2><span class="spacer"></span>
      <button data-act="openLink">Buka</button><button class="pri" data-act="copyLink">Salin pautan</button></div>
    <p class="mute" style="margin:0 0 8px">Guru buka pautan, pilih nama sekali, dan nampak jadual sendiri, tugas relief (${Share.RELIEF_DAYS} hari akan datang) dan jadual kelas. Tiada akaun atau kata laluan.
      Pautan ialah salinan pada masa ia dijana, jadi <b>hantar pautan baharu selepas ada perubahan</b> (cth. setiap pagi bersama mesej relief).</p>
    ${UI.shareInfo ? `<div class="why">${esc(UI.shareInfo)}</div>` : ''}</div>`;
}

async function freshLink() {
  const url = await Share.link(S());
  UI.shareInfo = `Pautan terakhir dijana ${new Date().toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' })} · ${url.length.toLocaleString()} aksara · ${url.split('#')[0]}`;
  return url;
}

function reliefGrid() {
  const s = S(), rows = Relief.teacherDay(s, UI.date);
  return `<div class="card tt-wrap">
    <div class="row" style="margin-bottom:10px;font-size:12px"><span class="tag c-free">Free</span><span class="tag c-teach">Mengajar</span><span class="tag c-relief">Relief</span><span class="tag c-absent">Tidak hadir</span></div>
    <table class="td"><tr><th></th>${s.periods.map(p => p.type === 'break' ? '<th></th>' : `<th>${esc(p.label)}</th>`).join('')}<th>Relief</th></tr>
    ${rows.map(r => `<tr><td class="nm">${esc(r.teacher.name)}</td>${r.cells.map(c => `<td class="c-${c.type}" title="${esc([c.text, c.sub].filter(Boolean).join(' · '))}">${esc(c.type === 'free' ? '' : c.text || '')}</td>`).join('')}<td>${r.cells.filter(c => c.type === 'relief').length || ''}</td></tr>`).join('')}
    </table></div>`;
}

function reliefStats() {
  const s = S(), ym = UI.month, rows = Relief.monthStats(s, ym);
  const max = Math.max(1, ...rows.map(r => r.periods)), total = rows.reduce((a, r) => a + r.periods, 0);
  const active = rows.filter(r => !r.teacher.noRelief);
  const avg = active.length ? (total / active.length).toFixed(1) : 0;
  return `<div class="card">
    <div class="row" style="margin-bottom:12px"><h2 style="margin:0">${monthLabel(ym)}</h2><input type="month" value="${ym}" data-chg="month"><span class="spacer"></span>
      <span class="mute">${total} waktu relief · purata ${avg} seorang</span><button data-act="csv">${ic('download')} Muat turun CSV</button></div>
    <table class="t"><tr><th>Guru</th><th style="width:45%"></th><th>Waktu</th><th>Kali</th></tr>
    ${rows.map(r => `<tr><td>${esc(r.teacher.name)} ${r.teacher.noRelief || r.teacher.role ? `<small>${esc(r.teacher.role || 'dikecualikan')}</small>` : ''}</td>
      <td><div class="bar" style="width:${(r.periods / max) * 100}%;${r.periods > avg * 1.5 && r.periods > 2 ? 'background:#f59e0b' : ''}"></div></td><td><b>${r.periods}</b></td><td>${r.count}</td></tr>`).join('')}
    </table></div>`;
}

function reliefCSV() {
  const s = S(), T = byId(s.teachers), Sb = byId(s.subjects), C = byId(s.classes);
  const list = s.reliefs.filter(r => r.date.startsWith(UI.month)).sort((a, b) => a.date.localeCompare(b.date) || a.periods[0] - b.periods[0]);
  const head = ['Tarikh', 'Waktu', 'Kelas', 'Subjek', 'Guru tidak hadir', 'Sebab', 'Guru ganti', 'Gabung dengan'];
  const rows = list.map(r => {
    const abs = Relief.absenceAt(s, r.absentTeacherId, r.date, r.periods[0]);
    return [r.date, r.periods.map(p => s.periods[p]?.label).join('+'), classNames(s, r.classIds), Sb[r.subjectId]?.short, T[r.absentTeacherId]?.name, abs?.reason || '', T[r.reliefTeacherId]?.name || '', C[r.mergeClassId]?.name || ''];
  });
  download(`relief-${UI.month}.csv`, '﻿' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
}

/* ---------- Jadual Kelas printout (js/tt-print.js), one class per page ---------- */
const PRINT_DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
function classHeading(s, c) {
  const word = levelWord(s.school.type || Auth.me.school.type);
  let name = String(c.name || '').trim();
  if (c.level) name = name.replace(new RegExp(`^${c.level}\\s+`), ''); // "1 Amanah" -> "Amanah"
  return (new RegExp(`^${word}\\b`, 'i').test(name) || !c.level ? name : `${word} ${c.level} (${name})`).toUpperCase();
}
function classPrintPage(s, c) {
  const L = byId(s.lessons), Sb = byId(s.subjects), T = byId(s.teachers);
  const tShort = id => { const t = T[id]; return t ? (t.short || t.name.split(/\s+/)[0]) : ''; };
  const breaks = s.periods.map((p, i) => (p.type === 'break' ? i : -1)).filter(i => i >= 0);
  const slots = s.periods.map(p => ({ num: p.label, time: TTPrint.range(p.start, p.end), recess: p.type === 'break' }));
  const pls = s.placements.filter(p => L[p.lessonId]?.classIds.includes(c.id));
  const days = DAYS.map((_, d) => {
    const cells = [];
    let p = 0;
    while (p < s.periods.length) {
      if (s.periods[p].type === 'break') {
        const k = breaks.indexOf(p);
        cells.push({ kind: 'recess', main: k === 0 || breaks.length === 1 ? (TTPrint.REHAT[d] || '') : '' }); p++; continue;
      }
      const here = pls.filter(x => x.day === d && x.start === p);
      if (!here.length) { cells.push({ kind: 'empty' }); p++; continue; }
      // never run a cell across a break column
      let len = Math.max(...here.map(x => x.len));
      for (let q = p; q < p + len; q++) if (s.periods[q]?.type === 'break' || q >= s.periods.length) { len = q - p; break; }
      len = Math.max(1, len);
      const ls = here.map(x => L[x.lessonId]);
      const main = [...new Set(ls.map(l => Sb[l.subjectId]?.short || Sb[l.subjectId]?.name || '?'))].join(' / ');
      const sub = [...new Set(ls.flatMap(l => l.teacherIds.map(tShort)))].filter(Boolean).join(' / ');
      cells.push({ kind: 'lesson', span: len, main, sub });
      p += len;
    }
    // join back-to-back periods of the same subject and teacher into one cell, as on the school template
    for (let i = cells.length - 1; i > 0; i--) {
      const a = cells[i - 1], b = cells[i];
      if (a.kind === 'lesson' && b.kind === 'lesson' && a.main === b.main && a.sub === b.sub) { a.span += b.span; cells.splice(i, 1); }
    }
    return { label: PRINT_DAYS[d] || DAYS[d], cells };
  });
  return { heading: classHeading(s, c), school: { name: s.school.name, address: s.school.address, logo: schoolLogo(s) }, slots, days };
}
/* ---------- Jadual Guru printout: class in the middle, subject top-left ---------- */
function teacherPrintPage(s, t, { analysis = false } = {}) {
  const L = byId(s.lessons), Sb = byId(s.subjects);
  const slots = s.periods.map(p => ({ num: p.label, time: TTPrint.range(p.start, p.end), recess: p.type === 'break' }));
  const pls = s.placements.filter(p => L[p.lessonId]?.teacherIds.includes(t.id));
  const days = DAYS.map((_, d) => {
    const cells = [];
    let p = 0;
    while (p < s.periods.length) {
      if (s.periods[p].type === 'break') { cells.push({ kind: 'recess', main: '' }); p++; continue; } // teacher template: break column left empty
      const here = pls.filter(x => x.day === d && x.start === p);
      if (!here.length) { cells.push({ kind: 'empty' }); p++; continue; }
      let len = Math.max(...here.map(x => x.len));
      for (let q = p; q < p + len; q++) if (q >= s.periods.length || s.periods[q].type === 'break') { len = q - p; break; }
      len = Math.max(1, len);
      const ls = here.map(x => L[x.lessonId]);
      const main = [...new Set(ls.map(l => classNames(s, l.classIds).replace(/,\s*/g, '/')))].join('\n'); // one lesson per line
      const tag = [...new Set(ls.map(l => Sb[l.subjectId]?.short || Sb[l.subjectId]?.name || ''))].filter(Boolean).join(' / ');
      cells.push({ kind: 'lesson', span: len, main, tag });
      p += len;
    }
    for (let i = cells.length - 1; i > 0; i--) {
      const a = cells[i - 1], b = cells[i];
      if (a.kind === 'lesson' && b.kind === 'lesson' && a.main === b.main && a.tag === b.tag) { a.span += b.span; cells.splice(i, 1); }
    }
    return { label: PRINT_DAYS[d] || DAYS[d], full: DAYS[d], cells };
  });
  const school = { name: s.school.name, address: s.school.address, logo: schoolLogo(s) };
  if (!analysis) return { heading: `Guru ${String(t.name || '').toUpperCase()}`, school, slots, days };
  // "Analisis Jadual Waktu Guru": periods per subject (a slot counts once) and the weekly total
  const per = {}, used = new Set();
  for (const pl of pls) for (let q = pl.start; q < pl.start + pl.len; q++) {
    const key = `${pl.day}-${q}`, name = String(Sb[L[pl.lessonId].subjectId]?.name || '?').toUpperCase();
    used.add(key); (per[name] = per[name] || new Set()).add(key);
  }
  const rows = Object.entries(per).map(([name, set]) => ({ name, total: set.size })).sort((a, b) => a.name.localeCompare(b.name, 'ms'));
  return { heading: `Jadual Waktu: ${String(t.name || '').toUpperCase()}`, subheading: s.school.name, school, slots, days, analysis: { rows, total: used.size } };
}
/** "Dengan analisis" switch next to the teacher print buttons. */
const anaToggle = () => `<label class="chk" title="Cetak dengan jadual Subjek / Jumlah di sebelah kanan"><input type="checkbox" data-chg="printAna" ${UI.printAna ? 'checked' : ''}> Dengan analisis</label>`;
function printTeachers(ids) {
  const s = S(), T = byId(s.teachers), list = ids.map(id => T[id]).filter(Boolean);
  if (!list.length) return toast('Tiada guru untuk dicetak.');
  const analysis = !!UI.printAna;
  TTPrint.open({ title: `${analysis ? 'Analisis ' : ''}Jadual Guru ${list.length === 1 ? list[0].name : '- ' + s.school.name}`, pages: list.map(t => teacherPrintPage(s, t, { analysis })), footerRight: 'TadbirHub' });
}

function printClasses(ids) {
  const s = S(), C = byId(s.classes), list = ids.map(id => C[id]).filter(Boolean);
  if (!list.length) return toast('Tiada kelas untuk dicetak.');
  TTPrint.open({ title: list.length === 1 ? `Jadual Kelas ${list[0].name}` : `Jadual Kelas - ${s.school.name}`, pages: list.map(c => classPrintPage(s, c)), footerRight: 'TadbirHub' });
}

function printRelief() {
  const s = S(), date = UI.date, T = byId(s.teachers), Sb = byId(s.subjects), C = byId(s.classes);
  const rel = Relief.reliefsOn(s, date).sort((a, b) => a.periods[0] - b.periods[0]);
  const w = window.open('', '_blank');
  w.document.write(`<title>Relief ${date}</title><style>body{font:14px system-ui;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px 8px;text-align:left}</style>
    ${schoolLetterhead(s, `<b>Jadual Relief</b> · ${fmtDate(date)}`)}
    <table><tr><th>Waktu</th><th>Kelas</th><th>Subjek</th><th>Guru tidak hadir</th><th>Guru ganti</th><th>Tandatangan</th></tr>
    ${rel.map(r => `<tr><td>${r.periods.map(p => s.periods[p]?.label).join(', ')}</td><td>${esc(classNames(s, r.classIds))}</td><td>${esc(Sb[r.subjectId]?.short)}</td><td>${esc(T[r.absentTeacherId]?.name)}</td><td>${r.reliefTeacherId ? esc(T[r.reliefTeacherId]?.name) : 'Gabung: ' + esc(C[r.mergeClassId]?.name)}</td><td style="width:120px"></td></tr>`).join('')}
    </table><script>print()<\/script>`);
  w.document.close();
}

/* ================= Tetapan ================= */
const WEIGHTS = [
  ['wSubject', 'Mengajar subjek yang sama'], ['wCont', 'Waktu bersambung dengan kelas itu (sebelum/selepas)'],
  ['wKnows', 'Sudah mengajar kelas itu'], ['wDept', 'Panitia sama dengan guru tidak hadir'], ['wHome', 'Guru kelas bagi kelas itu'],
  ['wToday', 'Penalti setiap relief hari ini'], ['wFair', 'Penalti setiap relief bulan ini (kesaksamaan)'], ['wLoad', 'Penalti setiap waktu mengajar hari ini'],
];
PAGES.settings = () => {
  const s = S(), R = s.settings.relief;
  return `
  <div class="head"><div><h1>Tetapan</h1></div></div>
  <form data-form="settings">
  <div class="card"><h2>Sekolah</h2><div class="form"><label class="f"><span>Nama sekolah</span><input name="schoolName" value="${esc(s.school.name)}" ${Auth.can('school') ? '' : 'disabled'}></label>
    <label class="f"><span>Jenis sekolah</span><input value="${SCHOOL_TYPES[Auth.me.school.type]}" disabled></label>
    <label class="f"><span>Tarikh mula sesi (Minggu 1)</span><input type="date" name="yearStart" value="${esc(s.school.yearStart)}" ${Auth.can('school') ? '' : 'disabled'}></label>
    <label class="f" style="grid-column:span 2"><span>Alamat laman guru (guru.html yang dihoskan)</span><input name="guruBase" value="${esc(s.school.guruBase || '')}" placeholder="${esc(Share.baseUrl({ school: {} }))}"></label></div>
    <p class="why" style="margin:8px 0 0">Kosongkan untuk guna guru.html di sebelah halaman ini. Untuk guru di telefon, hoskan folder ini (cth. GitHub Pages atau Netlify) dan masukkan alamat guru.html di sini.</p></div>
  ${schoolDetailsCard(s)}
  <div class="card"><h2>Peraturan relief</h2><div class="form">
    <label class="f"><span>Had relief sehari (waktu, 0 = tiada had)</span><input type="number" min="0" name="maxPerDay" value="${R.maxPerDay}"></label>
    <label class="f"><span>Had relief seminggu (0 = tiada had)</span><input type="number" min="0" name="maxPerWeek" value="${R.maxPerWeek}"></label>
    <label class="f"><span>Jawatan dikecualikan (pisah dengan koma)</span><input name="excludeRoles" value="${esc(R.excludeRoles)}"></label>
  </div>
  <h2 style="margin-top:18px">Pemberat skor cadangan</h2><p class="mute" style="margin-top:-6px">Skor tinggi = lebih sesuai. Guru dengan skor tertinggi dicadangkan dahulu.</p>
  <div class="form">${WEIGHTS.map(([k, l]) => `<label class="f"><span>${l}</span><input type="number" step="0.5" name="${k}" value="${R[k]}"></label>`).join('')}</div></div>
  <div class="row" style="margin-bottom:16px"><button class="pri" type="submit">Simpan tetapan</button></div>
  </form>
  <div class="card"><h2>Data</h2><p class="mute">Data disimpan dalam pelayar ini sahaja. Eksport sandaran secara berkala.</p>
    <div class="row"><button data-act="export">${ic('download')} Eksport sandaran (JSON)</button><label class="btn">${ic('upload')} Import sandaran<input type="file" accept=".json" data-chg="import" hidden></label>
    <span class="spacer"></span><button data-act="loadSample">Muat data contoh</button><button class="danger" data-act="resetAll">Kosongkan semua data</button></div></div>`;
};

function schoolDetailsCard(s) {
  const sc = s.school, ok = Auth.can('school'), dis = ok ? '' : 'disabled', logo = schoolLogo(s);
  return `<div class="card"><h2>Maklumat sekolah</h2>
    <p class="mute" style="margin-top:-6px">Dipaparkan pada kepala surat jadual relief, RPH dan RPT yang dicetak atau dihantar.${ok ? '' : ' Hanya Guru Besar / Pengetua boleh mengubahnya.'}</p>
    <div class="logo-row">
      <div class="logo-box">${logo ? `<img src="${logo}" alt="Logo sekolah">` : '<span class="mute">Tiada logo</span>'}</div>
      ${ok ? `<div><label class="btn">${ic('upload')} ${logo ? 'Tukar logo' : 'Muat naik logo'}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" data-chg="schoolLogo" hidden></label>
        ${logo ? '<button type="button" class="danger" data-act="removeLogo">Buang logo</button>' : ''}
        <p class="why" style="margin:6px 0 0">PNG, JPG, WebP, GIF atau SVG. Imej dikecilkan ke 256 px.</p></div>` : ''}
    </div>
    <div class="form" style="margin-top:12px">
      <label class="f" style="grid-column:1/-1"><span>Alamat</span><textarea name="address" rows="3" maxlength="300" ${dis}>${esc(sc.address || '')}</textarea></label>
      <label class="f"><span>No. telefon</span><input name="phone" type="tel" maxlength="40" value="${esc(sc.phone || '')}" placeholder="cth. 03-1234 5678" ${dis}></label>
      <label class="f"><span>No. faks</span><input name="fax" type="tel" maxlength="40" value="${esc(sc.fax || '')}" placeholder="cth. 03-1234 5679" ${dis}></label>
      <label class="f"><span>E-mel sekolah</span><input name="email" type="email" maxlength="120" value="${esc(sc.email || '')}" ${dis}></label>
    </div></div>`;
}
function saveSettings(form) {
  const s = S(), f = form.elements;
  if (Auth.can('school')) {
    s.school.name = f.schoolName.value.trim() || s.school.name;
    for (const k of ['address', 'phone', 'fax', 'email']) s.school[k] = f[k].value.trim();
    if (f.yearStart.value) s.school.yearStart = f.yearStart.value;
    Promise.resolve(Auth.updateSchool(Auth.me.school.id, { name: s.school.name })).catch(e => toast(e.message));
  }
  s.school.guruBase = f.guruBase.value.trim();
  const R = s.settings.relief;
  R.maxPerDay = +f.maxPerDay.value || 0; R.maxPerWeek = +f.maxPerWeek.value || 0; R.excludeRoles = f.excludeRoles.value;
  for (const [k] of WEIGHTS) R[k] = +f[k].value || 0;
  commit('Tetapan disimpan');
}

/* ================= Events ================= */
const ACT = {
  go: el => { const p = el.dataset.page; if (location.hash.slice(1) === p) { UI.page = p; render(); } else location.hash = p; },
  closeModal,
  dataTab: el => { UI.dataTab = el.dataset.tab; render(); },
  edit: el => editForm(el.dataset.kind, el.dataset.id),
  del: el => { if (confirm('Padam item ini? Data berkaitan (pelajaran, jadual) juga akan dikemas kini.')) deleteEntity(el.dataset.kind, el.dataset.id); },
  bulkTeachers: () => openModal(`<h2>Tampal senarai guru</h2><p class="mute">Satu guru setiap baris: <code>Nama, Singkatan, Panitia</code>. Boleh tampal terus dari Excel (tab juga diterima).</p>
    <form data-form="bulk"><textarea name="txt" rows="10" style="width:100%" placeholder="Aminah Yusof, AMY, Bahasa"></textarea>
    <div class="row" style="margin-top:12px;justify-content:flex-end"><button type="button" data-act="closeModal">Batal</button><button class="pri" type="submit">Tambah</button></div></form>`),
  ttMode: el => { UI.mode = el.dataset.mode; UI.viewId = null; render(); },
  generate: runGenerate,
  clearTT: () => { if (confirm('Kosongkan jadual? Unit yang dikunci kekal.')) { S().placements = S().placements.filter(p => p.locked); commit('Jadual dikosongkan'); } },
  print: () => print(),
  printClass: () => { if (UI.viewId) printClasses([UI.viewId]); else toast('Pilih kelas dahulu.'); },
  printAllClasses: () => printClasses(sortByName(S().classes).map(c => c.id)),
  printTeacher: () => { if (UI.viewId) printTeachers([UI.viewId]); else toast('Pilih guru dahulu.'); },
  printAllTeachers: () => printTeachers(sortByName(S().teachers).map(t => t.id)),
  lock: (el, e) => { e.stopPropagation(); const p = S().placements.find(x => x.unit === el.dataset.unit); if (p) { p.locked = !p.locked; commit(p.locked ? 'Dikunci' : 'Kunci dibuka'); } },
  calMonth: el => {
    const n = +el.dataset.n;
    if (!n) UI.calMonth = todayISO().slice(0, 7);
    else { const [y, m] = UI.calMonth.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); UI.calMonth = iso(d).slice(0, 7); }
    render();
  },
  pickDate: el => { UI.date = el.dataset.date; render(); },
  delAbsence: el => { if (!confirm('Padam rekod ini? Relief berkaitan akan dibuang.')) return; const s = S(); const a = s.absences.find(x => x.id === el.dataset.id); s.absences = s.absences.filter(x => x.id !== el.dataset.id); if (a) for (let d = a.date; d <= (a.dateTo || a.date); d = addDays(d, 1)) Relief.sync(s, d); commit('Dipadam'); },
  shiftDate: el => { const n = +el.dataset.n; UI.date = nextSchoolDay(addDays(UI.date, n), n); UI.month = UI.date.slice(0, 7); render(); },
  todayDate: () => { UI.date = nextSchoolDay(todayISO()); render(); },
  reliefTab: el => { UI.reliefTab = el.dataset.tab; render(); },
  autoRelief: () => { const r = Relief.auto(S(), UI.date); commit(`${r.assigned} diagih${r.merged ? `, ${r.merged} digabung` : ''}${r.left ? `, ${r.left} tiada guru` : ''}`); },
  clearRelief: () => { if (confirm('Kosongkan semua relief bagi tarikh ini?')) { Relief.clear(S(), UI.date); commit('Relief dikosongkan'); } },
  copyWA: () => copyText(Relief.message(S(), UI.date)),
  copyWALink: async () => { const url = await freshLink(); await copyText(`${Relief.message(S(), UI.date)}\n\n📱 Semak jadual & relief anda:\n${url}`); render(); },
  copyLink: async () => { const url = await freshLink(); await copyText(url); render(); },
  openLink: async () => { window.open(await freshLink(), '_blank'); render(); },
  printRelief,
  csv: reliefCSV,
  export: () => download(`jadual-pintar-${todayISO()}.json`, JSON.stringify(S(), null, 1), 'application/json'),
  loadSample: () => { if (!confirm('Ganti semua data dengan data contoh? Pautan akaun guru kepada nama guru akan terputus.')) return; Store.s = schoolStarter('sample', Auth.me.school); commit('Data contoh dimuat'); },
  resetAll: () => {
    if (!confirm('Padam SEMUA data sekolah ini? Tindakan ini tidak boleh dibatalkan. Eksport sandaran dahulu jika perlu.')) return;
    const { logo, address, phone, fax, email } = S().school; // school details are not timetable data: keep them
    Store.s = schoolStarter('empty', Auth.me.school);
    Object.assign(Store.s.school, { logo, address, phone, fax, email });
    commit('Semua data dikosongkan');
  },
  removeLogo: () => { if (!Auth.can('school') || !confirm('Buang logo sekolah?')) return; delete S().school.logo; commit('Logo dibuang'); },
  logout: () => { Auth.logout(); location.hash = ''; startApp(); },
};
const CHG = {
  printAna: el => { UI.printAna = el.checked; },
  lessonClass: el => { UI.lessonClass = el.value; render(); },
  ttView: el => { UI.viewId = el.value; render(); },
  date: el => { if (!el.value) return; UI.date = el.value; UI.calMonth = UI.month = el.value.slice(0, 7); render(); },
  month: el => { if (el.value) { UI.month = el.value; render(); } },
  relief: el => {
    const s = S(), need = Relief.needs(s, UI.date).find(n => n.key === el.dataset.key);
    if (!need) return render();
    const v = el.value;
    Relief.assign(s, need, v.startsWith('t:') ? { teacherId: v.slice(2) } : v.startsWith('m:') ? { mergeClassId: v.slice(2) } : {});
    commit();
  },
  schoolLogo: async el => {
    const file = el.files[0]; el.value = '';
    if (!file || !Auth.can('school')) return;
    try { S().school.logo = await readLogo(file); commit('Logo sekolah disimpan'); } catch (e) { toast(e.message); }
  },
  import: async el => {
    const file = el.files[0]; if (!file) return;
    try {
      const data = migrate(JSON.parse(await file.text()));
      if (!Array.isArray(data.teachers) || !Array.isArray(data.periods)) throw new Error('format');
      if (!confirm('Ganti data semasa dengan fail sandaran ini?')) return;
      Store.s = data; Engine.reconcile(Store.s); commit('Sandaran diimport');
    } catch { toast('Fail tidak sah.'); }
  },
};
const SUBMIT = {
  entity: saveEntity,
  absence: saveAbsence,
  settings: saveSettings,
  bulk: form => {
    const s = S(); let n = 0;
    for (const line of form.elements.txt.value.split('\n')) {
      const [name, short, dept] = line.split(/\t|,/).map(x => (x || '').trim());
      if (!name) continue;
      s.teachers.push({ id: uid('t'), name, short: short || name.split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase(), dept: dept || '', role: '', ...structuredClone(DEFS.teachers.defaults), noRelief: false });
      n++;
    }
    closeModal(); commit(`${n} guru ditambah`);
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && ACT[el.dataset.act]) { e.preventDefault(); ACT[el.dataset.act](el, e); }
});
document.addEventListener('change', e => { const el = e.target.closest('[data-chg]'); if (el && CHG[el.dataset.chg]) CHG[el.dataset.chg](el, e); });
document.addEventListener('submit', e => { const f = e.target.closest('[data-form]'); if (f && SUBMIT[f.dataset.form]) { e.preventDefault(); SUBMIT[f.dataset.form](f, e.submitter); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
window.addEventListener('hashchange', () => { const p = location.hash.slice(1); if (PAGES[p]) { UI.page = p; render(); window.scrollTo(0, 0); } });

/* Start-up lives in js/app.js (after the auth and RPH pages are loaded). */
