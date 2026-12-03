'use strict';
/* ==========================================================
   Jadual PPKI (Program Pendidikan Khas Integrasi).
   - "Jadual": the KP27 Pendidikan Khas timetable (ppki/jadual-kp2027.html)
     in a frame. Data in Supabase table ppki_data (ppki/ppki-sync.js).
   - "Pasukan PPKI": only GPK Pendidikan Khas marks PPKI teachers and
     picks ONE Penyelaras Jadual PPKI, who may edit. Other PPKI teachers
     and Guru Besar / Pengetua see the timetable read-only.
   ========================================================== */
NAV.splice(NAV.findIndex(n => n[0] === 'users'), 0, ['ppki', 'heart', 'Jadual PPKI', () => Auth.can('ppki')]);

PAGES.ppki = () => {
  const manage = Auth.can('ppkiManage'), tab = manage && UI.ppkiTab === 'team' ? 'team' : 'jadual';
  const edit = Auth.can('ppkiEdit');
  const tabs = manage ? `<div class="tabs">${[['jadual', 'Jadual'], ['team', 'Pasukan PPKI']].map(([k, l]) =>
    `<a class="${k === tab ? 'on' : ''}" data-act="ppkiTab" data-tab="${k}">${l}</a>`).join('')}</div>` : '';
  return `
  <div class="head"><div><h1>Jadual PPKI</h1><div class="mute">Program Pendidikan Khas Integrasi · ${edit ? 'boleh diubah' : 'paparan sahaja'}</div></div>
    ${tab === 'jadual' ? '<button class="sm" data-act="ppkiFull">Buka skrin penuh</button>' : ''}</div>
  ${tabs}
  ${tab === 'team' ? ppkiTeam() : `<iframe class="ppki-frame" src="ppki/jadual-kp2027.html" title="Jadual PPKI"></iframe>`}`;
};

function ppkiTeam() {
  const list = Auth.users(Auth.me.school.id).filter(u => u.active);
  const gurus = sortByName(list.filter(u => u.role === 'guru'));
  const members = gurus.filter(u => u.ppki), lead = members.find(u => u.ppkiIncharge);
  const others = sortByName(list.filter(u => u.role !== 'guru' && (['gb', 'pengetua'].includes(u.role) || u.gpkTitle === PPKI_GPK)));
  const when = u => (u.ppkiAt ? new Date(u.ppkiAt).toLocaleDateString('ms-MY') : '');
  return `
  <div class="card pj-card">
    <div class="row" style="margin-bottom:6px"><h2 style="margin:0">Penyelaras Jadual PPKI</h2><span class="tag">${lead ? '1 dilantik' : 'Belum dilantik'}</span></div>
    <p class="mute" style="margin:0 0 12px">Seorang guru PPKI boleh mengubah Jadual PPKI. Guru PPKI lain hanya boleh melihat. Hanya GPK Pendidikan Khas boleh melantik atau menukar.</p>
    ${lead ? `<table class="t"><tr><td><b>${esc(lead.name)}</b><br><small>${esc(lead.email)}</small></td>
      <td class="mute" style="font-size:12px">Dilantik ${when(lead)}${lead.ppkiBy ? ` oleh ${esc(lead.ppkiBy)}` : ''}</td>
      <td style="text-align:right"><button class="sm danger" data-act="ppkiClear">Batal lantikan</button></td></tr></table>` : ''}
    <form data-form="ppkiLead" class="row" style="margin-top:12px">
      <select name="userId" ${members.length ? '' : 'disabled'} style="min-width:260px">${members.length
        ? opt('', lead ? '— Tukar kepada —' : '— Pilih guru PPKI —', true) + members.filter(u => u !== lead).map(u => opt(u.id, u.name)).join('')
        : opt('', 'Tandakan ahli PPKI di bawah dahulu', true)}</select>
      <button class="pri" type="submit" ${members.length > (lead ? 1 : 0) ? '' : 'disabled'}>${lead ? 'Tukar penyelaras' : 'Lantik'}</button>
    </form>
  </div>
  <div class="card"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">Ahli PPKI</h2><span class="tag">${members.length} guru</span></div>
    <p class="mute" style="margin:0 0 12px">Tandakan guru yang mengajar di PPKI. Mereka boleh membuka Jadual PPKI. Untuk relief, tandakan juga guru itu sebagai PPKI dalam <b>Data sekolah → Guru</b> supaya relief PPKI dan perdana tidak bercampur.</p>
    ${gurus.length ? `<table class="t"><tr><th>Guru</th><th>Ahli PPKI</th><th>Peranan</th></tr>${gurus.map(u => `<tr>
      <td><b>${esc(u.name)}</b><br><small>${esc(u.email)}</small></td>
      <td><label class="chk"><input type="checkbox" data-chg="ppkiMember" data-id="${u.id}" ${u.ppki ? 'checked' : ''}> PPKI</label></td>
      <td>${u.ppkiIncharge ? '<span class="tag acc">Penyelaras</span>' : u.ppki ? '<small class="mute">Paparan sahaja</small>' : '<small class="mute">—</small>'}</td></tr>`).join('')}</table>`
      : '<div class="empty" style="padding:16px">Tiada akaun guru yang aktif.</div>'}
    ${others.length ? `<p class="why" style="margin-top:10px">Boleh membuka tanpa perlu ditanda: ${others.map(u => `${esc(u.name)} (${u.gpkTitle === PPKI_GPK ? 'urus &amp; ubah' : 'paparan sahaja'})`).join(', ')}.</p>` : ''}
  </div>`;
}

async function ppkiDo(fn, msg) {
  try { await fn(); toast(msg); } catch (e) { toast(e.message); }
  render();
}

Object.assign(ACT, {
  ppkiFull: () => window.open('ppki/jadual-kp2027.html', '_blank', 'noopener'),
  ppkiTab: el => { UI.ppkiTab = el.dataset.tab; render(); },
  ppkiClear: () => {
    if (!confirm('Batalkan lantikan Penyelaras Jadual PPKI? Guru itu hanya boleh melihat jadual selepas ini.')) return;
    ppkiDo(() => Auth.clearPpkiIncharge(), 'Lantikan penyelaras dibatalkan');
  },
});
Object.assign(CHG, {
  ppkiMember: el => {
    const u = Auth.users(Auth.me.school.id).find(x => x.id === el.dataset.id);
    if (!el.checked && u?.ppkiIncharge && !confirm(`${u.name} ialah Penyelaras Jadual PPKI. Membuang ahli ini juga membatalkan lantikan itu. Teruskan?`)) return render();
    ppkiDo(() => Auth.setPpkiMember(el.dataset.id, el.checked), el.checked ? 'Ditambah ke pasukan PPKI' : 'Dibuang daripada pasukan PPKI');
  },
});
Object.assign(SUBMIT, {
  ppkiLead: f => {
    if (!f.userId.value) return toast('Pilih guru dahulu.');
    ppkiDo(() => Auth.setPpkiIncharge(f.userId.value), 'Penyelaras Jadual PPKI dilantik');
  },
});
