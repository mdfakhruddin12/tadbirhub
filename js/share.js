'use strict';
/* ==========================================================
   Teacher link: a read-only snapshot packed into the URL hash.
   - Only what teachers need: names, timetable, upcoming relief.
     No absence reasons, notes, limits or settings.
   - IDs are replaced by array indexes, then the JSON is
     deflate-compressed and base64url-encoded.
   - The hash (#d=...) is never sent to the web server.
   ========================================================== */
const Share = (() => {
  const RELIEF_DAYS = 30;

  function pack(s, from = todayISO()) {
    const idx = arr => Object.fromEntries(arr.map((x, i) => [x.id, i]));
    const T = idx(s.teachers), C = idx(s.classes), Sb = idx(s.subjects), R = idx(s.rooms), L = idx(s.lessons);
    const until = addDays(from, RELIEF_DAYS);
    return {
      v: 1, at: Date.now(), n: s.school.name,
      p: s.periods.map(p => [p.label, p.start, p.end, p.type === 'break' ? 1 : 0]),
      s: s.subjects.map(x => [x.short, x.name, x.color]),
      c: s.classes.map(x => [x.name, T[x.homeroomId] ?? -1]),
      r: s.rooms.map(x => x.name),
      t: s.teachers.map(x => [x.name, x.short || '']),
      l: s.lessons.map(l => [Sb[l.subjectId], l.classIds.map(c => C[c]), l.teacherIds.map(t => T[t]), R[l.roomId] ?? -1]),
      pl: s.placements.filter(p => L[p.lessonId] != null).map(p => [L[p.lessonId], p.day, p.start, p.len]),
      rl: s.reliefs.filter(r => r.date >= from && r.date <= until).map(r => [
        r.date, r.periods, r.classIds.map(c => C[c]), Sb[r.subjectId] ?? -1,
        T[r.reliefTeacherId] ?? -1, T[r.absentTeacherId] ?? -1, C[r.mergeClassId] ?? -1,
      ]),
    };
  }

  /** Back to a state-like object (ids are index strings) so the usual helpers work. */
  function expand(d) {
    const id = (pre, i) => (i == null || i < 0 ? null : pre + i);
    return {
      at: d.at, school: { name: d.n },
      periods: d.p.map(([label, start, end, b]) => ({ label, start, end, type: b ? 'break' : 'lesson' })),
      subjects: d.s.map(([short, name, color], i) => ({ id: id('s', i), short, name, color })),
      classes: d.c.map(([name, h], i) => ({ id: id('c', i), name, homeroomId: id('t', h) })),
      rooms: d.r.map((name, i) => ({ id: id('r', i), name })),
      teachers: d.t.map(([name, short], i) => ({ id: id('t', i), name, short })),
      lessons: d.l.map(([sb, cs, ts, rm], i) => ({ id: id('l', i), subjectId: id('s', sb), classIds: cs.map(c => id('c', c)), teacherIds: ts.map(t => id('t', t)), roomId: id('r', rm) })),
      placements: d.pl.map(([l, day, start, len]) => ({ lessonId: id('l', l), day, start, len })),
      reliefs: d.rl.map(([date, periods, cs, sb, rt, at, mc]) => ({ date, periods, classIds: cs.map(c => id('c', c)), subjectId: id('s', sb), reliefTeacherId: id('t', rt), absentTeacherId: id('t', at), mergeClassId: id('c', mc) })),
    };
  }

  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  function toB64url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromB64url(str) {
    const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, ch => ch.charCodeAt(0));
  }

  async function encode(s) {
    const json = new TextEncoder().encode(JSON.stringify(pack(s)));
    return toB64url(await pipe(json, new CompressionStream('deflate-raw')));
  }
  async function decode(str) {
    const bytes = await pipe(fromB64url(str), new DecompressionStream('deflate-raw'));
    const d = JSON.parse(new TextDecoder().decode(bytes));
    if (d.v !== 1) throw new Error('Versi pautan tidak disokong');
    return expand(d);
  }

  /** Where guru.html lives: the school's setting, else next to this page. */
  function baseUrl(s) {
    const custom = (s.school.guruBase || '').trim();
    if (custom) return custom.replace(/#.*$/, '');
    return new URL('guru.html', location.href).href.replace(/#.*$/, '');
  }
  async function link(s) { return `${baseUrl(s)}#d=${await encode(s)}`; }

  return { pack, expand, encode, decode, link, baseUrl, RELIEF_DAYS };
})();
