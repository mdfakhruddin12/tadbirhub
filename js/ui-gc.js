'use strict';
/* ==========================================================
   "Hantar ke Classroom (JPN)": UI for js/gclass.js.

   gcs record: { id, kind: 'rph'|'rpt', ref (week start | "subjectId|level"),
     teacherId, title, file{id,name,link}, courseId, courseName, workId, workTitle,
     state: 'disediakan'|'dihantar', verified, preparedAt, sentAt, by, sim }
   ========================================================== */
const gcCfg = () => S().settings.gc;
const gcOn = () => !!S() && gcCfg().mode !== 'off';
const gcBe = () => GC.backend(gcCfg());
const gcRec = (s, kind, ref, tid = null) => s.gcs.find(r => r.kind === kind && r.ref === ref && (kind === 'rpt' || r.teacherId === tid)) || null;
const gcWhen = ms => new Date(ms).toLocaleString('ms-MY', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function gcTag(rec, short) {
  if (!rec) return short ? '<span class="mute">—</span>' : '';
  if (rec.state === 'dihantar') return `<span class="tag ok" title="${esc(rec.workTitle || '')} · ${esc(rec.by || '')}${rec.verified ? ' · disahkan dengan Classroom' : ' · * ditanda manual, tidak disemak dengan Classroom'}">${ic('check')} ${short ? 'Dihantar' : 'Dihantar ke JPN'} ${gcWhen(rec.sentAt)}${rec.verified ? '' : ' *'}</span>`;
  return `<span class="tag warn" title="Fail sudah dibuat di Google Drive tetapi belum diserahkan">Fail disediakan</span>`;
}
function gcSendButton(kind, ref, tid = null) {
  if (!gcOn()) return '';
  const rec = gcRec(S(), kind, ref, tid);
  return `<button class="${rec?.state === 'dihantar' ? '' : 'pri'}" data-act="gcSend" data-kind="${kind}" data-ref="${esc(ref)}" data-tid="${tid || ''}">${ic('cap')} ${rec?.state === 'dihantar' ? 'Hantar semula ke Classroom' : 'Hantar ke Classroom (JPN)'}</button>${gcTag(rec)}`;
}

/* ---------- what is being sent ---------- */
function rptDoc(s, subjectId, level) {
  const r = rptFind(s, subjectId, level), sb = byId(s.subjects)[subjectId], lw = levelWord(Auth.me.school.type);
  const items = r ? [...r.items].sort((a, b) => a.week - b.week) : [];
  return `<!doctype html><html><head><meta charset="utf-8"><title>RPT ${esc(sb?.name)} ${lw} ${level}</title><style>body{font:12px Arial,sans-serif;padding:24px;color:#111}h1{font-size:18px;margin:0}table{border-collapse:collapse;width:100%;margin-top:14px}th,td{border:1px solid #bbb;padding:5px 7px;vertical-align:top;text-align:left}th{background:#f1f1f1}</style></head><body>
    <h1>${esc(s.school.name)}</h1><p>Rancangan Pengajaran Tahunan · <b>${esc(sb?.name)}</b> · ${lw} ${level} · Sesi bermula ${fmtDate(s.school.yearStart)}</p>
    <table><tr><th>Minggu</th><th>Tarikh</th>${RPT_FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}</tr>
    ${items.map(i => `<tr><td>${i.week}</td><td>${weekRange(i.week)}</td>${RPT_FIELDS.map(([k]) => `<td>${esc(i[k] || '').replace(/\n/g, '<br>')}</td>`).join('')}</tr>`).join('')}</table>
    <p style="color:#666;margin-top:16px">Dikemas kini ${r?.updatedAt ? new Date(r.updatedAt).toLocaleString('ms-MY') : '-'} · Disediakan oleh TadbirHub</p></body></html>`;
}
/** Title, document, short summary and any reason it cannot be sent yet. */
function gcPayload(kind, ref, tid) {
  const s = S(), cfg = gcCfg();
  if (kind === 'rph') {
    const t = byId(s.teachers)[tid], c = rphCounts(s, tid, ref), n = weekNo(s, ref);
    const statuses = cfg.needReview ? ['disemak'] : ['hantar', 'disemak'];
    const count = cfg.needReview ? c.disemak : c.done;
    const notReady = c.expected - count;
    return {
      title: `RPH Minggu ${n} - ${t?.name} - ${s.school.name}`, week: n,
      html: rphWeekDoc(s, tid, ref, { statuses }),
      summary: `<b>RPH ${weekLabel(ref)}</b><br>${count} daripada ${c.expected} RPH akan dimasukkan${cfg.needReview ? ' (hanya yang sudah disemak pentadbir)' : ''}.`,
      warn: count && notReady ? `${notReady} RPH lagi belum ${cfg.needReview ? 'disemak' : 'dihantar'}. Ia tidak dimasukkan dalam fail ini.` : '',
      block: count ? '' : cfg.needReview ? 'Belum ada RPH minggu ini yang disemak oleh pentadbir.' : 'Belum ada RPH minggu ini yang dihantar.',
      match: w => new RegExp(`\\b(minggu|m)\\s*0*${n}\\b`, 'i').test(w.title) && /rph/i.test(w.title),
      fixed: cfg.rphWorkId,
    };
  }
  const [subjectId, lv] = ref.split('|'), r = rptFind(s, subjectId, +lv), sb = byId(s.subjects)[subjectId], lw = levelWord(Auth.me.school.type);
  const filled = (r?.items || []).filter(i => RPT_FIELDS.some(([k]) => i[k])).length;
  return {
    title: `RPT ${sb?.name} ${lw} ${lv} - ${s.school.name}`, week: weekNo(s, UI.date),
    html: rptDoc(s, subjectId, +lv),
    summary: `<b>RPT ${esc(sb?.name)} · ${lw} ${lv}</b><br>${filled} minggu sudah diisi daripada ${r?.items.length || 0}.`,
    warn: '', block: filled ? '' : 'RPT ini masih kosong.',
    match: w => /rpt/i.test(w.title), fixed: cfg.rptWorkId,
  };
}

/* ---------- the send window ---------- */
function gcSend(kind, ref, tid) {
  const cfg = gcCfg();
  if (cfg.mode === 'google' && !cfg.clientId) return toast('Pentadbir perlu masukkan Client ID Google dalam Tetapan dahulu.');
  gcBe().preload();
  UI.gc = { kind, ref, tid: tid || null, step: 1, busy: '', err: '' };
  const rec = gcRec(S(), kind, ref, tid || null);
  if (rec?.state === 'disediakan' && rec.file) Object.assign(UI.gc, { step: 2, file: rec.file, courseId: rec.courseId, workId: rec.workId, resume: true });
  gcRender();
  if (UI.gc.resume) gcLoadWorks(true);
}
function gcRender() {
  const g = UI.gc; if (!g) return;
  const cfg = gcCfg(), p = gcPayload(g.kind, g.ref, g.tid), sim = cfg.mode === 'sim';
  const rec = gcRec(S(), g.kind, g.ref, g.tid);
  const busy = g.busy ? `<div class="notice info">${ic('clock')} ${esc(g.busy)}</div>` : '';
  const err = g.err ? `<div class="notice">${esc(g.err)}</div>` : '';
  const steps = ['Sediakan fail', 'Serahkan di Classroom', 'Selesai'];
  const head = `<h2 style="margin:0 0 4px">Hantar ke Google Classroom</h2>
    <div class="mute" style="margin-bottom:12px">${cfg.courseName ? `Kelas: <b>${esc(cfg.courseName)}</b>` : 'Kelas JPN belum ditetapkan. Anda akan memilihnya selepas log masuk.'}</div>
    ${sim ? '<div class="notice info" style="margin-bottom:10px">Mod simulasi: tiada data dihantar ke Google. Pentadbir boleh tukar kepada Google sebenar dalam Tetapan.</div>' : ''}
    <div class="gc-steps">${steps.map((l, i) => `<span class="${g.step === i + 1 ? 'on' : g.step > i + 1 ? 'done' : ''}"><i>${g.step > i + 1 ? ic('check') : i + 1}</i>${l}</span>`).join('')}</div>`;
  let body = '';
  if (g.step === 1) {
    body = `<div class="gc-box">${p.summary}<div class="mute" style="margin-top:6px">Format: ${cfg.format === 'pdf' ? 'PDF' : 'Google Docs'} · disimpan dalam Google Drive anda</div></div>
      ${p.warn ? `<div class="notice">${esc(p.warn)}</div>` : ''}${p.block ? `<div class="notice">${esc(p.block)}</div>` : ''}
      ${rec?.state === 'dihantar' ? `<div class="notice info">Sudah dihantar ke "${esc(rec.workTitle)}" pada ${gcWhen(rec.sentAt)}. Anda boleh sediakan fail baharu dan serahkan semula.</div>` : ''}
      <div class="row" style="justify-content:flex-end;margin-top:14px"><button data-act="closeModal">Batal</button>
      <button class="pri" data-act="gcPrepare" ${p.block || g.busy ? 'disabled' : ''}>${sim ? 'Sediakan fail (simulasi)' : 'Log masuk Google & sediakan fail'}</button></div>`;
  } else if (g.step === 2) {
    const works = g.works || [], work = works.find(w => w.id === g.workId);
    const fileName = g.file?.name || p.title;
    body = `<div class="gc-box"><b>${ic('check')} Fail sudah ada dalam Google Drive anda</b><br><a href="${esc(g.file?.link || '#')}" target="_blank" rel="noopener">${esc(fileName)} ↗</a></div>
      ${!cfg.courseId ? `<label class="f"><span>Kelas Classroom</span><select data-chg="gcCourse"><option value="">Pilih kelas…</option>${(g.courses || []).map(c => opt(c.id, c.name + (c.section ? ' · ' + c.section : ''), c.id === g.courseId)).join('')}</select></label>` : ''}
      <label class="f" style="margin-top:10px"><span>Tugasan</span><select data-chg="gcWork" ${works.length ? '' : 'disabled'}><option value="">${g.courseId ? (works.length ? 'Pilih tugasan…' : 'Tiada tugasan dalam kelas ini') : '—'}</option>${works.map(w => opt(w.id, w.title + (w.due ? ` (tarikh akhir ${w.due})` : ''), w.id === g.workId)).join('')}</select></label>
      ${work && g.suggested === work.id ? '<div class="why" style="margin-top:4px">Dipilih automatik berdasarkan nama tugasan.</div>' : ''}
      <ol class="gc-howto"><li>Tekan <b>Buka tugasan</b>. Classroom dibuka dalam tab baharu.</li><li>Tekan <b>+ Tambah atau buat</b> → <b>Google Drive</b>, kemudian pilih fail <b>${esc(fileName)}</b>.</li><li>Tekan <b>Serahkan</b>.</li><li>Kembali ke sini dan tekan <b>Semak penyerahan</b>.</li></ol>
      ${g.simOpen && work ? `<div class="gc-sim"><div class="mute" style="font-size:12px">Google Classroom (simulasi)</div><b>${esc(work.title)}</b><div class="row" style="margin-top:8px">${g.sub?.state === 'TURNED_IN' ? '<span class="tag ok">Diserahkan</span><button class="sm" data-act="gcSimUndo">Batal serahan</button>' : `<span class="tag">${ic('file')} ${esc(fileName)}</span><button class="sm pri" data-act="gcSimTurnIn">Serahkan</button>`}</div></div>` : ''}
      ${g.sub ? `<div class="notice ${g.sub.state === 'TURNED_IN' ? 'info' : ''}">Status di Classroom: <b>${esc(g.sub.label)}</b>${g.sub.state === 'TURNED_IN' && !g.sub.fileIds.includes(g.file?.id) ? '. Fail dari TadbirHub tidak dijumpai dalam serahan ini. Pastikan anda melampirkan fail yang betul.' : ''}</div>` : ''}
      <div class="row" style="justify-content:space-between;margin-top:14px">
        <button class="sm" data-act="gcManual" ${work ? '' : 'disabled'} title="Guna jika semakan automatik tidak berfungsi">Tandakan sudah diserahkan</button>
        <div class="row"><button data-act="gcOpenWork" ${work && !g.busy ? '' : 'disabled'}>Buka tugasan ↗</button><button class="pri" data-act="gcCheck" ${work && !g.busy ? '' : 'disabled'}>Semak penyerahan</button></div></div>`;
  } else {
    body = `<div class="gc-done"><div class="gc-tick">${ic('check')}</div><h3>Dihantar ke JPN</h3><p class="mute">"${esc(rec?.workTitle || '')}" · ${rec ? gcWhen(rec.sentAt) : ''}${rec && !rec.verified ? '<br>Ditanda secara manual (tidak disemak dengan Classroom).' : ''}</p>
      <p class="mute">Pentadbir boleh melihat status ini dalam Laporan RPH.</p></div>
      <div class="row" style="justify-content:flex-end"><button class="pri" data-act="closeModal">Tutup</button></div>`;
  }
  openModal(head + busy + err + body);
}
async function gcRun(label, fn) {
  const g = UI.gc; g.busy = label; g.err = ''; gcRender();
  try { await fn(); } catch (e) { g.err = e.message || String(e); }
  g.busy = ''; if (UI.gc === g && !$('#modal').hidden) gcRender();
}
function gcSaveRec(patch) {
  const s = S(), g = UI.gc;
  let rec = gcRec(s, g.kind, g.ref, g.tid);
  if (!rec) { rec = { id: uid('gcs'), kind: g.kind, ref: g.ref, teacherId: g.tid }; s.gcs.push(rec); }
  Object.assign(rec, patch, { by: Auth.me.user.name, sim: gcCfg().mode === 'sim' });
  Store.save();
  return rec;
}
async function gcLoadWorks(keep) {
  const g = UI.gc, cfg = gcCfg(), be = gcBe(), p = gcPayload(g.kind, g.ref, g.tid);
  if (!g.courseId) g.courseId = cfg.courseId;
  if (!g.courseId) { g.courses = await be.courses(cfg); if (g.courses.length === 1) g.courseId = g.courses[0].id; }
  if (!g.courseId) return;
  g.works = await be.works(cfg, g.courseId, { week: p.week });
  const pick = (p.fixed && g.works.find(w => w.id === p.fixed)) || g.works.find(p.match);
  g.suggested = pick?.id || '';
  if (!keep || !g.works.some(w => w.id === g.workId)) g.workId = g.suggested;
}

/* ---------- Tetapan card ---------- */
function gcSettingsCard() {
  const cfg = gcCfg(), edit = Auth.can('report'), dis = edit ? '' : 'disabled', be = gcBe();
  const signed = be && be.signedIn(cfg);
  const work = (k, label) => `<div class="gc-pick"><span>${label}</span><b>${esc(cfg[k + 'WorkTitle'] || (k === 'rph' ? 'Guru pilih setiap minggu (dicadangkan ikut nombor minggu)' : 'Guru pilih semasa menghantar'))}</b>
    ${edit && cfg.mode !== 'off' ? `<button type="button" class="sm" data-act="gcPickWork" data-k="${k}" ${cfg.courseId ? '' : 'disabled'}>Pilih tugasan tetap</button>${cfg[k + 'WorkId'] ? `<button type="button" class="sm" data-act="gcClearWork" data-k="${k}">Kosongkan</button>` : ''}` : ''}</div>`;
  return `<div class="card" id="gcCard"><div class="row"><h2 style="margin:0">Google Classroom (penghantaran ke JPN)</h2><span class="spacer"></span>${cfg.mode === 'google' ? (signed ? '<span class="tag ok">Log masuk Google</span> <button class="sm" data-act="gcSignOut">Log keluar Google</button>' : '<span class="tag">Belum log masuk Google</span>') : ''}</div>
    <p class="mute" style="margin:6px 0 12px">Guru menekan <b>Hantar ke Classroom</b> pada halaman RPH atau RPT. Laman ini menyediakan fail dalam Google Drive guru, membuka tugasan JPN, dan menyemak bahawa ia sudah diserahkan.${edit ? '' : ' Hanya pentadbir boleh mengubah tetapan ini.'}</p>
    <form data-form="gcSettings"><div class="form">
      <label class="f"><span>Sambungan</span><select name="mode" ${dis}>${[['off', 'Tidak aktif'], ['sim', 'Simulasi (cuba tanpa Google)'], ['google', 'Google Classroom sebenar']].map(([v, l]) => opt(v, l, cfg.mode === v)).join('')}</select></label>
      <label class="f"><span>Format fail</span><select name="format" ${dis}>${opt('pdf', 'PDF', cfg.format === 'pdf')}${opt('doc', 'Google Docs', cfg.format === 'doc')}</select></label>
      <label class="f" style="grid-column:1/-1"><span>OAuth Client ID (Google Cloud)</span><input name="clientId" value="${esc(cfg.clientId)}" placeholder="123456789-abc.apps.googleusercontent.com" ${dis}></label>
      <label class="f"><span>ID kelas Classroom</span><input name="courseId" value="${esc(cfg.courseId)}" placeholder="Kosong = guru pilih sendiri" ${dis}></label>
      <label class="f"><span>Nama kelas</span><input name="courseName" value="${esc(cfg.courseName)}" ${dis}></label>
      <label class="chk" style="grid-column:1/-1"><input type="checkbox" name="needReview" ${cfg.needReview ? 'checked' : ''} ${dis}> Hanya RPH yang sudah <b>disemak</b> pentadbir boleh dihantar ke JPN</label>
    </div>
    ${work('rph', 'Tugasan RPH')}${work('rpt', 'Tugasan RPT')}
    ${edit ? `<div class="row" style="margin-top:14px"><button class="pri" type="submit">Simpan tetapan Classroom</button>${cfg.mode !== 'off' ? '<button type="button" data-act="gcPickCourse">Pilih kelas dari Classroom</button>' : ''}<span class="spacer"></span><a href="docs/google-classroom.md" target="_blank" rel="noopener">Panduan sediakan Google Cloud ↗</a></div>` : ''}
    </form></div>`;
}
{
  const base = PAGES.settings;
  PAGES.settings = () => base().replace('<div class="card"><h2>Data</h2>', gcSettingsCard() + '<div class="card"><h2>Data</h2>');
}
function gcPickList(title, items, act, extra = '') {
  openModal(`<h2>${title}</h2>${items.length ? `<div class="gc-list">${items.map(i => `<button data-act="${act}" data-id="${esc(i.id)}" data-name="${esc(i.name || i.title)}" ${extra}><b>${esc(i.name || i.title)}</b>${i.section || i.due ? `<small>${esc(i.section || 'Tarikh akhir ' + i.due)}</small>` : ''}</button>`).join('')}</div>` : '<div class="empty">Tiada apa-apa dijumpai untuk akaun Google ini.</div>'}
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button data-act="closeModal">Tutup</button></div>`);
}
async function gcAdmin(fn) {
  if (!Auth.can('report')) return toast('Hanya pentadbir boleh mengubah tetapan ini.');
  const cfg = gcCfg(), be = gcBe();
  if (!be) return toast('Pilih Simulasi atau Google, kemudian simpan dahulu.');
  if (cfg.mode === 'google' && !cfg.clientId) return toast('Masukkan dan simpan Client ID dahulu.');
  try { await be.signIn(cfg); await fn(cfg, be); } catch (e) { toast(e.message || String(e)); }
}

/* ---------- events ---------- */
Object.assign(ACT, {
  gcSend: el => gcSend(el.dataset.kind, el.dataset.ref, el.dataset.tid),
  gcPrepare: () => gcRun('Menyediakan fail…', async () => {
    const g = UI.gc, cfg = gcCfg(), be = gcBe(), p = gcPayload(g.kind, g.ref, g.tid);
    if (p.block) throw new Error(p.block);
    await be.signIn(cfg); // first, while the click still counts as a user action (popup)
    g.busy = 'Memuat naik ke Google Drive…'; gcRender();
    g.file = await be.upload(cfg, p.title, p.html, cfg.format);
    g.busy = 'Mencari tugasan di Classroom…'; gcRender();
    await gcLoadWorks(false);
    g.step = 2; g.sub = null;
    gcSaveRec({ title: p.title, file: g.file, courseId: g.courseId || '', state: 'disediakan', preparedAt: Date.now(), verified: false });
  }),
  gcOpenWork: () => {
    const g = UI.gc, cfg = gcCfg(), work = g.works?.find(w => w.id === g.workId);
    if (!work) return;
    if (cfg.mode === 'sim') { g.simOpen = true; return gcRender(); }
    const w = window.open('about:blank', '_blank'); // open now so the popup is not blocked
    gcRun('Membuka tugasan…', async () => {
      let link = work.link;
      try { const sub = await gcBe().submission(cfg, g.courseId, g.workId); link = sub.link || link; g.sub = sub; } catch { /* fall back to the assignment page */ }
      if (w) w.location = link; else window.open(link, '_blank');
    });
  },
  gcCheck: () => gcRun('Menyemak penyerahan di Classroom…', async () => {
    const g = UI.gc, cfg = gcCfg(), works = g.works || [], work = works.find(w => w.id === g.workId);
    g.sub = await gcBe().submission(cfg, g.courseId, g.workId);
    if (g.sub.state !== 'TURNED_IN') return;
    gcSaveRec({ state: 'dihantar', sentAt: Date.now(), verified: g.sub.fileIds.includes(g.file?.id), courseId: g.courseId, courseName: cfg.courseName || g.courses?.find(c => c.id === g.courseId)?.name || '', workId: work.id, workTitle: work.title });
    g.step = 3; render(); gcRender();
  }),
  gcManual: () => {
    const g = UI.gc, work = g.works?.find(w => w.id === g.workId);
    if (!work || !confirm(`Tandakan "${work.title}" sebagai sudah diserahkan? Pastikan anda benar-benar menekan Serahkan di Classroom.`)) return;
    gcSaveRec({ state: 'dihantar', sentAt: Date.now(), verified: false, courseId: g.courseId, workId: work.id, workTitle: work.title });
    g.step = 3; render(); gcRender();
  },
  gcSimTurnIn: () => { const g = UI.gc; GC.sim.turnIn(g.courseId, g.workId, g.file.id); g.sub = { state: 'TURNED_IN', label: GC.SUB_STATE.TURNED_IN, fileIds: [g.file.id] }; gcRender(); },
  gcSimUndo: () => { const g = UI.gc; GC.sim.unsubmit(g.courseId, g.workId); g.sub = null; gcRender(); },
  gcSignOut: () => { gcBe()?.signOut(); render(); toast('Log keluar daripada Google'); },
  gcPickCourse: () => gcAdmin(async (cfg, be) => gcPickList('Pilih kelas JPN', await be.courses(cfg), 'gcSetCourse')),
  gcSetCourse: el => { Object.assign(gcCfg(), { courseId: el.dataset.id, courseName: el.dataset.name, rphWorkId: '', rphWorkTitle: '', rptWorkId: '', rptWorkTitle: '' }); closeModal(); commit('Kelas Classroom ditetapkan'); },
  gcPickWork: el => gcAdmin(async (cfg, be) => gcPickList(`Pilih tugasan tetap untuk ${el.dataset.k.toUpperCase()}`, await be.works(cfg, cfg.courseId, { week: weekNo(S(), UI.date) }), 'gcSetWork', `data-k="${el.dataset.k}"`)),
  gcSetWork: el => { const k = el.dataset.k; Object.assign(gcCfg(), { [k + 'WorkId']: el.dataset.id, [k + 'WorkTitle']: el.dataset.name }); closeModal(); commit('Tugasan ditetapkan'); },
  gcClearWork: el => { const k = el.dataset.k; Object.assign(gcCfg(), { [k + 'WorkId']: '', [k + 'WorkTitle']: '' }); commit(); },
});
Object.assign(CHG, {
  gcCourse: el => { const g = UI.gc; g.courseId = el.value; g.works = []; g.workId = ''; g.sub = null; if (g.courseId) gcRun('Mencari tugasan…', () => gcLoadWorks(false)); else gcRender(); },
  gcWork: el => { const g = UI.gc; g.workId = el.value; g.sub = null; g.simOpen = false; gcRender(); },
});
Object.assign(SUBMIT, {
  gcSettings: form => {
    if (!Auth.can('report')) return toast('Hanya pentadbir boleh mengubah tetapan ini.');
    const cfg = gcCfg(), f = form.elements, courseId = f.courseId.value.trim();
    if (f.mode.value === 'google' && !f.clientId.value.trim()) return toast('Masukkan Client ID dari Google Cloud untuk guna Google Classroom sebenar.');
    const modeChanged = f.mode.value !== cfg.mode, courseChanged = courseId !== cfg.courseId;
    if (modeChanged) gcBe()?.signOut();
    if (modeChanged || courseChanged) Object.assign(cfg, { rphWorkId: '', rphWorkTitle: '', rptWorkId: '', rptWorkTitle: '' });
    const keepCourse = !modeChanged || courseChanged; // a class from the old mode does not exist in the new one
    Object.assign(cfg, { mode: f.mode.value, format: f.format.value, clientId: f.clientId.value.trim(), needReview: f.needReview.checked,
      courseId: keepCourse ? courseId : '', courseName: keepCourse && courseId ? f.courseName.value.trim() : '' });
    commit('Tetapan Classroom disimpan');
  },
});
