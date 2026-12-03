'use strict';
/* ==========================================================
   Class and teacher timetable printouts in the school template style
   (big class name on top, school name + address, numbered periods
   with their times, merged multi-period cells: subject in the middle,
   teacher at the bottom right, R-E-H-A-T down the break column,
   print date in the footer). One class per A4 landscape page.

   Used by TadbirHub Penjadualan (js/ui.js) and Jadual PPKI
   (ppki/jadual-kp2027.html). Plain data in, HTML document out:

   TTPrint.doc({
     title: 'Jadual Kelas',                 // browser tab / PDF file name
     footerRight: 'TadbirHub',
     pages: [{
       heading: 'TINGKATAN 1 (PKS UKM)',
       school: { name, address, logo },     // logo: data:image/... or ''
       slots: [{ num: '1', time: '7:00 - 7:30', recess: false }],
       days: [{ label: 'Mo', cells: [        // cells cover every slot once
         { span: 2, kind: 'lesson', main: 'PI/PM', sub: 'AMNAH', time: '' },  // class page: teacher bottom-right
         { span: 4, kind: 'lesson', main: 'UPM', tag: 'ASM' },  // teacher page: subject top-left; a line break in main = new line
         { kind: 'recess', main: 'R' },      // also: 'empty', 'blank' (black), 'blocked' (grey)
       ] }],
     }],
   })
   ========================================================== */
const TTPrint = (() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeLogo = v => (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v || '') ? v : '');
  /** "07:30" or "7.30" -> "7:30" */
  const hm = t => String(t || '').trim().replace('.', ':').replace(/^0(\d)/, '$1');
  const range = (a, b) => (a || b ? `${hm(a)} - ${hm(b)}` : '');
  const REHAT = ['R', 'E', 'H', 'A', 'T', 'Y', 'Z'];

  /** Text size: shrink long text (e.g. many teachers or classes) to fit the cell. */
  function mainSize(text, span, slots = 11) {
    const lines = String(text).split('\n'), n = Math.max(1, ...lines.map(l => l.length)), room = span * 8;
    let size;
    if (lines.length > 3) size = lines.length > 5 ? 9.5 : 11;
    else if (n <= room * 0.45) size = lines.length > 1 ? 17 : 24;
    else if (n <= room) size = 17;
    else if (n <= room * 1.5) size = 13;
    else if (n <= room * 2.2) size = 11;
    else size = 8.5;
    // keep the longest single word inside the cell width (A4 landscape grid is roughly 900-950 px wide)
    const word = Math.max(1, ...String(text).split(/\s+/).map(w => w.length));
    const avail = span * (860 / Math.max(1, slots)) - 10;
    return Math.max(6.5, Math.min(size, Math.floor((avail / (word * 0.72)) * 2) / 2));
  }

  function cellHtml(c, slots, an) {
    const span = Math.max(1, c.span || 1), cs = span > 1 ? ` colspan="${span}"` : '';
    if (an && c.kind === 'lesson') { // analysis layout: subject large top-left, class small in the middle
      return `<td class="ls"${cs}><div class="in an">
          <div class="big" style="font-size:${Math.min(22, mainSize(c.tag || '', span, slots))}px">${esc(c.tag || '')}</div>
          ${c.time ? `<div class="tm r">${esc(c.time)}</div>` : ''}
          <div class="sm">${esc(c.main || '').replace(/\n/g, '<br>')}</div></div></td>`;
    }
    switch (c.kind) {
      case 'recess': return `<td class="rc"${cs}>${esc(c.main || '')}</td>`;
      case 'blank': return `<td class="bk"${cs}></td>`;
      case 'blocked': return `<td class="bl"${cs}></td>`;
      case 'lesson': return `<td class="ls"${cs}><div class="in">
          ${c.tag ? `<div class="tg">${esc(c.tag)}</div>` : ''}
          ${c.time ? `<div class="tm${c.tag ? ' r' : ''}">${esc(c.time)}</div>` : ''}
          <div class="mn" style="font-size:${mainSize(c.main || '', span, slots)}px">${esc(c.main || '').replace(/\n/g, '<br>')}</div>
          ${c.sub ? `<div class="sb">${esc(c.sub)}</div>` : ''}</div></td>`;
      default: return `<td class="em"${cs}>${c.time ? `<div class="in"><div class="tm">${esc(c.time)}</div></div>` : ''}</td>`;
    }
  }

  function analysisHtml(a) {
    return `<aside class="ana"><div class="ah"><span>Subjek</span><span>Jumlah</span></div>
      <div class="al">${(a.rows || []).map(r => `<div class="ar"><span>${esc(r.name)}</span><span>${esc(r.total)}</span></div>`).join('') || '<div class="ar"><span>Tiada subjek</span><span></span></div>'}</div>
      <div class="af"><span>Bil. Pelajaran/Minggu</span><span>${esc(a.total ?? '')}</span></div></aside>`;
  }

  function pageHtml(p, footerRight, dateStr, last) {
    const logo = safeLogo(p.school?.logo), an = !!p.analysis;
    const schoolLine = [p.school?.name, String(p.school?.address || '').replace(/\s*\n\s*/g, ', ')].filter(Boolean).join(', ');
    return `<section class="pg${last ? '' : ' br'}${an ? ' anp' : ''}">
      <header>${logo ? `<img class="lg" src="${logo}" alt="">` : ''}<h1>${esc(p.heading)}</h1>${p.subheading ? `<div class="sh">${esc(p.subheading)}</div>` : ''}</header>
      <div class="sc">${esc(schoolLine)}</div>
      <div class="frame">
      <table class="tt"><colgroup><col class="dc">${p.slots.map(s => `<col${s.recess ? ' class="rcc"' : ''}>`).join('')}</colgroup>
        <thead><tr><th class="cn"></th>${p.slots.map(s => s.recess ? '<th class="rh"></th>'
          : `<th><div class="nm">${esc(s.num)}</div><div class="tt2">${esc(s.time)}</div></th>`).join('')}</tr></thead>
        <tbody>${p.days.map(d => `<tr><th class="dy">${an ? `<span class="vt">${esc(d.full || d.label)}</span>` : esc(d.label)}</th>${d.cells.map(c => cellHtml(c, p.slots.length, an)).join('')}</tr>`).join('')}</tbody>
      </table>${an ? analysisHtml(p.analysis) : ''}</div>
      <footer><span>Jadual waktu terjana: ${dateStr}</span><span>${esc(footerRight || '')}</span></footer>
    </section>`;
  }

  function doc({ title = 'Jadual Kelas', pages = [], footerRight = 'TadbirHub', autoPrint = true } = {}) {
    const d = new Date(), dateStr = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
    return `<!doctype html><html lang="ms"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
      @page { size: A4 landscape; margin: 8mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
      .pg { width: 100%; max-width: 1100px; margin: 0 auto 24px; display: flex; flex-direction: column; height: 186mm; }
      .br { page-break-after: always; break-after: page; }
      header { position: relative; text-align: center; min-height: 44px; }
      header h1 { margin: 0; font-size: 34px; font-weight: 400; letter-spacing: .5px; line-height: 44px; }
      .lg { position: absolute; left: 0; top: 0; height: 44px; max-width: 90px; object-fit: contain; }
      .sc { font-size: 11px; margin: 2px 0 2px; min-height: 13px; }
      table.tt { width: 100%; border-collapse: collapse; table-layout: fixed; flex: 1; border: 1.5px solid #000; }
      .tt th, .tt td { border: 1px solid #000; padding: 0; text-align: center; vertical-align: middle; }
      col.dc { width: 78px; } col.rcc { width: 6.5%; }
      thead th { height: 54px; font-weight: 400; }
      .nm { font-size: 18px; line-height: 1.2; }
      .tt2 { font-size: 8px; margin-top: 4px; }
      th.dy { font-size: 32px; font-weight: 400; }
      td.rc { font-size: 22px; }
      td.bk { background: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      td.bl { background: #d9d9d9; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      td.ls, td.em { position: relative; height: 1px; }
      .in { position: relative; height: 100%; min-height: 64px; display: flex; align-items: center; justify-content: center; padding: 10px 4px 14px; }
      .mn { line-height: 1.15; overflow-wrap: anywhere; }
      .sb { position: absolute; right: 4px; bottom: 2px; font-size: 9px; text-transform: uppercase; max-width: calc(100% - 8px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .tm { position: absolute; left: 3px; top: 2px; font-size: 7.5px; color: #333; }
      .tm.r { left: auto; right: 3px; }
      .tg { position: absolute; left: 4px; top: 2px; font-size: 9px; text-transform: uppercase; max-width: 60%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .frame { flex: 1 1 0; display: flex; min-height: 0; }
      .frame table.tt { flex: 1; height: 100%; }
      /* analysis layout ("Analisis Jadual Waktu Guru") */
      .anp header { min-height: 0; }
      .anp header h1 { font-size: 20px; font-weight: 700; line-height: 30px; }
      .sh { font-size: 12px; text-transform: uppercase; margin-top: 4px; }
      .anp col.dc { width: 34px; }
      .anp th.dy { font-size: 13px; }
      .vt { writing-mode: vertical-rl; transform: rotate(180deg); display: inline-block; }
      .in.an { display: block; text-align: center; padding: 30px 4px 6px; }
      .big { position: absolute; left: 4px; top: 2px; line-height: 1.1; text-align: left; white-space: nowrap; max-width: calc(100% - 6px); overflow: hidden; }
      .sm { font-size: 8.5px; text-transform: uppercase; line-height: 1.2; overflow-wrap: anywhere; }
      .ana { width: 205px; flex: none; border: 1.5px solid #000; border-left: 0; display: flex; flex-direction: column; font-size: 10px; }
      .ana span:first-child { flex: 1; padding: 2px 4px; text-transform: uppercase; }
      .ana span:last-child { width: 60px; border-left: 1px solid #000; padding: 2px 4px; }
      .ah, .ar, .af { display: flex; }
      .ah { height: 54px; align-items: center; border-bottom: 1px solid #000; }
      .ah span { height: 100%; display: flex; align-items: center; text-transform: none !important; }
      .ar { border-bottom: 1px solid #000; }
      .al { flex: 1; }
      .af { border-top: 1px solid #000; }
      .af span:first-child { text-transform: none; }
      footer { display: flex; justify-content: space-between; font-size: 10px; margin-top: 3px; }
      @media screen { body { background: #eee; padding: 16px; } .pg { background: #fff; padding: 10mm; height: calc(186mm + 20mm); box-shadow: 0 2px 10px #0002; } }
    </style></head><body>
      ${pages.map((p, i) => pageHtml(p, footerRight, dateStr, i === pages.length - 1)).join('')}
      ${autoPrint ? '<script>window.onload = function () { setTimeout(function () { window.print(); }, 300); };<\/script>' : ''}
    </body></html>`;
  }

  /** Opens the document in a new tab (call from a click so it is not blocked). */
  function open(opts) {
    const w = window.open('', '_blank');
    if (!w) { alert('Pop-up disekat. Benarkan pop-up untuk laman ini, kemudian cuba lagi.'); return null; }
    w.document.write(doc(opts)); w.document.close();
    return w;
  }

  return { doc, open, hm, range, REHAT };
})();
