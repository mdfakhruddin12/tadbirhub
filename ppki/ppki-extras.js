/* =========================================================================
 * TadbirHub additions to the copied KP27 page (kept apart so the copy stays
 * close to the source repo):
 *  1. Editable slot times per stream (Isnin / Selasa-Khamis / Jumaat), saved
 *     in appData.slotTimes, so each school can use its own bell times.
 *  2. "Jadual Kelas" PDF in the school template style (js/tt-print.js):
 *     one class per A4 landscape page, class name on top, school name +
 *     address, numbered slots with times, merged cells, R-E-H-A-T column.
 * Loaded after the KP27 script, so its top-level names (appData,
 * STREAM_CONFIGS, DAYS, ...) are in scope.
 * ========================================================================= */
(function () {
  'use strict';
  const GROUPS = [['mondayTimes', 'mon', 'Isnin'], ['tueThuTimes', 'tue', 'Selasa - Khamis'], ['fridayTimes', 'fri', 'Jumaat']];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- 1. slot times: the KP27 code reads cfg.mondayTimes etc.; make them follow appData.slotTimes ---------- */
  const DEFAULTS = {};
  Object.values(STREAM_CONFIGS).forEach(cfg => {
    DEFAULTS[cfg.id] = {};
    GROUPS.forEach(([prop, key]) => {
      const def = cfg[prop].slice();
      DEFAULTS[cfg.id][key] = def;
      Object.defineProperty(cfg, prop, {
        configurable: true,
        get() {
          const o = appData && appData.slotTimes && appData.slotTimes[cfg.id] && appData.slotTimes[cfg.id][key];
          return Array.isArray(o) && o.length === def.length ? o : def;
        },
      });
    });
  });

  function rerender() {
    if (currentStep === 0) renderStep0();
    else if (currentStep === 1) renderStep1();
    else renderStep2();
  }

  function openTimesModal() {
    if (!appData.selectedStream) return showToast('Pilih aliran dahulu.', 'warning');
    const cfg = getActiveStreamConfig();
    const wrap = document.createElement('div');
    wrap.id = 'slotTimesModal';
    wrap.className = 'fixed inset-0 z-[80] bg-slate-900/60 flex items-center justify-center p-4';
    const col = (key, prop) => cfg[prop].map((t, i) => `
      <label class="flex items-center gap-2 text-[11px] text-slate-600">
        <span class="w-6 text-right font-semibold">${i + 1}</span>
        <input data-g="${key}" data-i="${i}" value="${esc(t)}" placeholder="${esc(DEFAULTS[cfg.id][key][i] || 'tiada')}"
          class="flex-1 min-w-0 px-2 py-1 rounded-md border border-slate-300 text-xs ${i === cfg.recessCol ? 'bg-amber-50' : ''}">
      </label>`).join('');
    wrap.innerHTML = `
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5">
        <h2 class="font-display font-bold text-base text-slate-900">Masa Slot · ${esc(cfg.shortLabel)}</h2>
        <p class="text-xs text-slate-500 mt-1">Tukar masa mengikut jadual loceng sekolah anda (contoh <b>7.00 - 7.30</b>). Kosongkan masa Jumaat untuk slot yang tiada. Slot ${cfg.recessCol + 1} ialah waktu rehat. Masa ini dicetak pada Jadual Kelas dan Jadual Guru.</p>
        <div class="grid sm:grid-cols-3 gap-4 mt-4">
          ${GROUPS.map(([prop, key, label]) => `<div><div class="text-xs font-bold text-slate-700 mb-2">${label}</div><div class="space-y-1.5">${col(key, prop)}</div></div>`).join('')}
        </div>
        <div class="flex flex-wrap justify-between gap-2 mt-5">
          <button type="button" data-x="reset" class="px-3 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer">Guna masa asal</button>
          <div class="flex gap-2">
            <button type="button" data-x="cancel" class="px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer">Batal</button>
            <button type="button" data-x="save" class="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">Simpan masa</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener('click', e => {
      const x = e.target.closest('[data-x]')?.dataset.x;
      if (e.target === wrap || x === 'cancel') return close();
      if (x === 'reset') {
        if (appData.slotTimes) delete appData.slotTimes[cfg.id];
        close(); saveAllToStorage(true); rerender(); return showToast('Masa slot asal digunakan semula.', 'success');
      }
      if (x === 'save') {
        const out = {};
        GROUPS.forEach(([, key]) => { out[key] = DEFAULTS[cfg.id][key].map(() => ''); });
        wrap.querySelectorAll('input[data-g]').forEach(inp => { out[inp.dataset.g][+inp.dataset.i] = inp.value.trim().replace(/\s*[-–]\s*/, ' - ').slice(0, 20); });
        const missing = ['mon', 'tue'].some(k => out[k].some((t, i) => !t && i !== cfg.recessCol));
        if (missing) return showToast('Isi semua masa Isnin dan Selasa - Khamis.', 'warning');
        appData.slotTimes = Object.assign({}, appData.slotTimes, { [cfg.id]: out });
        close(); saveAllToStorage(true); rerender(); showToast('Masa slot disimpan.', 'success');
      }
    });
  }

  function addTimesButton() {
    const exp = document.getElementById('exportDropdownWrapper');
    if (!exp || document.getElementById('btnSlotTimes')) return;
    const b = document.createElement('button');
    b.id = 'btnSlotTimes'; b.type = 'button';
    b.className = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 active:scale-[0.98] transition cursor-pointer';
    b.innerHTML = '<i data-lucide="clock" class="w-3.5 h-3.5 text-blue-600"></i><span>Masa Slot</span>';
    b.addEventListener('click', openTimesModal);
    exp.parentNode.insertBefore(b, exp);
    if (window.lucide) lucide.createIcons({ root: b });
  }

  /* ---------- 2. Jadual Kelas PDF in the school template style ---------- */
  const SHORT_DAY = { ISNIN: 'Mo', SELASA: 'Tu', RABU: 'We', KHAMIS: 'Th', JUMAAT: 'Fr' };
  const timesFor = (cfg, dayKey) => (dayKey === 'ISNIN' ? cfg.mondayTimes : dayKey === 'JUMAAT' ? cfg.fridayTimes : cfg.tueThuTimes);
  const isBlocked = (cfg, dayKey, col) => (dayKey === 'JUMAAT' ? cfg.blockedFriCols.includes(col) : dayKey !== 'ISNIN' && cfg.blockedTueThuCols.includes(col));
  const startOf = t => String(t || '').split(/\s*-\s*/)[0] || '';
  const endOf = t => String(t || '').split(/\s*-\s*/)[1] || '';

  function schoolInfo() {
    let hub = null;
    try { hub = window.parent !== window && window.parent.TadbirHub && window.parent.TadbirHub.school; } catch (e) { hub = null; }
    return {
      name: (hub && hub.name) || document.getElementById('inputPdfSchoolName')?.value.trim() || '',
      address: (hub && hub.address) || document.getElementById('inputPdfSchoolAddress')?.value.trim() || '',
      logo: (hub && hub.logo) || appData.schoolLogo || '',
    };
  }

  function classPage(cfg, g, cls, school) {
    const tt = getClassTimetable(cls.id, g.id), head = cfg.mondayTimes;
    const slots = head.map((t, i) => ({ num: String(i + 1), time: TTPrint.range(startOf(t), endOf(t)), recess: i === cfg.recessCol }));
    const days = DAYS.map(day => {
      const times = timesFor(cfg, day.key), cells = [];
      const diff = i => times[i] !== head[i]; // show the time inside the cell when this day's bell differs from the header
      let col = 0;
      while (col < cfg.slotCount) {
        if (col === cfg.recessCol) { cells.push({ kind: 'recess', main: day.recessLetter }); col++; continue; }
        if (isBlocked(cfg, day.key, col) || (day.key === 'JUMAAT' && !times[col])) { cells.push({ kind: 'blocked' }); col++; continue; }
        const subjId = tt[`${day.key}-${col}`];
        if (subjId === BLANK_SLOT) { cells.push({ kind: 'blank' }); col++; continue; }
        if (!subjId) { cells.push({ kind: 'empty', time: diff(col) ? TTPrint.range(startOf(times[col]), endOf(times[col])) : '' }); col++; continue; }
        let span = 1;
        while (col + span < cfg.slotCount && col + span !== cfg.recessCol && !isBlocked(cfg, day.key, col + span) && tt[`${day.key}-${col + span}`] === subjId) span++;
        const subj = getSubjectById(subjId, g.id);
        const anyDiff = Array.from({ length: span }, (_, k) => diff(col + k)).some(Boolean);
        cells.push({
          kind: 'lesson', span, main: subj ? subj.code : '', sub: formatTeacherLabel(cls.id, subjId, g.id),
          time: anyDiff ? TTPrint.range(startOf(times[col]), endOf(times[col + span - 1])) : '',
        });
        col += span;
      }
      return { label: SHORT_DAY[day.key] || day.label, cells };
    });
    const heading = (streamHasGrades() ? `${g.label} (${cls.name})` : `${cls.name} (${cfg.shortLabel})`).toUpperCase();
    return { heading, school, slots, days };
  }

  window.exportAllClassesPDF = function (onlyClassId = null) {
    if (!appData.selectedStream) return showToast('Sila pilih aliran terlebih dahulu sebelum mengeksport PDF.', 'warning');
    const cfg = getActiveStreamConfig(), school = schoolInfo(), pages = [];
    getGradeLevels().forEach(g => getGradeData(g.id).classes.forEach(cls => {
      if (!onlyClassId || cls.id === onlyClassId) pages.push(classPage(cfg, g, cls, school));
    }));
    if (!pages.length) return showToast('Tiada kelas untuk dieksport ke PDF. Sila tambah kelas dahulu.', 'warning');
    const name = `Jadual_Kelas_${cfg.id}${onlyClassId && pages.length === 1 ? '_' + pages[0].heading.replace(/\W+/g, '_') : '_Semua_Kelas'}`;
    const w = openPrintPreview(name);
    w.document.write(TTPrint.doc({ title: name, pages, footerRight: 'TadbirHub · Jadual PPKI', autoPrint: false }));
    w.document.close();
    showToast('Pratonton PDF dibuka. Klik "Cetak / Simpan PDF" untuk simpan.', 'success');
  };

  /* ---------- 3. Jadual Guru PDF in the school template style ----------
     Without analysis: "Guru NAMA", class(es) in the middle (one per line), subject code top-left.
     With analysis: "Jadual Waktu: NAMA", subject large top-left, class small, Subjek / Jumlah panel. */
  const titleCase = w => w.charAt(0) + w.slice(1).toLowerCase();

  function teacherPage(teacherName, streamKey, multi, school, includeAnalysis) {
    const cfg = STREAM_CONFIGS[streamKey], head = cfg.mondayTimes;
    const data = buildTeacherScheduleAndAnalysis(teacherName, [streamKey], cfg);
    const slots = head.map((t, i) => ({ num: String(i + 1), time: TTPrint.range(startOf(t), endOf(t)), recess: i === cfg.recessCol }));
    const sigOf = entries => entries.map(e => `${e.code}|${e.className}`).join(';;');
    const days = DAYS.map(day => {
      const times = timesFor(cfg, day.key), grid = data.grid[day.key], cells = [];
      const diff = i => times[i] !== head[i];
      let col = 0;
      while (col < cfg.slotCount) {
        if (col === cfg.recessCol) { cells.push({ kind: 'recess', main: '' }); col++; continue; }
        if (isBlocked(cfg, day.key, col) || (day.key === 'JUMAAT' && !times[col])) { cells.push({ kind: 'blocked' }); col++; continue; }
        const entries = grid[col] || [];
        if (!entries.length) { cells.push({ kind: 'empty', time: diff(col) ? TTPrint.range(startOf(times[col]), endOf(times[col])) : '' }); col++; continue; }
        const sig = sigOf(entries);
        let span = 1;
        while (col + span < cfg.slotCount && col + span !== cfg.recessCol && !isBlocked(cfg, day.key, col + span) && sigOf(grid[col + span] || []) === sig) span++;
        // general programmes (e.g. Perhimpunan) list every class: one per line, as on the template
        const classes = [...new Set(entries.flatMap(e => (e.isGeneral ? String(e.className).split(' / ') : [e.className])))];
        const anyDiff = Array.from({ length: span }, (_, k) => diff(col + k)).some(Boolean);
        cells.push({
          kind: 'lesson', span, main: classes.join('\n'), tag: [...new Set(entries.map(e => e.code))].join(' / '),
          time: anyDiff ? TTPrint.range(startOf(times[col]), endOf(times[col + span - 1])) : '',
        });
        col += span;
      }
      return { label: SHORT_DAY[day.key] || day.label, full: titleCase(day.label), cells };
    });
    const suffix = multi ? ` (${cfg.shortLabel})` : '';
    if (!includeAnalysis) return { heading: `Guru ${String(teacherName).toUpperCase()}${suffix}`, school, slots, days };
    return {
      heading: `Jadual Waktu: ${String(teacherName).toUpperCase()}${suffix}`, subheading: school.name, school, slots, days,
      analysis: { rows: data.analysisRows.map(r => ({ name: r.name, total: formatPeriodNum(r.total) })), total: formatPeriodNum(data.totalLessonsPerWeek) },
    };
  }

  window.exportTeachersPDF = function (singleTeacherName = null, includeAnalysis = true) {
    if (!appData.selectedStream) return showToast('Sila pilih aliran terlebih dahulu sebelum mengeksport PDF guru.', 'warning');
    ensureTeachersArraySynced();
    const names = singleTeacherName ? [singleTeacherName] : [...appData.teachers];
    if (!names.length) return showToast('Tiada guru berdaftar untuk dieksport.', 'warning');
    const school = schoolInfo(), pages = [];
    names.forEach(n => {
      const streams = getTeacherPdfStreams(n);
      streams.forEach(sk => pages.push(teacherPage(n, sk, streams.length > 1, school, includeAnalysis)));
    });
    if (!pages.length) return showToast('Tiada jadual guru untuk dieksport.', 'warning');
    const name = `${includeAnalysis ? 'Analisis_' : ''}Jadual_Guru_${singleTeacherName ? singleTeacherName.replace(/\W+/g, '_') : 'Semua'}`;
    const w = openPrintPreview(name);
    w.document.write(TTPrint.doc({ title: name, pages, footerRight: 'TadbirHub · Jadual PPKI', autoPrint: false }));
    w.document.close();
    showToast('Pratonton PDF dibuka. Klik "Cetak / Simpan PDF" untuk simpan.', 'success');
  };

  window.addEventListener('DOMContentLoaded', addTimesButton);
})();
