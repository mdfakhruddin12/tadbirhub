'use strict';
/* ==========================================================
   Timetable engine
   - A lesson (subject + classes + teachers, N periods/week) is split
     into "units": one 2-period unit per double, the rest single.
   - Hard rules: no teacher / class / room clash, lesson-only periods
     (a double never spans the break), teacher unavailability,
     teacher max periods per day, locked units never move.
   - Soft rules (cost): spread a lesson across days, keep heavy
     subjects out of the last periods.
   - Solver: iterative forward search. Place the hardest unit in its
     cheapest free slot; if none is free, evict the fewest clashing
     units and re-queue them. Keeps the best solution found.
   ========================================================== */
const Engine = (() => {
  function buildUnits(s) {
    const units = [];
    for (const l of s.lessons) {
      const per = Math.max(0, +l.perWeek || 0);
      const dbl = Math.min(+l.doubles || 0, Math.floor(per / 2));
      let i = 0;
      for (let k = 0; k < dbl; k++) units.push({ id: `${l.id}:${i++}`, lessonId: l.id, len: 2 });
      for (let k = 0; k < per - 2 * dbl; k++) units.push({ id: `${l.id}:${i++}`, lessonId: l.id, len: 1 });
    }
    return units;
  }

  function isLessonRun(s, st, len) {
    for (let i = 0; i < len; i++) { const p = s.periods[st + i]; if (!p || p.type !== 'lesson') return false; }
    return true;
  }

  class Ctx {
    constructor(s) {
      this.s = s;
      this.L = byId(s.lessons);
      this.T = byId(s.teachers);
      this.S = byId(s.subjects);
      this.units = byId(buildUnits(s));
      this.unitCount = {};
      for (const u of Object.values(this.units)) this.unitCount[u.lessonId] = (this.unitCount[u.lessonId] || 0) + 1;
      this.ordinal = []; let n = 0;
      s.periods.forEach((p, i) => { this.ordinal[i] = n; if (p.type === 'lesson') n++; });
      this.occ = new Map();   // cell key -> unitId
      this.pl = new Map();    // unitId -> placement
      this.tday = new Map();  // teacherId|day -> periods
      this.lday = new Map();  // lessonId|day -> units
    }
    cells(l, d, st, len) {
      const keys = [];
      for (let i = 0; i < len; i++) {
        const p = st + i;
        for (const t of l.teacherIds) keys.push(`T${t}|${d}|${p}`);
        for (const c of l.classIds) keys.push(`C${c}|${d}|${p}`);
        if (l.roomId) keys.push(`R${l.roomId}|${d}|${p}`);
      }
      return keys;
    }
    place(unitId, d, st, locked = false) {
      const u = this.units[unitId], l = this.L[u.lessonId];
      for (const k of this.cells(l, d, st, u.len)) this.occ.set(k, unitId);
      for (const t of l.teacherIds) inc(this.tday, `${t}|${d}`, u.len);
      inc(this.lday, `${l.id}|${d}`, 1);
      this.pl.set(unitId, { unit: unitId, lessonId: l.id, day: d, start: st, len: u.len, locked: !!locked });
    }
    remove(unitId) {
      const p = this.pl.get(unitId); if (!p) return;
      const l = this.L[p.lessonId];
      for (const k of this.cells(l, p.day, p.start, p.len)) if (this.occ.get(k) === unitId) this.occ.delete(k);
      for (const t of l.teacherIds) inc(this.tday, `${t}|${p.day}`, -p.len);
      inc(this.lday, `${l.id}|${p.day}`, -1);
      this.pl.delete(unitId);
    }
    conflicts(unitId, d, st) {
      const u = this.units[unitId], l = this.L[u.lessonId], set = new Set();
      for (const k of this.cells(l, d, st, u.len)) { const o = this.occ.get(k); if (o && o !== unitId) set.add(o); }
      return set;
    }
    /** Returns an error text, or null if the slot is allowed (after evicting `evict`). */
    hardOk(unitId, d, st, evict) {
      const u = this.units[unitId], l = this.L[u.lessonId];
      if (!isLessonRun(this.s, st, u.len)) return u.len > 1 ? 'Waktu berganda tidak boleh merentas rehat / hujung hari' : 'Bukan waktu pelajaran';
      for (const tid of l.teacherIds) {
        const t = this.T[tid]; if (!t) continue;
        const un = (t.unavailable || {})[d] || [];
        for (let i = 0; i < u.len; i++) if (un.includes(st + i)) return `${t.short || t.name} tidak boleh mengajar pada waktu ini`;
        if (+t.maxPerDay) {
          let load = this.tday.get(`${tid}|${d}`) || 0;
          const cur = this.pl.get(unitId);
          if (cur && cur.day === d) load -= cur.len;
          if (evict) for (const e of evict) {
            const ep = this.pl.get(e);
            if (ep && ep.day === d && this.L[ep.lessonId].teacherIds.includes(tid)) load -= ep.len;
          }
          if (load + u.len > +t.maxPerDay) return `${t.short || t.name} melebihi had ${t.maxPerDay} waktu sehari`;
        }
      }
      return null;
    }
    cost(unitId, d, st) {
      const u = this.units[unitId], l = this.L[u.lessonId];
      let c = 0;
      const cur = this.pl.get(unitId);
      const same = (this.lday.get(`${l.id}|${d}`) || 0) - (cur && cur.day === d ? 1 : 0);
      c += same * (this.unitCount[l.id] <= DAYS.length ? 40 : 8);
      if (this.S[l.subjectId]?.heavy && this.ordinal[st] >= 6) c += 5;
      return c;
    }
    snapshot() { return [...this.pl.values()].map(p => ({ ...p })); }
  }

  function ctxFrom(s, skipUnit) {
    const ctx = new Ctx(s);
    for (const p of s.placements) {
      if (p.unit === skipUnit || !ctx.units[p.unit]) continue;
      ctx.place(p.unit, p.day, p.start, p.locked);
    }
    return ctx;
  }

  /** Remove placements that no longer fit the data (deleted lessons, changed periods, clashes). */
  function reconcile(s) {
    const ctx = new Ctx(s);
    const before = s.placements.length;
    for (const p of s.placements) {
      const u = ctx.units[p.unit];
      if (!u || u.len !== p.len || ctx.pl.has(p.unit)) continue;
      if (p.day < 0 || p.day >= DAYS.length) continue;
      if (ctx.hardOk(p.unit, p.day, p.start) || ctx.conflicts(p.unit, p.day, p.start).size) continue;
      ctx.place(p.unit, p.day, p.start, p.locked);
    }
    s.placements = ctx.snapshot();
    return before - s.placements.length;
  }

  function generate(s, opt = {}) {
    const t0 = performance.now(), timeLimit = opt.timeLimit || 4000;
    const ctx = new Ctx(s);
    const units = Object.values(ctx.units);
    for (const p of s.placements) {
      if (!p.locked || !ctx.units[p.unit] || ctx.units[p.unit].len !== p.len) continue;
      if (!ctx.hardOk(p.unit, p.day, p.start) && !ctx.conflicts(p.unit, p.day, p.start).size) ctx.place(p.unit, p.day, p.start, true);
    }
    const tLoad = {};
    for (const l of s.lessons) for (const t of l.teacherIds) tLoad[t] = (tLoad[t] || 0) + (+l.perWeek || 0);
    const difficulty = u => {
      const l = ctx.L[u.lessonId];
      let d = u.len * 1000 + l.classIds.length * 60 + l.teacherIds.length * 40 + (l.roomId ? 120 : 0);
      for (const t of l.teacherIds) d += tLoad[t] || 0;
      return d + Math.random();
    };
    const queue = units.filter(u => !ctx.pl.has(u.id)).sort((a, b) => difficulty(b) - difficulty(a));
    const positions = [];
    for (let d = 0; d < DAYS.length; d++) for (let st = 0; st < s.periods.length; st++) positions.push([d, st]);

    const evictN = {}, impossible = [];
    let best = { n: queue.length, snap: ctx.snapshot() };
    let iter = 0;
    while (queue.length) {
      if ((iter++ & 127) === 0 && performance.now() - t0 > timeLimit) break;
      const u = queue.shift();
      let pick = null, bestScore = Infinity;
      for (const [d, st] of positions) {
        if (!isLessonRun(s, st, u.len)) continue;
        const conf = ctx.conflicts(u.id, d, st);
        let blocked = false;
        for (const c of conf) if (ctx.pl.get(c).locked) { blocked = true; break; }
        if (blocked || ctx.hardOk(u.id, d, st, conf)) continue;
        let sc = ctx.cost(u.id, d, st) + Math.random() * 4;
        if (conf.size) {
          sc += 1000 * conf.size;
          for (const c of conf) sc += (evictN[c] || 0) * 25 + Math.random() * 300;
        }
        if (sc < bestScore) { bestScore = sc; pick = { d, st, conf }; }
      }
      if (!pick) { impossible.push(u.id); continue; }
      for (const c of pick.conf) { ctx.remove(c); evictN[c] = (evictN[c] || 0) + 1; queue.unshift(ctx.units[c]); }
      ctx.place(u.id, pick.d, pick.st);
      const n = queue.length + impossible.length;
      if (n < best.n) best = { n, snap: ctx.snapshot() };
    }
    const left = queue.length + impossible.length;
    const placements = left > best.n ? best.snap : ctx.snapshot();
    return { placements, total: units.length, unplaced: units.length - placements.length, iterations: iter, ms: Math.round(performance.now() - t0) };
  }

  /** For drag & drop: returns fn(day, start) -> error text | null */
  function moveChecker(s, unitId) {
    const ctx = ctxFrom(s, unitId);
    return (d, st) => {
      if (!ctx.units[unitId]) return 'Unit tidak wujud';
      const err = ctx.hardOk(unitId, d, st);
      if (err) return err;
      const conf = ctx.conflicts(unitId, d, st);
      if (conf.size) {
        const o = ctx.pl.get([...conf][0]);
        return `Bertembung dengan ${lessonLabel(s, ctx.L[o.lessonId])} (${teacherNames(s, ctx.L[o.lessonId].teacherIds, true)})`;
      }
      return null;
    };
  }

  function unplacedUnits(s) {
    const placed = new Set(s.placements.map(p => p.unit));
    return buildUnits(s).filter(u => !placed.has(u.id));
  }

  /** Warnings before generating (impossible loads). */
  function precheck(s) {
    const warn = [];
    const lessonPeriods = s.periods.filter(p => p.type === 'lesson').length * DAYS.length;
    const tLoad = {}, cLoad = {};
    for (const l of s.lessons) {
      for (const t of l.teacherIds) tLoad[t] = (tLoad[t] || 0) + (+l.perWeek || 0);
      for (const c of l.classIds) cLoad[c] = (cLoad[c] || 0) + (+l.perWeek || 0);
      if (!l.teacherIds.length) warn.push(`${lessonLabel(s, l)} tiada guru`);
      if (!l.classIds.length) warn.push(`Satu pelajaran ${byId(s.subjects)[l.subjectId]?.short || ''} tiada kelas`);
    }
    for (const t of s.teachers) {
      const n = tLoad[t.id] || 0;
      if (+t.maxPerWeek && n > +t.maxPerWeek) warn.push(`${t.name}: ${n} waktu, melebihi had ${t.maxPerWeek} seminggu`);
      if (+t.maxPerDay && n > +t.maxPerDay * DAYS.length) warn.push(`${t.name}: ${n} waktu tidak muat dengan had ${t.maxPerDay} sehari`);
    }
    for (const c of s.classes) if ((cLoad[c.id] || 0) > lessonPeriods) warn.push(`${c.name}: ${cLoad[c.id]} waktu, melebihi ${lessonPeriods} slot seminggu`);
    return warn;
  }

  return { buildUnits, isLessonRun, generate, reconcile, moveChecker, unplacedUnits, precheck };
})();
