/* =========================================================================
 * TadbirHub · Jadual PPKI sync (replaces the KP27 Firebase cloud-sync.js)
 * -------------------------------------------------------------------------
 * - No Supabase in js/config.js (local demo): the page keeps using this
 *   browser's localStorage; edit rights come from the TadbirHub page around it.
 * - Supabase: data lives in table ppki_data (one row per school). The server
 *   decides who may read (PPKI team, GPK Pendidikan Khas, GB / Pengetua) and
 *   who may write (GPK Pendidikan Khas, Penyelaras Jadual PPKI only).
 *   Other PPKI teachers and GB / Pengetua see the schedule read-only.
 * - The stream choice (Rendah / Sederhana) stays personal, as in KP27.
 * ========================================================================= */
(function () {
  'use strict';

  const cfg = window.TADBIR_CONFIG || {};
  const cloudOn = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const host = (() => { try { return window.parent !== window ? window.parent : null; } catch (e) { return null; } })();
  const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  const SDK_SRI = 'sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o';
  const origSave = window.saveAllToStorage;

  let sb = null, schoolId = null, access = { view: false, edit: false };
  let lastJson = null, timer = null, saving = false, again = false, ready = false;

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cloudJson = () => JSON.stringify(Object.assign({}, appData, { selectedStream: null }));

  /* ---------- UI: gate, status pill, read-only banner ---------- */
  function buildUi() {
    const gate = document.createElement('div');
    gate.id = 'ppkiGate';
    gate.className = 'fixed inset-0 z-[90] bg-slate-900/70 flex items-center justify-center p-4';
    gate.innerHTML = `
      <div class="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 text-center">
        <h2 class="font-display font-bold text-lg text-slate-900">Jadual PPKI</h2>
        <p id="ppkiGateMsg" class="text-xs text-slate-600 mt-2 leading-relaxed">Sedang memuat…</p>
      </div>`;
    document.body.appendChild(gate);
    const pill = document.createElement('div');
    pill.id = 'ppkiStatus';
    pill.className = 'hidden fixed bottom-4 left-4 z-[65] items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-md text-[11px] text-slate-600';
    pill.innerHTML = '<span id="ppkiDot" class="w-2 h-2 rounded-full bg-slate-400"></span><span id="ppkiText"></span>';
    document.body.appendChild(pill);
  }
  function showGate(msg) { document.getElementById('ppkiGate').classList.remove('hidden'); document.getElementById('ppkiGateMsg').innerHTML = msg; }
  function hideGate() { document.getElementById('ppkiGate').classList.add('hidden'); }
  function setStatus(state, text) {
    const pill = document.getElementById('ppkiStatus');
    pill.classList.remove('hidden'); pill.classList.add('flex');
    const colors = { ok: 'bg-emerald-500', saving: 'bg-amber-500', error: 'bg-rose-500', idle: 'bg-slate-400' };
    document.getElementById('ppkiDot').className = 'w-2 h-2 rounded-full ' + (colors[state] || colors.idle);
    document.getElementById('ppkiText').textContent = text;
  }
  /** Viewers: hide the controls that write data. The server refuses writes anyway. */
  function readOnly() {
    const st = document.createElement('style');
    st.textContent = '#btnSaveAll,#btnImportBackupJSON,#btnResetDefaultData,#btnClearCurrentClass,#btnSlotTimes{display:none!important}';
    document.head.appendChild(st);
    const bar = document.createElement('div');
    bar.className = 'fixed top-0 inset-x-0 z-[70] text-center text-[11px] py-1 bg-amber-100 text-amber-900 border-b border-amber-200';
    bar.textContent = 'Paparan sahaja. Hanya Penyelaras Jadual PPKI dan GPK Pendidikan Khas boleh mengubah jadual ini.';
    document.body.appendChild(bar);
  }

  /* ---------- apply data from the server ---------- */
  function rerender() {
    if (typeof renderSchoolLogo === 'function') renderSchoolLogo();
    if (currentStep === 0) renderStep0();
    else if (currentStep === 1) renderStep1();
    else if (currentStep === 2) renderStep2();
  }
  function applyRemote(data) {
    const keepStream = appData.selectedStream;
    if (data && data.streams) appData = data;
    else { const logo = appData.schoolLogo; appData = getEmptyAppData(); if (logo) appData.schoolLogo = logo; }
    appData.selectedStream = keepStream;
    lastJson = cloudJson();
    ensureTeachersArraySynced();
    if (activeClassId) {
      const gd = getGradeData(activeGradeId);
      if (!gd || !gd.classes.some(c => c.id === activeClassId)) activeClassId = gd && gd.classes.length ? gd.classes[0].id : null;
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); } catch (e) { /* ignore */ }
    rerender();
  }
  async function fetchRemote(notify) {
    const { data, error } = await sb.from('ppki_data').select('data, updated_at').eq('school_id', schoolId).maybeSingle();
    if (error) throw error;
    const remote = data && data.data && data.data.streams ? data.data : null;
    const json = remote ? JSON.stringify(Object.assign({}, remote, { selectedStream: null })) : null;
    if (json === lastJson) return;
    if (ready && (timer || saving)) return; // local edits waiting: do not overwrite them
    applyRemote(remote);
    if (notify) showToast('Jadual PPKI dikemas kini oleh pengguna lain.', 'info');
  }

  /* ---------- save to the server ---------- */
  async function writeNow() {
    timer = null;
    if (!ready || !access.edit) return;
    if (saving) { again = true; return; }
    const json = cloudJson();
    if (json === lastJson) { setStatus('ok', 'Disegerakkan'); return; }
    saving = true; setStatus('saving', 'Menyimpan…');
    const { error } = await sb.from('ppki_data').upsert({ school_id: schoolId, data: JSON.parse(json) }, { onConflict: 'school_id' });
    saving = false;
    if (error) { setStatus('error', 'Gagal simpan ke pelayan'); showToast('Gagal simpan: ' + error.message, 'error'); }
    else { lastJson = json; setStatus('ok', 'Disegerakkan'); }
    if (again) { again = false; writeNow(); }
  }
  function queue() { clearTimeout(timer); timer = setTimeout(writeNow, 700); }

  let reverting = false;
  window.saveAllToStorage = function (silent) {
    if (!access.edit) {
      // KP27 auto-saves inside its render functions (e.g. renderStep1), and undoing re-renders:
      // only undo when the data really changed, and never from inside an undo.
      if (reverting) return;
      const changed = ready && lastJson !== null && cloudJson() !== lastJson;
      if (changed) {
        reverting = true;
        try { applyRemote(JSON.parse(lastJson)); } finally { reverting = false; }
      }
      if (silent !== true || changed) showToast('Paparan sahaja: anda tidak boleh mengubah Jadual PPKI.', 'error');
      return;
    }
    origSave(silent);
    if (cloudOn && ready) queue();
  };

  /* ---------- start ---------- */
  function loadSdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = SDK; s.integrity = SDK_SRI; s.crossOrigin = 'anonymous';
      s.onload = () => res(); s.onerror = () => rej(new Error('Tidak dapat memuatkan Supabase.'));
      document.head.appendChild(s);
    });
  }
  /** Reuse the TadbirHub page's client when embedded, so only one client refreshes the session. */
  async function client() {
    const hub = host && host.TadbirHub, shared = hub && hub.cloud && hub.cloud.on && hub.cloud.client;
    if (shared) return shared;
    await loadSdk();
    return window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  }
  const back = '<a class="text-blue-600 underline" href="../index.html" target="_top">Kembali ke TadbirHub</a>';

  async function startCloud() {
    buildUi();
    try {
      sb = await client();
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return showGate('Sila log masuk ke TadbirHub dahulu. ' + back);
      const r = await sb.rpc('ppki_access');
      if (r.error) throw r.error;
      access = r.data || {};
      schoolId = access.school;
      if (!access.view || !schoolId) return showGate('Jadual PPKI hanya untuk ahli PPKI, GPK Pendidikan Khas dan Guru Besar / Pengetua. ' + back);
      await fetchRemote(false);
      ready = true;
      hideGate();
      if (!access.edit) readOnly();
      setStatus('ok', access.edit ? 'Disegerakkan' : 'Paparan sahaja');
      const refresh = () => { if (document.visibilityState === 'visible') fetchRemote(true).catch(() => setStatus('error', 'Ralat sambungan')); };
      document.addEventListener('visibilitychange', refresh);
      setInterval(refresh, 60000);
      window.addEventListener('beforeunload', e => { if (timer || saving) { writeNow(); e.preventDefault(); e.returnValue = ''; } });
    } catch (e) {
      showGate('Ralat: ' + esc(e.message || e) + '<br>' + back);
    }
  }

  function startLocal() {
    const a = host && host.TadbirHub && host.TadbirHub.auth;
    if (!a || !a.current || !a.current()) { access = { view: true, edit: true }; return; } // opened on its own: plain KP27
    access = { view: a.can('ppki'), edit: a.can('ppkiEdit') };
    if (!access.view) { buildUi(); return showGate('Jadual PPKI hanya untuk ahli PPKI. ' + back); }
    ready = true;
    if (!access.edit) window.addEventListener('DOMContentLoaded', () => {
      readOnly();
      lastJson = cloudJson();
    });
  }

  if (cloudOn) {
    // The server is the source of truth: drop any copy left in this browser before KP27 reads it.
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
    window.addEventListener('DOMContentLoaded', startCloud);
  }
  else startLocal();
})();
