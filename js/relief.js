'use strict';
/* ==========================================================
   Kehadiran (absences) + Relief (substitute teachers)
   absence: { id, teacherId, date, dateTo?, from?, to?, reason, note,
              approval?, requestedBy?, requestedAt?, decidedBy?, decidedAt?, decisionNote? }
            from/to = period index (null = whole day)
            approval: 'pending' (teacher applied, or recorded by the Pengurus Jadual)
                    | 'approved' (by a Pentadbir) | 'rejected'. No field = approved
                    (records made before approval existed). Only approved absences
                    need relief; pending ones still keep the teacher off the relief list.
   relief:  { id, key, date, absentTeacherId, lessonId, unit, classIds,
              subjectId, periods[], reliefTeacherId, mergeClassId, status }
   ========================================================== */
const Relief = (() => {
  const cfg = s => s.settings.relief;

  function inDate(a, date) { return date >= a.date && date <= (a.dateTo || a.date); }
  function inPeriod(a, p) {
    if (a.from == null && a.to == null) return true;
    return p >= (a.from ?? 0) && p <= (a.to ?? 999);
  }
  const isApproved = a => !a.approval || a.approval === 'approved';
  /** `any`: also count leave still waiting for approval (not rejected). */
  const counts = (a, any) => (any ? a.approval !== 'rejected' : isApproved(a));
  function absenceAt(s, tid, date, p, any = false) {
    return s.absences.find(a => a.teacherId === tid && counts(a, any) && inDate(a, date) && (p == null || inPeriod(a, p)));
  }
  function absencesOn(s, date) { return s.absences.filter(a => isApproved(a) && inDate(a, date)); }
  function pendingOn(s, date) { return s.absences.filter(a => a.approval === 'pending' && inDate(a, date)); }

  function lessonMap(s) { return byId(s.lessons); }
  function teachingAt(s, tid, d, p, L = lessonMap(s)) {
    return s.placements.find(pl => pl.day === d && p >= pl.start && p < pl.start + pl.len && L[pl.lessonId]?.teacherIds.includes(tid));
  }
  function reliefsOn(s, date) { return s.reliefs.filter(r => r.date === date); }

  /** Every taught period that loses its teacher on `date`. */
  function needs(s, date) {
    const d = dayIndex(date); if (d < 0) return [];
    const L = lessonMap(s), C = byId(s.classes), out = [];
    for (const pl of s.placements) {
      if (pl.day !== d) continue;
      const l = L[pl.lessonId]; if (!l) continue;
      for (const tid of l.teacherIds) {
        const ps = []; let abs = null;
        for (let i = 0; i < pl.len; i++) { const a = absenceAt(s, tid, date, pl.start + i); if (a) { ps.push(pl.start + i); abs = a; } }
        if (!ps.length) continue;
        out.push({ key: `${date}|${tid}|${pl.unit}`, date, absentTeacherId: tid, absence: abs, lessonId: l.id, unit: pl.unit, classIds: l.classIds, subjectId: l.subjectId, periods: ps });
      }
    }
    return out.sort((a, b) => a.periods[0] - b.periods[0] || (C[a.classIds[0]]?.name || '').localeCompare(C[b.classIds[0]]?.name || ''));
  }

  /** Drop relief records that no longer match a need (absence deleted, timetable changed). */
  function sync(s, date) {
    const keys = new Set(needs(s, date).map(n => n.key));
    const before = s.reliefs.length;
    s.reliefs = s.reliefs.filter(r => r.date !== date || keys.has(r.key));
    return before - s.reliefs.length;
  }

  const periodsOf = (list, tid) => list.filter(r => r.reliefTeacherId === tid).reduce((a, r) => a + r.periods.length, 0);

  /** PPKI and perdana relief never mix: a PPKI class or a PPKI teacher's lesson goes to PPKI teachers only. */
  const isPpkiNeed = (s, need) => !!byId(s.teachers)[need.absentTeacherId]?.ppki || need.classIds.some(c => byId(s.classes)[c]?.ppki);

  /** Ranked list of teachers who can cover `need`, with the reasons behind each score. */
  function candidates(s, need) {
    const R = cfg(s), d = dayIndex(need.date), L = lessonMap(s), C = byId(s.classes), T = byId(s.teachers);
    const exclude = String(R.excludeRoles || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
    const others = s.reliefs.filter(r => r.key !== need.key);
    const today = others.filter(r => r.date === need.date);
    const wk = weekStart(need.date), month = need.date.slice(0, 7);
    const week = others.filter(r => weekStart(r.date) === wk);
    const monthList = others.filter(r => r.date.startsWith(month));
    const absT = T[need.absentTeacherId];
    const lessonPeriods = s.periods.map((p, i) => i).filter(i => s.periods[i].type === 'lesson');
    const ppki = isPpkiNeed(s, need);
    const out = [];
    for (const t of s.teachers) {
      if (t.id === need.absentTeacherId || t.noRelief || !!t.ppki !== ppki) continue;
      if (t.role && exclude.includes(t.role.trim().toLowerCase())) continue;
      let busy = false;
      for (const p of need.periods) {
        if (absenceAt(s, t.id, need.date, p, true) || teachingAt(s, t.id, d, p, L) || today.some(r => r.reliefTeacherId === t.id && r.periods.includes(p))) { busy = true; break; }
      }
      if (busy) continue;
      const len = need.periods.length;
      const nToday = periodsOf(today, t.id), nWeek = periodsOf(week, t.id), nMonth = periodsOf(monthList, t.id);
      if (+R.maxPerDay && nToday + len > +R.maxPerDay) continue;
      if (+R.maxPerWeek && nWeek + len > +R.maxPerWeek) continue;
      const teachToday = lessonPeriods.filter(p => teachingAt(s, t.id, d, p, L)).length;

      const parts = [];
      if ((t.subjectIds || []).includes(need.subjectId)) parts.push(['Subjek sama', +R.wSubject]);
      const first = need.periods[0], last = need.periods[need.periods.length - 1];
      const adjacent = [first - 1, last + 1].some(p => { const pl = teachingAt(s, t.id, d, p, L); return pl && L[pl.lessonId].classIds.some(c => need.classIds.includes(c)); });
      if (adjacent) parts.push(['Waktu bersambung dengan kelas ini', +R.wCont]);
      if (s.lessons.some(l => l.teacherIds.includes(t.id) && l.classIds.some(c => need.classIds.includes(c)))) parts.push(['Mengajar kelas ini', +R.wKnows]);
      if (absT && t.dept && t.dept === absT.dept) parts.push(['Panitia sama', +R.wDept]);
      if (need.classIds.some(c => C[c]?.homeroomId === t.id)) parts.push(['Guru kelas', +R.wHome]);
      if (nToday) parts.push([`${nToday} relief hari ini`, -R.wToday * nToday]);
      if (nMonth) parts.push([`${nMonth} relief bulan ini`, -R.wFair * nMonth]);
      if (teachToday) parts.push([`${teachToday} waktu mengajar hari ini`, -R.wLoad * teachToday]);
      const score = Math.round(parts.reduce((a, p) => a + p[1], 0) * 10) / 10;
      out.push({ teacher: t, score, parts, nToday, nMonth });
    }
    return out.sort((a, b) => b.score - a.score || a.nMonth - b.nMonth || a.teacher.name.localeCompare(b.teacher.name));
  }

  /** Classes of the same level that have a present teacher for all the needed periods. */
  function mergeOptions(s, need) {
    const d = dayIndex(need.date), L = lessonMap(s), C = byId(s.classes);
    const level = C[need.classIds[0]]?.level, ppki = need.classIds.some(c => C[c]?.ppki);
    const out = [];
    for (const c of s.classes) {
      if (need.classIds.includes(c.id) || c.level !== level || !!c.ppki !== ppki) continue;
      const ok = need.periods.every(p => {
        const pl = s.placements.find(x => x.day === d && p >= x.start && p < x.start + x.len && L[x.lessonId]?.classIds.includes(c.id));
        return pl && L[pl.lessonId].teacherIds.every(t => !absenceAt(s, t, need.date, p, true));
      });
      if (ok) out.push(c);
    }
    return out;
  }

  function assign(s, need, { teacherId = null, mergeClassId = null } = {}) {
    s.reliefs = s.reliefs.filter(r => r.key !== need.key);
    if (!teacherId && !mergeClassId) return;
    s.reliefs.push({
      id: uid('rl'), key: need.key, date: need.date, absentTeacherId: need.absentTeacherId, lessonId: need.lessonId,
      unit: need.unit, classIds: need.classIds, subjectId: need.subjectId, periods: need.periods,
      reliefTeacherId: teacherId, mergeClassId, status: teacherId ? 'assigned' : 'merged',
    });
  }

  /** Greedy: always fill the need with the fewest options first, re-scoring after every pick. */
  function auto(s, date) {
    sync(s, date);
    const done = new Set(reliefsOn(s, date).map(r => r.key));
    let open = needs(s, date).filter(n => !done.has(n.key));
    const res = { assigned: 0, merged: 0, left: 0 };
    while (open.length) {
      const scored = open.map(n => ({ n, c: candidates(s, n) }));
      scored.sort((a, b) => (a.c.length || 1e9) - (b.c.length || 1e9));
      const pick = scored.find(x => x.c.length);
      if (!pick) break;
      assign(s, pick.n, { teacherId: pick.c[0].teacher.id });
      res.assigned++;
      open = open.filter(n => n !== pick.n);
    }
    for (const n of open) {
      const m = mergeOptions(s, n);
      if (m.length) { assign(s, n, { mergeClassId: m[0].id }); res.merged++; } else res.left++;
    }
    return res;
  }

  function clear(s, date) { s.reliefs = s.reliefs.filter(r => r.date !== date); }

  function message(s, date) {
    const T = byId(s.teachers), Sb = byId(s.subjects), C = byId(s.classes);
    const rel = Object.fromEntries(reliefsOn(s, date).map(r => [r.key, r]));
    const list = needs(s, date);
    const lines = [`*JADUAL RELIEF*`, `_${fmtDate(date)}_`, s.school.name, ''];
    if (!list.length) return lines.concat('Tiada relief diperlukan.').join('\n');
    let lastP = null;
    const missing = [];
    for (const n of list) {
      const r = rel[n.key];
      const p0 = n.periods[0], pN = n.periods[n.periods.length - 1];
      const head = p0 === pN ? `Waktu ${s.periods[p0].label} (${s.periods[p0].start}–${s.periods[p0].end})`
        : `Waktu ${s.periods[p0].label}–${s.periods[pN].label} (${s.periods[p0].start}–${s.periods[pN].end})`;
      const what = `${classNames(s, n.classIds)} · ${Sb[n.subjectId]?.short || ''}`;
      const abs = `${T[n.absentTeacherId]?.name || '?'}, ${n.absence?.reason || ''}`;
      if (!r) { missing.push(`• ${head}: ${what} (${abs})`); continue; }
      if (head !== lastP) { lines.push(`*${head}*`); lastP = head; }
      const who = r.reliefTeacherId ? `Cikgu ${T[r.reliefTeacherId]?.name || '?'}` : `Gabung dengan ${C[r.mergeClassId]?.name || '?'}`;
      lines.push(`• ${what} → ${who}`, `   _ganti ${abs}_`);
    }
    if (missing.length) lines.push('', '*Belum ada guru ganti:*', ...missing);
    lines.push('', 'Terima kasih cikgu 🙏');
    return lines.join('\n');
  }

  function monthStats(s, ym) {
    const rows = s.teachers.map(t => {
      const mine = s.reliefs.filter(r => r.reliefTeacherId === t.id && r.date.startsWith(ym));
      return { teacher: t, periods: mine.reduce((a, r) => a + r.periods.length, 0), count: mine.length };
    });
    return rows.sort((a, b) => b.periods - a.periods || a.teacher.name.localeCompare(b.teacher.name));
  }

  /** One row per teacher, one cell per period: what they do on `date`. */
  function teacherDay(s, date) {
    const d = dayIndex(date), L = lessonMap(s), Sb = byId(s.subjects);
    const rel = reliefsOn(s, date);
    return s.teachers.map(t => ({
      teacher: t,
      cells: s.periods.map((p, i) => {
        if (p.type !== 'lesson') return { type: 'break' };
        const a = absenceAt(s, t.id, date, i);
        const pl = d >= 0 ? teachingAt(s, t.id, d, i, L) : null;
        if (a) return { type: 'absent', text: a.reason, sub: pl ? lessonLabel(s, L[pl.lessonId]) : '' };
        const r = rel.find(r => r.reliefTeacherId === t.id && r.periods.includes(i));
        if (r) return { type: 'relief', text: `${Sb[r.subjectId]?.short || ''} ${classNames(s, r.classIds)}` };
        if (pl) return { type: 'teach', text: lessonLabel(s, L[pl.lessonId]) };
        return { type: 'free' };
      }),
    }));
  }

  return { inDate, absenceAt, absencesOn, pendingOn, isApproved, needs, sync, candidates, mergeOptions, assign, auto, clear, message, monthStats, teacherDay, reliefsOn };
})();
