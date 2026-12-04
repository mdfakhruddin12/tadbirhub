'use strict';
/* ==========================================================
   Leave (absence) approval
   - Teachers apply for leave on "Permohonan cuti" (cloud: RPC submit_leave,
     because teachers cannot write school_data).
   - The Pengurus Jadual may still record an absence for a teacher; it also
     waits for approval. A Pentadbir's own record is approved at once.
   - A Pentadbir (GB / Pengetua / GPK) approves or rejects on Kehadiran.
     Only approved absences create relief needs (js/relief.js).
   - The server (trigger absence_approval_guard) refuses approved absences
     saved by non-Pentadbir and keeps teachers' pending requests when an
     older copy is saved.
   ========================================================== */
const LEAVE_TAG = { pending: ['pend', 'Menunggu kelulusan'], rejected: ['bad', 'Ditolak'], approved: ['ok', 'Diluluskan'] };
const leaveState = a => (Relief.isApproved(a) ? 'approved' : a.approval);
function leaveTag(a) { const [cls, label] = LEAVE_TAG[leaveState(a)]; return `<span class="tag ${cls}">${label}</span>`; }
function leaveDates(a) { return a.dateTo && a.dateTo !== a.date ? `${fmtDate(a.date)} – ${fmtDate(a.dateTo)}` : fmtDate(a.date); }
/** A Pentadbir may decide on any request except one for their own name. */
function canDecide(a) { return Auth.can('approveLeave') && a.approval === 'pending' && a.teacherId !== Auth.me?.user?.teacherId; }
function decideButtons(a) {
  return canDecide(a) ? `<button class="sm" data-act="approveLeave" data-id="${a.id}">${ic('check')} Lulus</button> <button class="sm danger" data-act="rejectLeave" data-id="${a.id}">Tolak</button>` : '';
}
const pendingLeave = () => S().absences.filter(a => a.approval === 'pending').sort((a, b) => a.date.localeCompare(b.date));

/** Kehadiran: list of everything waiting for a Pentadbir. */
function pendingLeaveCard() {
  const s = S(), T = byId(s.teachers), list = pendingLeave();
  if (!list.length) return '';
  const approver = Auth.can('approveLeave');
  return `<div class="card"><h2>Menunggu kelulusan <small class="mute">${list.length}</small></h2>
    ${approver ? '' : '<p class="mute" style="margin-top:0">Relief untuk ketidakhadiran ini boleh diagih selepas Pentadbir meluluskannya.</p>'}
    <table class="t"><tr><th>Guru</th><th>Tarikh</th><th>Sebab</th><th>Daripada</th><th></th></tr>
    ${list.map(a => `<tr><td><b>${esc(T[a.teacherId]?.name || '?')}</b>${a.note ? `<br><small>${esc(a.note)}</small>` : ''}</td>
      <td>${leaveDates(a)}<br><small class="mute">${absWhen(a)}</small></td><td><span class="tag warn">${esc(a.reason)}</span></td>
      <td class="mute">${a.requestedBy ? 'Permohonan guru' : 'Direkod oleh Pengurus Jadual'}</td>
      <td style="text-align:right;white-space:nowrap">${decideButtons(a) || leaveTag(a)}</td></tr>`).join('')}
    </table></div>`;
}
/** Dashboard / Relief page line. */
function pendingLeaveNote(date) {
  const list = date ? Relief.pendingOn(S(), date) : pendingLeave();
  if (!list.length) return '';
  const who = Auth.can('approveLeave') ? `menunggu kelulusan anda` : 'menunggu kelulusan Pentadbir';
  return `<div class="notice" style="display:flex;align-items:center;flex-wrap:wrap;gap:10px">${ic('clipboard')}<span><b>${list.length}</b> ketidakhadiran ${who}${date ? ' pada tarikh ini' : ''}. Relief diagih selepas diluluskan.</span>
    <span class="spacer"></span><button class="sm" data-act="go" data-page="attendance">Semak</button></div>`;
}

/* ---------- teacher page: Permohonan cuti ---------- */
NAV.splice(NAV.findIndex(n => n[0] === 'rph'), 0, ['cuti', 'clipboard', 'Permohonan cuti', () => canTeach()]);
PAGES.cuti = () => {
  const s = S(), t = myTeacher(), lp = lessonPeriodIdx();
  const head = `<div class="head"><div><h1>Permohonan cuti</h1><div class="mute">Mohon cuti atau rekod ketidakhadiran. Pentadbir meluluskan sebelum relief diatur.</div></div></div>`;
  if (!t) return head + `<div class="card notice">Akaun anda belum dipautkan kepada nama dalam jadual. Minta ${ROLE_LABEL[ketuaRole(Auth.me.school.type)]} pautkan di halaman Pengguna.</div>`;
  const periodOpts = empty => opt('', empty, true) + lp.map(i => opt(i, `Waktu ${s.periods[i].label} (${s.periods[i].start})`)).join('');
  const mine = s.absences.filter(a => a.teacherId === t.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50);
  return head + `
  <div class="card"><h2>Permohonan baharu</h2>
    <form data-form="leave"><div class="form">
      <label class="f"><span>Tarikh</span><input type="date" name="date" value="${todayISO()}" required></label>
      <label class="f"><span>Hingga tarikh (jika lebih sehari)</span><input type="date" name="dateTo"></label>
      <label class="f"><span>Sebab</span><select name="reason">${REASONS.map(r => opt(r, r)).join('')}</select></label>
      <label class="f"><span>Dari waktu</span><select name="from">${periodOpts('Sepanjang hari')}</select></label>
      <label class="f"><span>Hingga waktu</span><select name="to">${periodOpts('Hingga akhir hari')}</select></label>
      <label class="f" style="grid-column:1/-1"><span>Catatan</span><input name="note" maxlength="300" placeholder="cth. Kursus di PPD, MC dari Klinik Kesihatan"></label>
    </div><div class="row" style="margin-top:12px"><button class="pri" type="submit">Hantar kepada Pentadbir</button></div></form>
  </div>
  <div class="card"><h2>Permohonan saya</h2>
    ${mine.length ? `<table class="t"><tr><th>Tarikh</th><th>Sebab</th><th>Status</th><th></th></tr>${mine.map(a => `<tr>
      <td><b>${leaveDates(a)}</b><br><small class="mute">${absWhen(a)}</small></td>
      <td>${esc(a.reason)}${a.note ? `<br><small>${esc(a.note)}</small>` : ''}</td>
      <td>${leaveTag(a)}${a.decisionNote ? `<div class="why">${esc(a.decisionNote)}</div>` : ''}${!a.requestedBy ? '<div class="why">Direkod oleh pentadbir</div>' : ''}</td>
      <td style="text-align:right">${a.approval === 'pending' && a.requestedBy === Auth.me.user.id ? `<button class="sm danger" data-act="cancelLeave" data-id="${a.id}">Batal</button>` : ''}</td></tr>`).join('')}</table>`
      : '<div class="empty">Belum ada permohonan.</div>'}
  </div>`;
};

async function leaveCall(fn, msg) {
  try { await fn(); if (Cloud.on) await Cloud.refresh(); render(); toast(msg); }
  catch (e) { toast(e.message || String(e)); }
}

Object.assign(SUBMIT, {
  leave: form => {
    const f = form.elements;
    const from = f.from.value === '' ? null : +f.from.value, to = f.to.value === '' ? null : +f.to.value;
    if (from != null && to != null && to < from) return toast('"Hingga waktu" mesti selepas "Dari waktu".');
    if (f.dateTo.value && f.dateTo.value < f.date.value) return toast('"Hingga tarikh" mesti selepas tarikh mula.');
    const a = { date: f.date.value, dateTo: f.dateTo.value || null, from, to, reason: f.reason.value, note: f.note.value.trim() };
    leaveCall(() => Auth.submitLeave(a), 'Permohonan dihantar kepada Pentadbir.');
  },
});
Object.assign(ACT, {
  cancelLeave: el => { if (confirm('Batalkan permohonan ini?')) leaveCall(() => Auth.cancelLeave(el.dataset.id), 'Permohonan dibatalkan.'); },
  approveLeave: el => {
    const a = S().absences.find(x => x.id === el.dataset.id); if (!a || !canDecide(a)) return;
    Object.assign(a, { approval: 'approved', decidedBy: Auth.me.user.name, decidedAt: new Date().toISOString() }); delete a.decisionNote;
    commit('Diluluskan. Relief boleh diagih untuk tarikh ini.');
  },
  rejectLeave: el => {
    const a = S().absences.find(x => x.id === el.dataset.id); if (!a || !canDecide(a)) return;
    const note = prompt('Sebab ditolak (dipaparkan kepada guru):', ''); if (note === null) return;
    Object.assign(a, { approval: 'rejected', decidedBy: Auth.me.user.name, decidedAt: new Date().toISOString(), decisionNote: note.trim() || 'Ditolak oleh pentadbir.' });
    commit('Permohonan ditolak.');
  },
});
