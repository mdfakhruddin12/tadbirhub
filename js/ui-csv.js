'use strict';
/* ==========================================================
   Data sekolah: CSV templates and CSV import.
   - "Templat CSV" downloads the current tab's columns, filled with the
     school's current data (or example rows when the tab is empty).
   - "Import CSV" matches rows by name: new names are added, existing ones
     updated. Empty cells leave existing values unchanged.
   - References use names / short codes, never internal ids:
     teacher subjects = subject short codes, lesson classes / teachers = names,
     several values separated by ";".
   - A preview lists additions, updates and row errors before anything is saved.
   ========================================================== */
const CSVIO = (() => {
  const norm = v => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const hkey = h => norm(h).replace(/\(.*?\)|\*/g, '').replace(/[^a-z0-9]/g, '');
  /** Ya / Tidak cell: true, false, or undefined when empty or unclear. */
  const bool = v => { const t = norm(v); if (/^(ya|y|yes|1|true|x|✓|✔)$/.test(t)) return true; if (/^(tidak|t|no|n|0|false)$/.test(t)) return false; return undefined; };
  const yn = b => (b ? 'Ya' : '');
  const initials = name => String(name).split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase();
  const COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777', '#4f46e5', '#0f766e'];

  const SPEC = {
    teachers: {
      file: 'guru', cols: [['name', 'Nama*'], ['short', 'Singkatan'], ['dept', 'Panitia'], ['role', 'Jawatan'], ['maxPerDay', 'Had sehari'], ['maxPerWeek', 'Had seminggu'],
        ['subjects', 'Subjek (singkatan)'], ['noRelief', 'Tiada relief (Ya/Tidak)'], ['ppki', 'Guru PPKI (Ya/Tidak)']],
      example: [['Aminah binti Yusof', 'AMY', 'Bahasa', '', '7', '30', 'BM;SEJ', '', ''], ['Rahman bin Ali', 'RAH', 'Sains & Matematik', 'GPK Pentadbiran', '5', '20', 'MT', 'Ya', '']],
    },
    classes: {
      file: 'kelas', cols: [['name', 'Nama*'], ['level', 'Tingkatan / Tahun'], ['homeroom', 'Guru kelas (nama atau singkatan)'], ['ppki', 'Kelas PPKI (Ya/Tidak)']],
      example: [['1 Amanah', '1', 'AMY', ''], ['2 Bestari', '2', 'Rahman bin Ali', '']],
    },
    subjects: {
      file: 'subjek', cols: [['name', 'Nama*'], ['short', 'Singkatan*'], ['color', 'Warna (#rrggbb)'], ['heavy', 'Subjek berat (Ya/Tidak)']],
      example: [['Bahasa Melayu', 'BM', '#2563eb', ''], ['Matematik', 'MT', '#16a34a', 'Ya'], ['Sejarah', 'SEJ', '', '']],
    },
    rooms: {
      file: 'bilik', cols: [['name', 'Nama*'], ['type', 'Jenis']],
      example: [['Makmal Sains 1', 'Makmal'], ['Bilik Komputer', 'ICT']],
    },
    lessons: {
      file: 'pelajaran', cols: [['subject', 'Subjek* (singkatan atau nama)'], ['classes', 'Kelas*'], ['teachers', 'Guru* (nama atau singkatan)'],
        ['perWeek', 'Waktu seminggu*'], ['doubles', 'Waktu berganda'], ['room', 'Bilik']],
      example: [['BM', '1 Amanah', 'AMY', '6', '1', ''], ['MT', '1 Amanah;2 Bestari', 'RAH', '5', '2', '']],
    },
    periods: {
      file: 'waktu', cols: [['label', 'Label*'], ['start', 'Mula* (HH:MM)'], ['end', 'Tamat* (HH:MM)'], ['type', 'Jenis (Pelajaran/Rehat)']],
      example: [['1', '07:30', '08:00', 'Pelajaran'], ['Rehat', '10:00', '10:20', 'Rehat']],
    },
  };

  /* ---------- export (template) ---------- */
  function currentRows(kind, s) {
    const Sb = byId(s.subjects), T = byId(s.teachers), C = byId(s.classes), R = byId(s.rooms);
    const tName = id => T[id]?.name || '';
    switch (kind) {
      case 'teachers': return sortByName(s.teachers).map(t => [t.name, t.short, t.dept, t.role, t.maxPerDay ?? '', t.maxPerWeek ?? '',
        (t.subjectIds || []).map(id => Sb[id]?.short).filter(Boolean).join(';'), yn(t.noRelief), yn(t.ppki)]);
      case 'classes': return s.classes.map(c => [c.name, c.level ?? '', tName(c.homeroomId), yn(c.ppki)]);
      case 'subjects': return s.subjects.map(x => [x.name, x.short, x.color || '', yn(x.heavy)]);
      case 'rooms': return s.rooms.map(r => [r.name, r.type || '']);
      case 'lessons': return s.lessons.map(l => [Sb[l.subjectId]?.short || '', l.classIds.map(id => C[id]?.name).filter(Boolean).join(';'),
        l.teacherIds.map(tName).filter(Boolean).join(';'), l.perWeek, l.doubles || 0, R[l.roomId]?.name || '']);
      case 'periods': return s.periods.map(p => [p.label, p.start, p.end, p.type === 'break' ? 'Rehat' : 'Pelajaran']);
    }
    return [];
  }
  function template(kind) {
    const sp = SPEC[kind], rows = currentRows(kind, S());
    const body = rows.length ? rows : sp.example;
    download(`templat-${sp.file}.csv`, '﻿' + [sp.cols.map(c => c[1]), ...body].map(r => r.map(csvCell).join(',')).join('\r\n'), 'text/csv');
    toast(rows.length ? 'Templat dimuat turun bersama data semasa.' : 'Templat dimuat turun dengan contoh. Gantikan baris contoh dengan data sekolah.');
  }

  /* ---------- parse ---------- */
  function parse(text) {
    text = String(text).replace(/^﻿/, '');
    const first = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ''); // ignore separators inside quoted headers
    const count = ch => first.split(ch).length - 1;
    const delim = ['\t', ';', ','].reduce((best, ch) => (count(ch) > count(best) ? ch : best), ',');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += ch;
      } else if (ch === '"' && cell === '') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    // values inside a cell are split by ";" (or "," when the file itself uses ";")
    return { rows: rows.filter(r => r.some(c => c.trim() !== '')), listSep: delim === ';' ? ',' : ';' };
  }
  /** Excel "CSV (comma delimited)" saves in the Windows code page, not UTF-8. */
  async function readText(file) {
    const buf = await file.arrayBuffer();
    const utf8 = new TextDecoder('utf-8').decode(buf);
    return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf8;
  }

  /* ---------- plan and apply on a working copy ---------- */
  function build(kind, text) {
    const sp = SPEC[kind], { rows, listSep } = parse(text);
    if (!rows.length) return { error: 'Fail kosong.' };
    const head = rows[0].map(hkey), idx = {};
    sp.cols.forEach(([k, label]) => { const i = head.indexOf(hkey(label)); if (i >= 0) idx[k] = i; });
    const required = sp.cols.filter(c => c[1].includes('*')).map(c => c[0]);
    const missing = required.filter(k => idx[k] === undefined);
    if (missing.length) {
      const labels = missing.map(k => sp.cols.find(c => c[0] === k)[1].replace(/\s*\(.*\)|\*/g, ''));
      return { error: `Lajur wajib tiada: ${labels.join(', ')}. Pastikan fail ini templat ${DEFS[kind].label.toLowerCase()} dan baris pertama ialah tajuk lajur.` };
    }
    const w = structuredClone(S()), out = { kind, w, add: 0, upd: 0, errors: [], warns: [], oldPeriods: null };
    const list = v => String(v || '').split(listSep).map(x => x.trim()).filter(Boolean);
    const find = (arr, v, ...props) => { const n = norm(v); return n ? arr.find(x => props.some(p => norm(x[p]) === n)) : null; };
    const num = (v, r, label) => {
      const t = String(v ?? '').trim(); if (t === '') return undefined;
      if (/^\d+$/.test(t)) return +t;
      out.warns.push(`Baris ${r}: ${label} "${t}" bukan nombor, diabaikan.`); return undefined;
    };
    const time = v => { const m = String(v || '').trim().match(/^(\d{1,2})[:.](\d{2})/); return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : null; };
    const upsert = (arr, existing, patch, fresh) => {
      if (existing) { for (const [k, v] of Object.entries(patch)) if (v !== undefined) existing[k] = v; out.upd++; }
      else { const o = fresh(); for (const [k, v] of Object.entries(patch)) if (v !== undefined) o[k] = v; arr.push(o); out.add++; }
    };
    if (kind === 'periods') out.oldPeriods = [...w.periods];

    rows.slice(1).forEach((cells, i) => {
      const r = i + 2, c = k => (idx[k] === undefined ? '' : String(cells[idx[k]] ?? '').trim());
      if (kind === 'teachers') {
        const name = c('name'); if (!name) return out.errors.push(`Baris ${r}: Nama kosong.`);
        let subjectIds;
        if (c('subjects')) {
          subjectIds = [];
          for (const v of list(c('subjects'))) { const x = find(w.subjects, v, 'short', 'name'); if (x) subjectIds.push(x.id); else out.warns.push(`Baris ${r}: subjek "${v}" tiada dalam Data sekolah, diabaikan.`); }
        }
        upsert(w.teachers, find(w.teachers, name, 'name'), {
          name, short: c('short') || undefined, dept: c('dept') || undefined, role: c('role') || undefined,
          maxPerDay: num(c('maxPerDay'), r, 'Had sehari'), maxPerWeek: num(c('maxPerWeek'), r, 'Had seminggu'),
          subjectIds, noRelief: bool(c('noRelief')), ppki: bool(c('ppki')),
        }, () => ({ id: uid('t'), name, short: initials(name), dept: '', role: '', noRelief: false, ...structuredClone(DEFS.teachers.defaults) }));
      } else if (kind === 'classes') {
        const name = c('name'); if (!name) return out.errors.push(`Baris ${r}: Nama kosong.`);
        let homeroomId;
        if (c('homeroom')) { const t = find(w.teachers, c('homeroom'), 'name', 'short'); if (t) homeroomId = t.id; else out.warns.push(`Baris ${r}: guru kelas "${c('homeroom')}" tiada dalam senarai guru, diabaikan.`); }
        upsert(w.classes, find(w.classes, name, 'name'), { name, level: num(c('level'), r, 'Tingkatan'), homeroomId, ppki: bool(c('ppki')) },
          () => ({ id: uid('c'), name, homeroomId: null, ...structuredClone(DEFS.classes.defaults) }));
      } else if (kind === 'subjects') {
        const name = c('name'); if (!name) return out.errors.push(`Baris ${r}: Nama kosong.`);
        const existing = find(w.subjects, name, 'name') || (c('short') && find(w.subjects, c('short'), 'short'));
        let color = c('color') || undefined;
        if (color && !/^#[0-9a-f]{6}$/i.test(color)) { out.warns.push(`Baris ${r}: warna "${color}" tidak sah, diabaikan.`); color = undefined; }
        upsert(w.subjects, existing, { name, short: c('short') || undefined, color, heavy: bool(c('heavy')) },
          () => ({ id: uid('s'), name, short: initials(name), color: COLORS[w.subjects.length % COLORS.length], heavy: false }));
      } else if (kind === 'rooms') {
        const name = c('name'); if (!name) return out.errors.push(`Baris ${r}: Nama kosong.`);
        upsert(w.rooms, find(w.rooms, name, 'name'), { name, type: c('type') || undefined }, () => ({ id: uid('r'), name, type: '' }));
      } else if (kind === 'lessons') {
        const subj = find(w.subjects, c('subject'), 'short', 'name');
        if (!subj) return out.errors.push(`Baris ${r}: subjek "${c('subject')}" tiada dalam Data sekolah.`);
        const classIds = [], teacherIds = [], bad = [];
        for (const v of list(c('classes'))) { const x = find(w.classes, v, 'name'); if (x) classIds.push(x.id); else bad.push(`kelas "${v}"`); }
        for (const v of list(c('teachers'))) { const x = find(w.teachers, v, 'name', 'short'); if (x) teacherIds.push(x.id); else bad.push(`guru "${v}"`); }
        if (bad.length) return out.errors.push(`Baris ${r}: ${bad.join(', ')} tiada dalam Data sekolah.`);
        if (!classIds.length || !teacherIds.length) return out.errors.push(`Baris ${r}: perlu sekurang-kurangnya satu kelas dan satu guru.`);
        const perWeek = num(c('perWeek'), r, 'Waktu seminggu');
        if (!perWeek) return out.errors.push(`Baris ${r}: Waktu seminggu mesti 1 atau lebih.`);
        let roomId;
        if (c('room')) { const x = find(w.rooms, c('room'), 'name'); if (x) roomId = x.id; else out.warns.push(`Baris ${r}: bilik "${c('room')}" tiada, diabaikan.`); }
        const keyOf = ids => [...ids].sort().join('|'), k = keyOf(classIds);
        const existing = w.lessons.find(l => l.subjectId === subj.id && keyOf(l.classIds) === k);
        const doubles = Math.min(num(c('doubles'), r, 'Waktu berganda') ?? existing?.doubles ?? 0, Math.floor(perWeek / 2));
        upsert(w.lessons, existing, { subjectId: subj.id, classIds, teacherIds, perWeek, doubles, roomId },
          () => ({ id: uid('l'), ...structuredClone(DEFS.lessons.defaults) }));
      } else if (kind === 'periods') {
        const label = c('label'), start = time(c('start')), end = time(c('end'));
        if (!label) return out.errors.push(`Baris ${r}: Label kosong.`);
        if (!start || !end) return out.errors.push(`Baris ${r}: masa mula / tamat mesti HH:MM.`);
        if (end <= start) return out.errors.push(`Baris ${r}: masa tamat mesti selepas masa mula.`);
        const t = norm(c('type')), type = t ? (/^(rehat|break)/.test(t) ? 'break' : 'lesson') : undefined;
        upsert(w.periods, find(w.periods, label, 'label'), { label, start, end, type }, () => ({ label, start, end, type: 'lesson' }));
      }
    });
    if (kind === 'periods') {
      w.periods.sort((a, b) => a.start.localeCompare(b.start));
      const map = out.oldPeriods.map(p => w.periods.indexOf(p));
      for (const p of w.placements) p.start = map[p.start] ?? -1;
      for (const a of w.absences) { if (a.from != null) a.from = map[a.from] ?? null; if (a.to != null) a.to = map[a.to] ?? null; }
      for (const rl of w.reliefs) rl.periods = rl.periods.map(p => map[p] ?? -1);
    }
    return out;
  }

  let pending = null;
  function preview(out) {
    if (out.error) { pending = null; return openModal(`<h2>Import CSV</h2><div class="notice bad">${esc(out.error)}</div>
      <div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" data-act="closeModal">Tutup</button></div>`); }
    pending = out;
    const label = DEFS[out.kind].label.toLowerCase(), msgs = [...out.errors.map(m => ['bad', m]), ...out.warns.map(m => ['warn', m])];
    const shown = msgs.slice(0, 30).map(([k, m]) => `<li class="${k}">${esc(m)}</li>`).join('');
    openModal(`<h2>Import CSV · ${esc(DEFS[out.kind].label)}</h2>
      <div class="row" style="gap:10px;margin:6px 0 12px">${stat(out.add, `${label} baru`)}${stat(out.upd, 'dikemas kini')}${stat(out.errors.length, 'baris ditolak')}</div>
      ${msgs.length ? `<ul class="csv-msgs">${shown}${msgs.length > 30 ? `<li class="mute">… dan ${msgs.length - 30} lagi</li>` : ''}</ul>` : '<div class="notice info">Tiada ralat.</div>'}
      ${out.kind === 'periods' ? '<div class="notice info">Waktu disusun semula ikut masa mula. Jadual sedia ada dipadankan dengan waktu baharu.</div>' : ''}
      <div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" data-act="closeModal">Batal</button>
        <button class="pri" type="button" data-act="csvApply" ${out.add + out.upd ? '' : 'disabled'}>Import ${out.add + out.upd} baris</button></div>`);
  }
  function apply() {
    if (!pending) return;
    const { w, add, upd } = pending; pending = null;
    Store.s = w;
    const dropped = Engine.reconcile(Store.s);
    closeModal();
    commit(`${add} ditambah, ${upd} dikemas kini.${dropped ? ` ${dropped} unit jadual dialih ke senarai belum diletak.` : ''}`);
  }
  async function importFile(kind, file) {
    if (!file) return;
    if (file.size > 2e6) return toast('Fail terlalu besar (had 2 MB).');
    try { preview(build(kind, await readText(file))); }
    catch (e) { preview({ error: 'Fail tidak dapat dibaca: ' + (e.message || e) }); }
  }

  return { template, importFile, apply, parse, build };
})();

Object.assign(ACT, {
  csvTemplate: () => CSVIO.template(UI.dataTab),
  csvApply: () => CSVIO.apply(),
});
Object.assign(CHG, {
  csvImport: el => { const f = el.files[0]; el.value = ''; CSVIO.importFile(UI.dataTab, f); },
});
