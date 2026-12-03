'use strict';
/* ==========================================================
   Teacher page (read-only). Opens a snapshot from the link hash,
   teacher picks their name once (remembered on the phone), then
   sees today's duties, the week, relief duties and class timetables.
   ========================================================== */
const G = { s: null, me: null, tab: 'today', date: nextSchoolDay(todayISO()), cls: '' };
const ME_KEY = 'jp-guru-me';
const $ = q => document.querySelector(q);
const initials = n => n.split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();

function fail(msg) { $('#gMain').innerHTML = `<div class="card empty">${ic('alert')} ${esc(msg)}</div>`; }

async function boot() {
  const m = location.hash.match(/[#&]d=([^&]+)/);
  if (!m) return fail('Pautan tidak lengkap. Minta pautan terkini daripada penyelaras jadual.');
  try { G.s = await Share.decode(m[1]); }
  catch (e) { console.warn(e); return fail('Pautan rosak atau terpotong. Pastikan seluruh pautan disalin, atau minta pautan baharu.'); }
  // Remember by name, not index: indexes can change between links.
  const saved = localStorage.getItem(ME_KEY);
  G.me = G.s.teachers.find(t => t.name === saved) || null;
  const at = new Date(G.s.at);
  $('#gSchool').textContent = G.s.school.name;
  $('#gAt').textContent = `Dikemas kini ${at.toLocaleDateString('ms-MY')} ${at.toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' })}`;
  document.title = `Jadual Guru · ${G.s.school.name}`;
  G.cls = G.s.classes[0]?.id || '';
  render();
}

function render() {
  if (!G.me) return renderPick();
  const s = G.s, tabs = [['today', 'Harian'], ['week', 'Minggu'], ['relief', 'Relief'], ['class', 'Kelas']];
  const old = Date.now() - s.at > 7 * 864e5;
  $('#gMain').innerHTML = `
    ${old ? '<div class="notice">Pautan ini lebih seminggu. Minta pautan terkini jika ada perubahan.</div>' : ''}
    ${newReliefAlert()}
    <div class="g-me"><span class="av">${esc(initials(G.me.name))}</span><div style="flex:1"><b>${esc(G.me.name)}</b><small>${myLoad()} waktu mengajar seminggu</small></div><button class="sm" data-g="change">Tukar nama</button></div>
    <nav class="g-tabs">${tabs.map(([k, l]) => `<a class="${G.tab === k ? 'on' : ''}" data-g="tab" data-tab="${k}">${l}</a>`).join('')}</nav>
    ${G.tab === 'today' ? dayView() : G.tab === 'week' ? `<div class="card tt-wrap" style="padding:8px">${weekGrid(l => l.teacherIds.includes(G.me.id), 'teacher')}</div>` : G.tab === 'relief' ? reliefView() : classView()}
    <div class="g-foot">Paparan baca sahaja. Sebarang perubahan dibuat oleh penyelaras jadual.</div>`;
}

function renderPick() {
  const list = [...G.s.teachers].sort((a, b) => a.name.localeCompare(b.name));
  $('#gMain').innerHTML = `<div class="card"><h2>Siapa anda?</h2><p class="mute" style="margin-top:-4px">Pilih nama sekali sahaja. Telefon ini akan mengingatinya.</p>
    <input id="gSearch" placeholder="Cari nama…" style="width:100%;margin-bottom:10px">
    <div class="g-pick">${list.map(t => `<button data-g="pick" data-id="${t.id}" data-name="${esc(t.name.toLowerCase())}">${esc(t.name)} <small>${esc(t.short)}</small></button>`).join('')}</div></div>`;
  $('#gSearch').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll('.g-pick button').forEach(b => (b.hidden = q && !b.dataset.name.includes(q)));
  });
}

const myLoad = () => G.s.lessons.filter(l => l.teacherIds.includes(G.me.id)).reduce((a, l) => a + G.s.placements.filter(p => p.lessonId === l.id).reduce((x, p) => x + p.len, 0), 0);
const reliefKey = r => `${r.date}|${r.periods.join('+')}|${r.classIds.join('+')}`;
const myReliefs = () => G.s.reliefs.filter(r => r.reliefTeacherId === G.me.id && r.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date) || a.periods[0] - b.periods[0]);
const seenKey = () => `jp-guru-seen|${G.s.school.name}|${G.me.name}`;

function newReliefAlert() {
  const seen = new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]'));
  const fresh = myReliefs().filter(r => !seen.has(reliefKey(r)));
  if (!fresh.length) return '';
  return `<div class="g-alert">${ic('bell')}<span><b>${fresh.length} tugas relief baharu</b><br><small>${fresh.map(r => `${fmtDate(r.date)}, waktu ${r.periods.map(p => G.s.periods[p]?.label).join('–')}`).join(' · ')}</small></span>
    <button class="sm pri" data-g="seen">Lihat</button></div>`;
}

function periodWhat(date, i) {
  const s = G.s, d = dayIndex(date), L = byId(s.lessons), Sb = byId(s.subjects), R = byId(s.rooms), T = byId(s.teachers);
  const rel = s.reliefs.find(r => r.date === date && r.reliefTeacherId === G.me.id && r.periods.includes(i));
  if (rel) return { cls: 'relief', html: `<span class="g-badge">RELIEF</span><b>${esc(Sb[rel.subjectId]?.short || '')} ${esc(classNames(s, rel.classIds))}</b><br><small>Ganti ${esc(T[rel.absentTeacherId]?.name || '?')}</small>` };
  const pl = s.placements.find(p => p.day === d && i >= p.start && i < p.start + p.len && L[p.lessonId]?.teacherIds.includes(G.me.id));
  if (!pl) return { cls: 'free', html: 'Tiada kelas' };
  const l = L[pl.lessonId], sb = Sb[l.subjectId];
  const cover = s.reliefs.find(r => r.date === date && r.absentTeacherId === G.me.id && r.periods.includes(i));
  const coverTxt = cover ? `<br><small>Anda tidak hadir · diganti ${cover.reliefTeacherId ? esc(T[cover.reliefTeacherId]?.name) : 'gabung ' + esc(classNames(s, [cover.mergeClassId]))}</small>` : '';
  return { cls: cover ? 'covered' : '', html: `<span class="dot" style="background:${sb?.color}"></span><b>${esc(sb?.short)} ${esc(classNames(s, l.classIds))}</b>${R[l.roomId] ? ` <small>· ${esc(R[l.roomId].name)}</small>` : ''}${coverTxt}` };
}

function dayNav() {
  return `<div class="g-day"><button data-g="shift" data-n="-1">‹</button><b>${fmtDate(G.date)}</b><button data-g="shift" data-n="1">›</button><button class="sm" data-g="today">Hari ini</button></div>`;
}

function dayView() {
  const s = G.s;
  if (dayIndex(G.date) < 0) return dayNav() + '<div class="card empty">Hujung minggu.</div>';
  const rows = s.periods.map((p, i) => {
    if (p.type === 'break') return `<div class="g-row brk"><span>${esc(p.start)}</span><span>${ic('coffee')} ${esc(p.label)}</span></div>`;
    const w = periodWhat(G.date, i);
    return `<div class="g-row ${w.cls}"><div class="tm"><b>${esc(p.label)}</b>${esc(p.start)}–${esc(p.end)}</div><div class="what">${w.html}</div></div>`;
  }).join('');
  return dayNav() + `<div class="g-list">${rows}</div>`;
}

function weekGrid(match, mode) {
  const s = G.s, L = byId(s.lessons), Sb = byId(s.subjects), R = byId(s.rooms);
  const pls = s.placements.filter(p => L[p.lessonId] && match(L[p.lessonId]));
  const ws = weekStart(nextSchoolDay(todayISO()));
  const rel = mode === 'teacher' ? s.reliefs.filter(r => r.reliefTeacherId === G.me.id && weekStart(r.date) === ws) : [];
  let h = `<table class="gw"><colgroup><col style="width:44px">${s.periods.map(p => p.type === 'break' ? '<col class="b">' : '<col>').join('')}</colgroup>
    <tr><th></th>${s.periods.map(p => p.type === 'break' ? '<th></th>' : `<th>${esc(p.label)}</th>`).join('')}</tr>`;
  for (let d = 0; d < DAYS.length; d++) {
    h += `<tr><th class="d">${DAYS[d].slice(0, 3)}</th>`;
    let i = 0;
    while (i < s.periods.length) {
      if (s.periods[i].type === 'break') { h += '<td class="b"></td>'; i++; continue; }
      const r = rel.find(x => dayIndex(x.date) === d && x.periods[0] === i);
      if (r) { h += `<td class="rl" colspan="${r.periods.length}"><b>RELIEF</b>${esc(Sb[r.subjectId]?.short || '')} ${esc(classNames(s, r.classIds))}</td>`; i += r.periods.length; continue; }
      const pl = pls.find(p => p.day === d && p.start === i);
      if (pl) {
        const l = L[pl.lessonId], sb = Sb[l.subjectId];
        const sub = mode === 'class' ? teacherNames(s, l.teacherIds, true) : classNames(s, l.classIds);
        h += `<td class="on" colspan="${pl.len}" style="background:${sb?.color}" title="${esc(sb?.name)}${R[l.roomId] ? ' · ' + esc(R[l.roomId].name) : ''}"><b>${esc(sb?.short)}</b>${esc(sub)}</td>`;
        i += pl.len;
      } else { h += '<td></td>'; i++; }
    }
    h += '</tr>';
  }
  return h + `</table>${mode === 'teacher' ? '<p class="why" style="margin:6px 2px 0">Petak hijau = tugas relief minggu ini.</p>' : ''}`;
}

function reliefView() {
  const s = G.s, T = byId(s.teachers), Sb = byId(s.subjects), C = byId(s.classes);
  const mine = myReliefs();
  const all = s.reliefs.filter(r => r.date === G.date).sort((a, b) => a.periods[0] - b.periods[0]);
  const pt = r => r.periods.map(p => s.periods[p]?.label).join('–');
  return `<div class="card"><h2>Tugas relief saya</h2>
    ${mine.length ? `<div class="g-list">${mine.map(r => `<div class="g-row relief"><div class="tm"><b>${pt(r)}</b>${esc(s.periods[r.periods[0]]?.start)}</div>
      <div class="what"><b>${esc(Sb[r.subjectId]?.short || '')} ${esc(classNames(s, r.classIds))}</b><br><small>${fmtDate(r.date)} · ganti ${esc(T[r.absentTeacherId]?.name || '?')}</small></div></div>`).join('')}</div>`
      : '<div class="empty">Tiada tugas relief akan datang.</div>'}</div>
    <div class="card">${dayNav()}<h2>Semua relief sekolah</h2>
    ${all.length ? `<table class="t">${all.map(r => `<tr><td><b>${pt(r)}</b></td><td>${esc(classNames(s, r.classIds))}<br><small>${esc(Sb[r.subjectId]?.short || '')}</small></td>
      <td>${r.reliefTeacherId ? esc(T[r.reliefTeacherId]?.name) : `Gabung dengan ${esc(C[r.mergeClassId]?.name || '?')}`}${r.reliefTeacherId === G.me.id ? ' <span class="tag acc">Anda</span>' : ''}</td></tr>`).join('')}</table>`
      : '<div class="empty">Tiada relief pada tarikh ini.</div>'}</div>`;
}

function classView() {
  const s = G.s;
  return `<div class="card" style="padding:10px"><select data-g="cls" style="width:100%;margin-bottom:10px">${s.classes.map(c => `<option value="${c.id}" ${c.id === G.cls ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
    <div class="tt-wrap">${weekGrid(l => l.classIds.includes(G.cls), 'class')}</div></div>`;
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-g]'); if (!el) return;
  const a = el.dataset.g;
  if (a === 'pick') { G.me = G.s.teachers.find(t => t.id === el.dataset.id); localStorage.setItem(ME_KEY, G.me.name); G.tab = 'today'; }
  else if (a === 'change') { G.me = null; localStorage.removeItem(ME_KEY); }
  else if (a === 'tab') G.tab = el.dataset.tab;
  else if (a === 'shift') { const n = +el.dataset.n; G.date = nextSchoolDay(addDays(G.date, n), n); }
  else if (a === 'today') G.date = nextSchoolDay(todayISO());
  else if (a === 'seen') {
    const seen = new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]'));
    myReliefs().forEach(r => seen.add(reliefKey(r)));
    localStorage.setItem(seenKey(), JSON.stringify([...seen]));
    G.tab = 'relief';
  } else return;
  render();
  window.scrollTo(0, 0);
});
document.addEventListener('change', e => { if (e.target.dataset.g === 'cls') { G.cls = e.target.value; render(); } });
window.addEventListener('hashchange', boot);
boot();
