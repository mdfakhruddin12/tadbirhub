'use strict';
/* ==========================================================
   Google Classroom + Google Drive connection (option A).

   Google only lets the app that CREATED a Classroom assignment attach
   files to it and turn it in. JPN creates its own assignments, so the
   site does the parts it is allowed to do:
     1. makes the RPH / RPT document in the teacher's own Google Drive
        (scope drive.file: the site can only see files it made);
     2. finds the JPN class and the right assignment, and opens it;
     3. after the teacher attaches the file and presses "Serahkan",
        reads the submission back to confirm it was turned in.

   Two back-ends share one interface:
     GC.real : Google Identity Services token client + REST calls
     GC.sim  : simulation for previewing without a Google Cloud project
   ========================================================== */
const GC = (() => {
  const SCOPES = [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/classroom.courses.readonly',
    'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  ].join(' ');
  const SUB_STATE = { NEW: 'Belum diserahkan', CREATED: 'Belum diserahkan', TURNED_IN: 'Diserahkan', RETURNED: 'Dipulangkan oleh guru kelas', RECLAIMED_BY_STUDENT: 'Penyerahan dibatalkan' };
  const fail = msg => { throw new Error(msg); };

  /* ---------------- real Google back-end ---------------- */
  let gisPromise = null, tok = null; // { access_token, exp, clientId }
  function loadGis() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    if (!gisPromise) gisPromise = new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true;
      sc.onload = () => res(); sc.onerror = () => { gisPromise = null; rej(new Error('Tidak dapat memuatkan Google Sign-In. Semak sambungan internet.')); };
      document.head.appendChild(sc);
    });
    return gisPromise;
  }
  /** Asks Google for an access token (opens Google's own sign-in popup the first time). */
  async function token(clientId) {
    if (!clientId) fail('Client ID Google belum ditetapkan dalam Tetapan.');
    if (tok && tok.clientId === clientId && tok.exp > Date.now() + 60e3) return tok.access_token;
    await loadGis();
    return new Promise((res, rej) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId, scope: SCOPES,
        callback: r => {
          if (r.error) return rej(new Error(r.error_description || r.error));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, ...SCOPES.split(' '))) return rej(new Error('Sila benarkan semua akses yang diminta (Drive dan Classroom) supaya fail boleh disediakan.'));
          tok = { access_token: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000, clientId };
          res(tok.access_token);
        },
        error_callback: e => rej(new Error(e?.type === 'popup_closed' ? 'Tetingkap log masuk Google ditutup.' : e?.type === 'popup_failed_to_open' ? 'Pelayar menyekat tetingkap log masuk Google. Benarkan pop-up untuk laman ini.' : (e?.message || 'Log masuk Google gagal.'))),
      });
      client.requestAccessToken();
    });
  }
  async function api(cfg, url, opts = {}) {
    const t = await token(cfg.clientId);
    const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${t}`, ...(opts.headers || {}) } });
    if (r.status === 204) return null;
    const isJson = (r.headers.get('content-type') || '').includes('json');
    if (!r.ok) {
      const body = isJson ? await r.json().catch(() => ({})) : {};
      const msg = body.error?.message || r.statusText;
      if (r.status === 401) tok = null;
      if (r.status === 403 && /scope|permission/i.test(msg)) fail('Google menolak akses (403). Pastikan API Classroom dan Drive diaktifkan dalam projek Google Cloud, dan akaun ini dibenarkan (pengguna ujian / kelulusan pentadbir DELIMa).');
      if (r.status === 404) fail('Tidak dijumpai di Google Classroom. Pastikan anda ahli kelas itu dan tugasan masih wujud.');
      fail(`Google: ${msg}`);
    }
    return opts.raw ? r : isJson ? r.json() : r.text();
  }
  const CR = 'https://classroom.googleapis.com/v1', DR = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';

  function multipart(meta, body, type) {
    const b = 'jp' + Math.random().toString(36).slice(2);
    return {
      headers: { 'Content-Type': `multipart/related; boundary=${b}` },
      body: new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, body, `\r\n--${b}--`]),
    };
  }
  const real = {
    name: 'google',
    preload: () => loadGis().catch(() => {}),
    signedIn: cfg => !!(tok && tok.clientId === cfg.clientId && tok.exp > Date.now()),
    signIn: cfg => token(cfg.clientId),
    signOut() { if (tok && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(tok.access_token, () => {}); tok = null; },
    async courses(cfg) {
      const d = await api(cfg, `${CR}/courses?courseStates=ACTIVE&pageSize=100`);
      return (d.courses || []).map(c => ({ id: c.id, name: c.name, section: c.section || '', link: c.alternateLink }));
    },
    async works(cfg, courseId) {
      const d = await api(cfg, `${CR}/courses/${encodeURIComponent(courseId)}/courseWork?orderBy=updateTime%20desc&pageSize=60`);
      return (d.courseWork || []).filter(w => w.workType === 'ASSIGNMENT').map(w => ({ id: w.id, title: w.title, link: w.alternateLink, due: w.dueDate ? `${w.dueDate.day}/${w.dueDate.month}/${w.dueDate.year}` : '' }));
    },
    /** The signed-in user's own submission for an assignment. */
    async submission(cfg, courseId, workId) {
      const d = await api(cfg, `${CR}/courses/${encodeURIComponent(courseId)}/courseWork/${encodeURIComponent(workId)}/studentSubmissions?userId=me`);
      const x = (d.studentSubmissions || [])[0];
      if (!x) fail('Akaun Google ini bukan pelajar dalam kelas itu, jadi tiada penyerahan. Log masuk dengan akaun yang didaftarkan oleh JPN.');
      return { state: x.state, label: SUB_STATE[x.state] || x.state, link: x.alternateLink, fileIds: (x.assignmentSubmission?.attachments || []).map(a => a.driveFile?.id).filter(Boolean) };
    },
    /** Upload an HTML document; Drive converts it to a Google Doc, optionally exported to PDF. */
    async upload(cfg, name, html, format) {
      const docMeta = { name, mimeType: 'application/vnd.google-apps.document', description: 'Disediakan oleh Jadual Pintar' };
      const m = multipart(docMeta, html, 'text/html; charset=UTF-8');
      const doc = await api(cfg, `${UP}/files?uploadType=multipart&fields=id,name,webViewLink`, { method: 'POST', ...m });
      if (format !== 'pdf') return { id: doc.id, name: doc.name, link: doc.webViewLink };
      const pdf = await (await api(cfg, `${DR}/files/${doc.id}/export?mimeType=application/pdf`, { raw: true })).blob();
      const p = multipart({ name: `${name}.pdf`, mimeType: 'application/pdf', description: 'Disediakan oleh Jadual Pintar' }, pdf, 'application/pdf');
      const file = await api(cfg, `${UP}/files?uploadType=multipart&fields=id,name,webViewLink`, { method: 'POST', ...p });
      await api(cfg, `${DR}/files/${doc.id}`, { method: 'DELETE' }).catch(() => {});
      return { id: file.id, name: file.name, link: file.webViewLink };
    },
  };

  /* ---------------- simulation back-end ---------------- */
  const SIM_KEY = 'jp-gc-sim-v1';
  const simDb = () => { try { return JSON.parse(localStorage.getItem(SIM_KEY)) || { subs: {} }; } catch { return { subs: {} }; } };
  const simPut = d => localStorage.setItem(SIM_KEY, JSON.stringify(d));
  const simFiles = {}; // id -> blob URL (this tab only)
  let simIn = false;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const sim = {
    name: 'sim',
    preload() {},
    signedIn: () => simIn,
    async signIn() { await wait(250); simIn = true; return 'sim'; },
    signOut() { simIn = false; },
    async courses() {
      await wait(200);
      return [
        { id: 'sim-jpn', name: 'JPN · Penghantaran RPH & RPT (simulasi)', section: 'Unit Pengurusan Akademik', link: '' },
        { id: 'sim-ppd', name: 'PPD · Pemantauan PdP (simulasi)', section: '', link: '' },
      ];
    },
    /** A weekly "RPH Minggu N" assignment around the current week, plus one standing RPT assignment. */
    async works(cfg, courseId, ctx = {}) {
      await wait(200);
      const now = ctx.week || 1, y = new Date().getFullYear();
      const list = [];
      for (let n = now + 1; n >= Math.max(1, now - 3); n--) list.push({ id: `${courseId}-rph-${n}`, title: `RPH Minggu ${n}`, link: '', due: '' });
      list.push({ id: `${courseId}-rpt-${y}`, title: `RPT ${y} (semua subjek)`, link: '', due: '' });
      return list;
    },
    async submission(cfg, courseId, workId) {
      await wait(200);
      const x = simDb().subs[`${courseId}|${workId}`] || { state: 'CREATED', fileIds: [] };
      return { ...x, label: SUB_STATE[x.state], link: '' };
    },
    async upload(cfg, name, html) {
      await wait(400);
      const id = uid('simfile');
      simFiles[id] = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      return { id, name, link: simFiles[id] };
    },
    /** Stands in for the teacher pressing "Tambah > Google Drive" and "Serahkan" in Classroom. */
    turnIn(courseId, workId, fileId) { const d = simDb(); d.subs[`${courseId}|${workId}`] = { state: 'TURNED_IN', fileIds: [fileId] }; simPut(d); },
    unsubmit(courseId, workId) { const d = simDb(); d.subs[`${courseId}|${workId}`] = { state: 'RECLAIMED_BY_STUDENT', fileIds: [] }; simPut(d); },
  };

  const backend = cfg => (cfg?.mode === 'google' ? real : cfg?.mode === 'sim' ? sim : null);
  return { SCOPES, SUB_STATE, real, sim, backend };
})();
