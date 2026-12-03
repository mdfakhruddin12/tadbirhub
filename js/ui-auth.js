'use strict';
/* ==========================================================
   Login / register school / join school, demo school,
   and the Pengguna page (Ketua manages roles).
   ========================================================== */
const DEMO_PW = 'demo1234';
const DEMO_ACCOUNTS = [
  // name, email, role, teacher name in sample data, GPK title, Pengurus Jadual
  ['Rohana Aziz', 'pengetua@demo.sekolah', 'pengetua', null, '', false],
  ['Mohd Firdaus Jamil', 'gpk@demo.sekolah', 'gpk', 'Mohd Firdaus Jamil', 'GPK Pentadbiran', false],
  ['Siti Aminah Yusof', 'gpkpk@demo.sekolah', 'gpk', null, 'GPK Pendidikan Khas', false],
  ['Kavitha Rajan', 'jadual@demo.sekolah', 'guru', 'Kavitha Rajan', '', true],
  ['Nur Izzati Hassan', 'guru@demo.sekolah', 'guru', 'Nur Izzati Hassan', '', false],
];

/** Starting data for a school: sample, empty, or the pre-accounts data in this browser. */
function schoolStarter(kind, school) {
  let s;
  if (kind === 'sample') { s = sampleState(); s.placements = Engine.generate(s).placements; }
  else if (kind === 'legacy') s = Store.legacy() || emptyState();
  else s = emptyState();
  s.school.name = school.name;
  s.school.type = school.type;
  s.school.yearStart = s.school.yearStart || defaultYearStart();
  return s;
}

function authErr(msg, info = false) { const e = $('#authErr'); if (!e) return toast(msg); e.textContent = msg; e.hidden = !msg; e.classList.toggle('info', info); }
async function authTry(fn) {
  const btn = $('#authView button[type=submit]');
  try { if (btn) btn.disabled = true; authErr(''); await fn(); startApp(); }
  catch (e) { authErr(e.message || String(e), !!e.info); } // info: e.g. "check your e-mail"
  finally { if (btn) btn.disabled = false; }
}

function renderAuth() {
  const t = UI.authTab || 'login';
  const tabs = [['login', 'Log masuk'], ['register', 'Daftar sekolah'], ['join', 'Sertai sekolah']];
  $('#authView').innerHTML = `
  <div class="auth-wrap">
    <div class="auth-side">
      <a class="brand" href="landing.html"><span class="logo app"><img src="assets/logo-96.png" alt="TadbirHub"></span><b>TadbirHub</b></a>
      <span class="a-badge"><i>BAHARU</i>Akaun sekolah, peranan &amp; RPH</span>
      <h1>Satu sistem untuk <span class="a-grad">seluruh sekolah.</span></h1>
      <p class="a-lead">Setiap sekolah ada data sendiri. Setiap pengguna nampak apa yang perlu, mengikut peranan.</p>
      <div class="a-roles">
        <div class="a-role"><span class="a-ic v">GB</span><div><b>Guru Besar / Pengetua</b><small>Urus pengguna, lantik Pengurus Jadual, semak RPH</small></div></div>
        <div class="a-role"><span class="a-ic p">GPK</span><div><b>GPK</b><small>Jadual, relief dan laporan RPH</small></div></div>
        <div class="a-role"><span class="a-ic s">PJ</span><div><b>Pengurus Jadual</b><small>Menyusun jadual, kehadiran dan relief</small></div></div>
        <div class="a-role"><span class="a-ic t">G</span><div><b>Guru</b><small>Jadual sendiri, RPH dan RPT</small></div></div>
      </div>
    </div>
    <div class="auth-card">
      <div class="tabs">${tabs.map(([k, l]) => `<a class="${k === t ? 'on' : ''}" data-act="authTab" data-tab="${k}">${l}</a>`).join('')}</div>
      <div id="authErr" class="notice" hidden></div>
      ${t === 'login' ? loginForm() : t === 'register' ? registerForm() : joinForm()}
    </div>
  </div>`;
}

function loginForm() {
  const demo = Auth.demoSchool();
  return `<form data-form="login" class="auth-form">
      <label class="f"><span>E-mel</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="f"><span>Kata laluan</span><input name="password" type="password" autocomplete="current-password" required></label>
      <button class="pri" type="submit">Log masuk</button>
      ${Auth.mode === 'cloud' ? '<button type="button" class="sm" data-act="forgotPw" style="justify-self:start">Lupa kata laluan?</button>' : ''}
    </form>
    ${Auth.mode === 'cloud' ? '' : `<div class="demo-box">
      <b>Cuba akaun demo</b>
      <p class="mute">Sekolah contoh dengan satu akaun bagi setiap peranan. Kata laluan semua akaun: <code>${DEMO_PW}</code></p>
      ${demo ? `<div class="demo-list">${DEMO_ACCOUNTS.map(([name, email, role, , gpk, pj]) => `<button type="button" data-act="demoLogin" data-email="${email}"><b>${esc(ROLE_LABEL[role] === 'GPK' && gpk ? gpk : ROLE_LABEL[role])}${pj ? ' · Pengurus Jadual' : ''}</b><small>${esc(name)} · ${email}</small></button>`).join('')}</div>`
        : '<button type="button" data-act="setupDemo">Sediakan sekolah demo</button>'}
    </div>`}`;
}

function registerForm() {
  const legacy = Store.legacy();
  return `<form data-form="register" class="auth-form">
    <label class="f"><span>Nama sekolah</span><input name="schoolName" required placeholder="cth. SK Taman Harmoni"></label>
    <div class="f"><span style="font-weight:600;font-size:12px;color:var(--mute)">Jenis sekolah</span>
      <div class="seg"><label><input type="radio" name="type" value="rendah" required> Sekolah Rendah<small>Ketua: Guru Besar</small></label>
      <label><input type="radio" name="type" value="menengah"> Sekolah Menengah<small>Ketua: Pengetua</small></label></div></div>
    <label class="f"><span>Nama anda (Guru Besar / Pengetua)</span><input name="name" required></label>
    <label class="f"><span>E-mel</span><input name="email" type="email" autocomplete="username" required></label>
    <div class="form" style="gap:10px"><label class="f"><span>Kata laluan (min. 8 aksara)</span><input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
    <label class="f"><span>Ulang kata laluan</span><input name="password2" type="password" autocomplete="new-password" required></label></div>
    <label class="f"><span>Data permulaan</span><select name="start">
      <option value="empty">Kosong (masukkan data sendiri)</option><option value="sample">Data contoh (untuk mencuba)</option>
      ${legacy ? `<option value="legacy" selected>Data sedia ada dalam pelayar ini (${legacy.teachers.length} guru)</option>` : ''}</select></label>
    <button class="pri" type="submit">Daftar sekolah</button>
  </form>`;
}

function joinForm() {
  const j = UI.join;
  const teachers = j ? j.teachers : [];
  return `<p class="mute" style="margin-top:0">Minta <b>kod sekolah</b> daripada Guru Besar / Pengetua (di halaman Pengguna).</p>
    <form data-form="join" class="auth-form">
      <div class="row"><label class="f" style="flex:1"><span>Kod sekolah</span><input name="code" value="${esc(UI.joinCode || '')}" placeholder="cth. K7Q2MD" style="text-transform:uppercase" required></label>
        <button type="button" data-act="checkCode" style="align-self:flex-end">Semak</button></div>
      ${j ? `<div class="notice info">${ic('check')} ${esc(j.school.name)} · ${SCHOOL_TYPES[j.school.type]}</div>
        <label class="f"><span>Nama anda dalam jadual</span><select name="teacherId"><option value="">— Nama saya tiada dalam senarai —</option>
          ${teachers.map(t => `<option value="${t.id}" ${t.taken ? 'disabled' : ''}>${esc(t.name)}${t.taken ? ' (sudah ada akaun)' : ''}</option>`).join('')}</select></label>
        <label class="f"><span>Nama paparan (kosongkan untuk guna nama di atas)</span><input name="name"></label>
        <label class="f"><span>E-mel</span><input name="email" type="email" autocomplete="username" required></label>
        <label class="f"><span>Kata laluan (min. 8 aksara)</span><input name="password" type="password" autocomplete="new-password" minlength="8" required></label>
        <button class="pri" type="submit">Daftar sebagai guru</button>` : ''}
    </form>`;
}

async function setupDemo() {
  let school = Auth.demoSchool();
  if (school) return school;
  school = { id: uid('sch'), name: 'SMK Contoh Harmoni', type: 'menengah', code: 'DEMO' + Math.random().toString(36).slice(2, 4).toUpperCase(), demo: true, createdAt: Date.now() };
  // Build the data first, so a failure never leaves a school without data.
  const s = schoolStarter('sample', school);
  const tid = n => s.teachers.find(t => t.name === n)?.id || null;
  seedDemoRph(s, tid('Nur Izzati Hassan'));
  Store.saveFor(school.id, s);
  const d = Auth._db();
  d.schools.push(school); Auth._put(d);
  for (const [name, email, role, tname, gpkTitle, pj] of DEMO_ACCOUNTS) {
    await Auth.seedUser({ schoolId: school.id, name, email, password: DEMO_PW, role, teacherId: tname ? tid(tname) : null, gpkTitle, pengurusJadual: pj });
  }
  return school;
}

/* ---------------- Pengguna (Ketua only) ---------------- */
PAGES.users = () => {
  const m = Auth.me, s = S(), list = Auth.users(m.school.id).sort((a, b) => a.name.localeCompare(b.name));
  const linked = Object.fromEntries(list.filter(u => u.teacherId).map(u => [u.teacherId, u.id]));
  const kRole = ketuaRole(m.school.type);
  const roleOpts = u => [[kRole, ROLE_LABEL[kRole]], ['gpk', 'GPK'], ['guru', 'Guru']].map(([v, l]) => opt(v, l, u.role === v)).join('');
  const teachers = sortByName(s.teachers);
  const tOpts = u => opt('', '— Tiada —', !u.teacherId) + teachers.map(t => `<option value="${t.id}" ${u.teacherId === t.id ? 'selected' : ''} ${linked[t.id] && linked[t.id] !== u.id ? 'disabled' : ''}>${esc(t.name)}</option>`).join('');
  const rows = list.map(u => `<tr class="${u.active ? '' : 'off'}">
    <td><b>${esc(u.name)}</b>${u.id === m.user.id ? ' <span class="tag acc">Anda</span>' : ''}<br><small>${esc(u.email)}</small></td>
    <td><select data-chg="userRole" data-id="${u.id}">${roleOpts(u)}</select>
      ${u.role === 'gpk' ? `<br><select data-chg="userGpk" data-id="${u.id}" style="margin-top:4px">${opt('', '— Jawatan GPK —', !u.gpkTitle)}${GPK_TITLES[m.school.type].map(g => opt(g, g, u.gpkTitle === g)).join('')}</select>` : ''}</td>
    <td>${u.pengurusJadual ? '<span class="tag acc">Pengurus Jadual</span>' : u.role === 'guru' ? '<small class="mute">—</small>' : '<small class="mute">Akses penuh</small>'}</td>
    <td><select data-chg="userTeacher" data-id="${u.id}" style="max-width:190px">${tOpts(u)}</select></td>
    <td><label class="chk"><input type="checkbox" data-chg="userActive" data-id="${u.id}" ${u.active ? 'checked' : ''}> Aktif</label></td>
    <td style="text-align:right"><button class="sm" data-act="userPw" data-id="${u.id}">${Auth.mode === 'cloud' ? 'Hantar pautan kata laluan' : 'Tukar kata laluan'}</button></td></tr>`).join('');
  return `
  <div class="head"><div><h1>Pengguna</h1><div class="mute">${esc(m.school.name)} · ${SCHOOL_TYPES[m.school.type]} · ${list.length} akaun</div></div></div>
  ${m.school.demo ? '<div class="notice info">Ini sekolah demo. Data dan akaun disimpan dalam pelayar ini sahaja.</div>' : ''}
  <div class="grid2">
    <div class="card"><h2>Kod sertai sekolah</h2>
      <div class="row"><span class="join-code">${esc(m.school.code)}</span><span class="spacer"></span><button data-act="copyCode">Salin</button><button data-act="newCode">Jana kod baharu</button></div>
      <p class="mute" style="margin:10px 0 0">Guru buka aplikasi, pilih <b>Sertai sekolah</b>, masukkan kod ini dan pilih nama sendiri. Akaun baharu bermula sebagai Guru. Jana kod baharu jika kod ini tersebar di luar sekolah.</p></div>
    <div class="card"><h2>Peranan</h2><table class="t" style="font-size:13px">
      <tr><td><b>${ROLE_LABEL[kRole]}</b></td><td>Semua fungsi, urus pengguna, lantik Pengurus Jadual</td></tr>
      <tr><td><b>GPK</b></td><td>Jadual, kehadiran, relief, semak RPH, semua RPT</td></tr>
      <tr><td><b>Guru + Pengurus Jadual</b></td><td>Jadual, kehadiran dan relief, serta fungsi guru</td></tr>
      <tr><td><b>Guru</b></td><td>Jadual sendiri, relief sendiri, RPH, RPT subjek sendiri</td></tr></table></div>
  </div>
  ${pjCard(list)}
  <div class="card"><table class="t"><tr><th>Pengguna</th><th>Peranan</th><th>Pengurus Jadual</th><th>Nama dalam jadual</th><th>Status</th><th></th></tr>${rows}</table>
    <p class="why" style="margin-top:10px">"Nama dalam jadual" memautkan akaun kepada guru dalam Data sekolah, supaya pengguna nampak jadual, relief dan RPH sendiri.</p></div>
  ${Auth.mode === 'cloud' ? '' : `<div class="card"><h2>Cipta akaun</h2>
    <form data-form="createUser"><div class="form">
      <label class="f"><span>Nama</span><input name="name" required></label>
      <label class="f"><span>E-mel</span><input name="email" type="email" required></label>
      <label class="f"><span>Kata laluan sementara</span><input name="password" type="text" minlength="8" required></label>
      <label class="f"><span>Peranan</span><select name="role">${opt('guru', 'Guru', true)}${opt('gpk', 'GPK')}${opt(kRole, ROLE_LABEL[kRole])}</select></label>
      <label class="f"><span>Nama dalam jadual</span><select name="teacherId">${opt('', '— Tiada —', true)}${teachers.filter(t => !linked[t.id]).map(t => opt(t.id, t.name)).join('')}</select></label>
    </div><div class="row" style="margin-top:12px"><button class="pri" type="submit">Cipta akaun</button><span class="mute">Beritahu pengguna e-mel dan kata laluan ini; mereka boleh minta anda menukarnya.</span></div></form></div>`}`;
};

/* ---- Pengurus Jadual (appointed by Guru Besar / Pengetua) ---- */
function pjCard(list) {
  const holders = list.filter(u => u.pengurusJadual);
  const eligible = list.filter(u => u.role === 'guru' && u.active && !u.pengurusJadual);
  const kLabel = ROLE_LABEL[ketuaRole(Auth.me.school.type)];
  const when = u => (u.pjAt ? new Date(u.pjAt).toLocaleDateString('ms-MY') : '');
  return `<div class="card pj-card">
    <div class="row" style="margin-bottom:6px"><h2 style="margin:0">Pengurus Jadual</h2><span class="tag">${holders.length} dilantik</span></div>
    <p class="mute" style="margin:0 0 12px">Guru yang dilantik boleh mengurus Data sekolah, Penjadualan, Kehadiran dan Relief. Hanya ${kLabel} boleh melantik, menukar atau membatalkan lantikan.</p>
    ${holders.length ? `<table class="t">${holders.map(u => `<tr><td><b>${esc(u.name)}</b><br><small>${esc(u.email)}</small></td>
      <td class="mute" style="font-size:12px">Dilantik ${when(u)}${u.pjBy ? ` oleh ${esc(u.pjBy)}` : ''}</td>
      <td style="text-align:right;white-space:nowrap"><button class="sm" data-act="pjChange" data-id="${u.id}" ${eligible.length ? '' : 'disabled title="Tiada guru lain untuk menggantikan"'}>⇄ Tukar guru</button>
        <button class="sm danger" data-act="pjRevoke" data-id="${u.id}">Batal lantikan</button></td></tr>`).join('')}</table>`
      : '<div class="empty" style="padding:16px">Belum ada Pengurus Jadual.</div>'}
    <form data-form="pjAppoint" class="row" style="margin-top:12px">
      <select name="userId" ${eligible.length ? '' : 'disabled'} style="min-width:260px">${eligible.length ? opt('', '— Pilih guru untuk dilantik —', true) + sortByName(eligible).map(u => opt(u.id, u.name)).join('') : opt('', 'Tiada guru lain yang aktif', true)}</select>
      <button class="pri" type="submit" ${eligible.length ? '' : 'disabled'}>+ Lantik</button>
    </form></div>`;
}
function pjChangeModal(fromId) {
  const list = Auth.users(Auth.me.school.id), from = list.find(u => u.id === fromId);
  const eligible = sortByName(list.filter(u => u.role === 'guru' && u.active && !u.pengurusJadual));
  openModal(`<h2>Tukar Pengurus Jadual</h2>
    <p class="mute">Lantikan <b>${esc(from.name)}</b> akan dibatalkan dan diberi kepada guru yang dipilih, serentak.</p>
    <form data-form="pjChange" data-from="${fromId}"><label class="f"><span>Ganti dengan</span>
      <select name="toId" required>${opt('', '— Pilih guru —', true)}${eligible.map(u => opt(u.id, u.name)).join('')}</select></label>
      <div class="row" style="margin-top:16px;justify-content:flex-end"><button type="button" data-act="closeModal">Batal</button><button class="pri" type="submit">Tukar</button></div></form>`);
}
async function pjDo(fn, msg) {
  try { const r = await fn(); closeModal(); toast(typeof msg === 'function' ? msg(r) : msg); }
  catch (e) { toast(e.message); }
  render();
}

async function userUpdate(id, patch, msg) {
  try { await Auth.updateUser(id, patch); toast(msg || 'Dikemas kini'); }
  catch (e) { toast(e.message); }
  render();
}

Object.assign(ACT, {
  authTab: el => { UI.authTab = el.dataset.tab; renderAuth(); },
  setupDemo: async el => { el.disabled = true; el.textContent = 'Menyediakan…'; await setupDemo(); renderAuth(); },
  demoLogin: el => authTry(() => Auth.login({ email: el.dataset.email, password: DEMO_PW })),
  checkCode: async () => {
    const code = $('#authView [name=code]').value.trim().toUpperCase();
    UI.joinCode = code;
    let found = null;
    try { found = await Auth.lookupCode(code); } catch (e) { return authErr(e.message); }
    UI.join = found;
    renderAuth();
    if (!found) authErr('Kod sekolah tidak dijumpai.');
  },
  forgotPw: async () => {
    const email = $('#authView [name=email]').value.trim() || prompt('E-mel akaun anda:');
    if (!email) return;
    try { await Auth.forgotPassword(email); authErr(`Jika ${email} berdaftar, pautan untuk menukar kata laluan telah dihantar.`, true); }
    catch (e) { authErr(e.message); }
  },
  copyCode: () => copyText(Auth.me.school.code),
  pjChange: el => pjChangeModal(el.dataset.id),
  pjRevoke: el => {
    const u = Auth.users(Auth.me.school.id).find(x => x.id === el.dataset.id);
    if (!confirm(`Batalkan lantikan ${u?.name} sebagai Pengurus Jadual? Akses jadual, kehadiran dan relief akan ditarik balik.`)) return;
    pjDo(() => Auth.revokePJ(el.dataset.id), 'Lantikan Pengurus Jadual dibatalkan');
  },
  newCode: async () => {
    if (!confirm('Jana kod baharu? Kod lama tidak boleh digunakan lagi.')) return;
    try { await Auth.newJoinCode(Auth.me.school.id); toast('Kod baharu dijana'); } catch (e) { toast(e.message); }
    render();
  },
  userPw: async el => {
    if (Auth.mode === 'cloud') {
      const u = Auth.users(Auth.me.school.id).find(x => x.id === el.dataset.id);
      if (!u || !confirm(`Hantar pautan untuk menukar kata laluan ke ${u.email}?`)) return;
      try { await Auth.setPassword(u.id); toast('Pautan dihantar'); } catch (e) { toast(e.message); }
      return;
    }
    const pw = prompt('Kata laluan baharu (min. 8 aksara):');
    if (pw == null) return;
    try { await Auth.setPassword(el.dataset.id, pw); toast('Kata laluan ditukar'); } catch (e) { toast(e.message); }
  },
});
Object.assign(CHG, {
  userRole: el => {
    const u = Auth.users(Auth.me.school.id).find(x => x.id === el.dataset.id);
    if (u?.pengurusJadual && el.value !== 'guru' && !confirm(`${u.name} ialah Pengurus Jadual. Menukar peranan akan membatalkan lantikan itu. Teruskan?`)) return render();
    userUpdate(el.dataset.id, { role: el.value, ...(el.value !== 'gpk' ? { gpkTitle: '' } : {}) }, 'Peranan dikemas kini');
  },
  userGpk: el => userUpdate(el.dataset.id, { gpkTitle: el.value }),
  userTeacher: el => userUpdate(el.dataset.id, { teacherId: el.value || null }, 'Pautan guru dikemas kini'),
  userActive: el => userUpdate(el.dataset.id, { active: el.checked }, el.checked ? 'Akaun diaktifkan' : 'Akaun dinyahaktifkan'),
});
Object.assign(SUBMIT, {
  pjAppoint: f => { if (!f.userId.value) return toast('Pilih guru dahulu.'); pjDo(() => Auth.appointPJ(f.userId.value), u => `${u.name} dilantik sebagai Pengurus Jadual`); },
  pjChange: f => pjDo(() => Auth.changePJ(f.dataset.from, f.toId.value), u => `Pengurus Jadual ditukar kepada ${u.name}`),
  login: f => authTry(() => Auth.login({ email: f.email.value, password: f.password.value })),
  register: f => authTry(async () => {
    if (f.password.value !== f.password2.value) throw new Error('Kata laluan tidak sama.');
    UI.pendingStart = f.start.value; // startApp() builds the starting data for the new school
    await Auth.registerSchool({ schoolName: f.schoolName.value, type: f.type.value, name: f.name.value, email: f.email.value, password: f.password.value });
  }),
  join: f => authTry(async () => {
    const tSel = f.teacherId, tName = tSel.value ? tSel.options[tSel.selectedIndex].text : '';
    await Auth.joinSchool({ code: f.code.value, name: f.name.value.trim() || tName, email: f.email.value, password: f.password.value, teacherId: tSel.value || null });
    UI.join = null; UI.joinCode = '';
  }),
  createUser: async f => {
    try {
      await Auth.createUser({ schoolId: Auth.me.school.id, name: f.name.value, email: f.email.value, password: f.password.value, role: f.role.value, teacherId: f.teacherId.value || null });
      toast('Akaun dicipta'); render();
    } catch (e) { toast(e.message); }
  },
});
