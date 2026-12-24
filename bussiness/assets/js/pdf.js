// Client-side PDF generation for invoices and quotations (jsPDF + autoTable, loaded on demand).
const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'
];
import { FONTS, asset, contrast, fontsOf, mix, onColor, palette, rgb } from './brands.js';
import { lineNet, lineOff, percentOf, savedRows } from './line-discount.js';
let loading;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load the PDF library. Check your internet connection and try again.'));
    document.head.append(s);
  });
}
function ensureLibs() {
  if (!loading) loading = (async () => { for (const src of LIBS) await loadScript(src); })().catch(e => { loading = null; throw e; });
  return loading;
}

// Colours and fonts of the business the document belongs to. Set by useLook() before anything is drawn.
let ACCENT, INK, MUTED, LINE, BOX, BAR, ON_BAR, HEAD = 'helvetica', BODY = 'helvetica';
const RED = [190, 30, 30], fontFiles = {};
async function fontFile(name) {
  const file = FONTS[name]?.file; if (!file) return null;
  return fontFiles[file] ||= (async () => {
    const load = async w => { const res = await fetch(new URL(`../fonts/${file}-${w}.ttf`, import.meta.url)); if (!res.ok) throw new Error('font'); const b = new Uint8Array(await res.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
    try { return { normal: await load(400), bold: await load(700) }; } catch (_) { delete fontFiles[file]; return null; }
  })();
}
// The brand fonts only contain Latin letters. A document with other scripts keeps the built-in font, as before.
const latin = v => { try { return !/[^\u0000-\u024f\u2000-\u206f\u20a0-\u20bf\u2122\u2212]/.test(JSON.stringify(v)); } catch (_) { return false; } };
async function useLook(pdf, biz, data) {
  const c = palette(biz), dark = k => contrast(k, '#ffffff') >= 3 ? k : mix(k, '#000000', .55);
  BAR = rgb(c.document); ON_BAR = rgb(onColor(c.document)); ACCENT = rgb(dark(c.document));
  INK = rgb(contrast(c.text, '#ffffff') >= 7 ? c.text : '#1c2b51'); MUTED = rgb(contrast(c.muted, '#ffffff') >= 4.5 ? c.muted : '#5f6b8a');
  LINE = rgb(mix('#ffffff', c.text, .13)); BOX = rgb(mix('#ffffff', c.background, .6));
  HEAD = BODY = 'helvetica'; const f = fontsOf(biz), ok = latin(data);
  for (const [role, name] of [['h', f.heading], ['b', f.body]]) {
    const file = ok && await fontFile(name); if (!file) continue;
    const id = FONTS[name].file;
    for (const style of ['normal', 'bold']) { pdf.addFileToVFS(`${id}-${style}.ttf`, file[style]); pdf.addFont(`${id}-${style}.ttf`, id, style); }
    if (role === 'h') HEAD = id; else BODY = id;
  }
}
const fmtDate = d => d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';


/* ---------- invoice and quotation: one layout for both ---------- */
const fmtLong = d => d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';
const imgCache = {};
/** Loads a logo or signature ("assets/img/…" or an uploaded data URL) as { data, w, h }, or null if it is missing (the PDF is still produced). */
export function loadImage(path) {
  if (!path) return Promise.resolve(null);
  return imgCache[path] ||= (async () => {
    try {
      let data = path;
      if (!path.startsWith('data:')) { const res = await fetch(asset(path)); if (!res.ok) return null; const blob = await res.blob(); data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); }); }
      const dim = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = no; i.src = data; });
      return { data, ...dim };
    } catch { return null; }
  })();
}

/** What every document shares: text helpers, the letterhead at the top and the contact line at the bottom. */
function kit(pdf, biz, thanks) {
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 44, R = W - M;
  const name = biz.business_name || 'StudioDesk';
  const lines = s => String(s || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const wrap = (t, w, size, bold = false) => { pdf.setFont(BODY, bold ? 'bold' : 'normal'); pdf.setFontSize(size); return pdf.splitTextToSize(t, w); };
  const text = (t, x, y, { size = 9, bold = false, color = MUTED, align = 'left', head = false } = {}) => {
    pdf.setFont(head ? HEAD : BODY, bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(...color); pdf.text(t, x, y, { align });
  };
  const label = (t, x, y) => text(t, x, y, { size: 7, bold: true });
  const topBar = () => { pdf.setFillColor(...BAR); pdf.rect(0, 0, W, 8, 'F'); };
  const footer = () => {
    pdf.setDrawColor(...LINE); pdf.line(M, H - 62, R, H - 62);
    const addr = lines(biz.address).map(l => l.replace(/[,\s]+$/, '')).join(', ');
    text([name, addr, biz.phone && `Tel: ${biz.phone}`, biz.email].filter(Boolean).join('  |  '), W / 2, H - 48, { size: 7.5, align: 'center' });
    if (thanks) text(thanks, W / 2, H - 30, { size: 8.5, bold: true, color: ACCENT, align: 'center' });
  };
  const footers = () => {
    const pages = pdf.getNumberOfPages();
    for (let i = 1; i <= pages; i++) { pdf.setPage(i); footer(); if (pages > 1) text(`Page ${i} of ${pages}`, R, H - 30, { size: 8, align: 'right' }); }
  };
  const fit = (t, size, max, bold) => { pdf.setFont(HEAD, bold ? 'bold' : 'normal'); pdf.setFontSize(size); while (size > 8 && pdf.getTextWidth(t) > max) pdf.setFontSize(size -= 0.5); return size; };
  const letterhead = (logo, docTitle, under, titleMax = 180) => {
    topBar();
    const wordmark = logo && logo.w / logo.h > 3;                    // a wide logo already spells the name
    if (wordmark) {
      const lw = Math.min(190, 40 * logo.w / logo.h), lh = lw * logo.h / logo.w;
      pdf.addImage(logo.data, 'PNG', M, 62 - lh, lw, lh);
      if (biz.tagline) text(biz.tagline, M, 80, { size: 8 });
    } else {
      let nameX = M;
      if (logo) { const k = Math.min(110 / logo.w, 52 / logo.h), lw = logo.w * k, lh = logo.h * k; pdf.addImage(logo.data, 'PNG', M, 28 + (52 - lh) / 2, lw, lh); nameX = M + lw + 22; }
      text(name, nameX, 58, { size: fit(name, 18, R - titleMax - 10 - nameX, true), bold: true, color: ACCENT, head: true });
      if (biz.tagline) text(biz.tagline, nameX, 71, { size: 7.5 });
    }
    if (docTitle) text(docTitle, R, 60, { size: fit(docTitle, 30, titleMax, true), bold: true, color: ACCENT, align: 'right', head: true });
    if (under) text(under, R, docTitle ? 76 : 62, { size: 10, color: INK, align: 'right' });
    pdf.setDrawColor(...ACCENT); pdf.setLineWidth(0.8); pdf.line(M, 100, R, 100); pdf.setLineWidth(0.5);
  };
  return { W, H, M, R, name, lines, wrap, text, label, topBar, footers, letterhead };
}

/** Draws with roomy spacing first, then tighter, and keeps the roomiest version with the fewest pages: one page unless it really does not fit. */
async function fewestPages(levels, draw) {
  let best = null;
  for (let i = 0; i < levels.length; i++) {
    const pdf = await draw(levels[i]), pages = pdf.getNumberOfPages();
    if (!best || pages < best.pages) best = { pdf, pages };
    if (best.pages === 1) break;
  }
  return best.pdf;
}
// pad: above and below each service · gap: between the blocks · row: height of a totals row · sign: space above the signature · line: height of a detail line
const SPACING = [{ pad: 9, gap: 26, row: 20, sign: 56, size: 9, line: 11 }, { pad: 6, gap: 18, row: 17, sign: 48, size: 9, line: 11 }, { pad: 4, gap: 13, row: 15, sign: 42, size: 8.5, line: 10 }, { pad: 2.5, gap: 10, row: 13.5, sign: 40, size: 8, line: 9.2 }];

/** Draws an invoice or a quotation onto a jsPDF instance. */
function drawDocument(pdf, kind, data, { logo, sig } = {}, sp = SPACING[0]) {
  const isInv = kind === 'invoice';
  const { doc: d, items, payments = [], biz = {}, client = {}, project } = data;
  const cur = biz.currency || 'LKR';
  const num = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const { W, H, M, R, name, lines, wrap, text, label, topBar, footers: allFooters, letterhead } = kit(pdf, biz, isInv ? biz.thanks : 'Thank you for considering us.');
  letterhead(logo, isInv ? 'INVOICE' : 'QUOTATION', data.number);

  // ---- from / bill to / meta
  const y0 = 124, colB = 232, colC = 400;
  label('FROM', M, y0);
  text(name, M, y0 + 15, { size: 10, bold: true, color: INK });
  const from = [...lines(biz.address), biz.phone && `Tel: ${biz.phone}`, biz.email].filter(Boolean).flatMap(l => wrap(l, colB - M - 20, 8.5));
  text(from, M, y0 + 29, { size: 8.5 });
  label(isInv ? 'BILL TO' : 'PREPARED FOR', colB, y0);
  const bt = wrap(client.name || '-', colC - colB - 14, 10, true);
  text(bt, colB, y0 + 15, { size: 10, bold: true, color: INK });
  const btY = y0 + 15 + bt.length * 12.5;
  const billRest = [client.business_name && client.business_name !== client.name ? client.business_name : '', ...lines(client.address), client.email].filter(Boolean).flatMap(l => wrap(l, colC - colB - 14, 8.5));
  text(billRest, colB, btY + 1, { size: 8.5 });
  let my = y0;
  const metaRow = (l, v) => { if (!v) return; label(l, colC, my); const ls = wrap(String(v), R - colC, 9.5); text(ls, colC, my + 12, { size: 9.5, color: INK }); my += 17 + ls.length * 12; };
  if (isInv) { metaRow('INVOICE DATE', fmtLong(d.issue_date)); metaRow('DUE DATE', d.due_date && fmtLong(d.due_date)); metaRow('TERMS', d.payment_terms); }
  else { metaRow('DATE', fmtLong(d.created_at)); metaRow('VALID UNTIL', d.valid_until && fmtLong(d.valid_until)); }
  metaRow('CURRENCY', cur); metaRow('PROJECT', project);

  // ---- items
  const startY = Math.max(y0 + 29 + from.length * 10.5, btY + billRest.length * 10.5 + 12, my) + sp.gap - 4;
  const hasOff = items.some(lineOff), last = hasOff ? 5 : 4;                 // the discount column only shows when a service has one
  const colW = { no: 36, qty: 44, rate: hasOff ? 80 : 88, off: hasOff ? 84 : 0, amt: hasOff ? 88 : 92 }; colW.desc = R - M - colW.no - colW.qty - colW.rate - colW.off - colW.amt;
  const offText = x => lineOff(x) ? `(${num(lineOff(x))})${percentOf(x) ? `\n${percentOf(x)}` : ''}` : '-';
  pdf.autoTable({
    startY,
    head: [['NO', 'DESCRIPTION', 'QTY', 'RATE', ...(hasOff ? ['DISCOUNT'] : []), 'AMOUNT']],
    body: items.map((x, i) => [String(i + 1).padStart(2, '0'), '', String(Number(x.quantity)), num(x.unit_price), ...(hasOff ? [offText(x)] : []), num(lineNet(x))]),
    theme: 'plain',
    styles: { font: BODY, fontSize: sp.size, cellPadding: { top: sp.pad, bottom: sp.pad, left: 8, right: 8 }, textColor: INK, valign: 'top' }, rowPageBreak: 'avoid',
    headStyles: { fillColor: BAR, textColor: ON_BAR, fontStyle: 'bold', fontSize: 7.5, cellPadding: { top: 7, bottom: 7, left: 8, right: 8 } },
    columnStyles: { 0: { cellWidth: colW.no, textColor: MUTED }, 1: { cellWidth: colW.desc }, 2: { cellWidth: colW.qty, halign: 'right' }, 3: { cellWidth: colW.rate, halign: 'right' }, ...(hasOff ? { 4: { cellWidth: colW.off, halign: 'right', textColor: RED } } : {}), [last]: { cellWidth: colW.amt, halign: 'right' } },
    didParseCell: h => {
      if (h.section === 'head' && h.column.index >= 2) h.cell.styles.halign = 'right';
      if (h.section === 'body' && h.column.index === 1) {
        const it = items[h.row.index], ls = lines(it.description);
        const title = wrap(ls[0] || '-', colW.desc - 16, 9.5, true);
        const sub = ls.slice(1).flatMap(l => wrap(`•  ${l.replace(/^[•\-*]\s*/, '')}`, colW.desc - 24, 8));
        h.cell.custom = { title, sub };
        h.cell.styles.minCellHeight = sp.pad * 2 + title.length * (sp.line + 1) + sub.length * sp.line + (sub.length ? 3 : 0);
      }
    },
    didDrawCell: h => {
      if (h.section === 'body' && h.column.index === 1 && h.cell.custom) {
        const { title, sub } = h.cell.custom, x = h.cell.x + 8; let y = h.cell.y + sp.pad + 8.5;
        title.forEach(l => { text(l, x, y, { size: 9.5, bold: true, color: INK }); y += sp.line + 1; }); y += 1.5;
        sub.forEach(l => { text(l, x + 4, y, { size: 8 }); y += sp.line; });
      }
      if (h.section === 'body' && h.column.index === last) { pdf.setDrawColor(...LINE); pdf.line(M, h.cell.y + h.cell.height, R, h.cell.y + h.cell.height); }
    },
    didDrawPage: () => topBar(),
    margin: { left: M, right: M, top: 40, bottom: 80 }
  });

  // ---- payment details (left) + totals (right)
  const END = H - 70, tx = W - M - 215, boxW = tx - M - 28;
  const paid = payments.filter(p => p.verified).reduce((n, p) => n + Number(p.amount), 0);
  const tax = Number(d.tax_rate) ? d.total - (d.subtotal - d.discount) : 0;
  const due = d.status === 'Void' ? 0 : Math.max(0, d.total - paid);
  // On a quotation without tax the net total is the figure in the bar, so it is not written twice.
  const sums = savedRows(d, items), hasNet = sums.some(r => r.kind === 'net'), netInBar = hasNet && !tax && !isInv, shown = sums.filter(r => !(netInBar && r.kind === 'net'));
  const showTotal = paid > 0 && (tax || !hasNet), part = sp.row - 3;
  const sumsH = 8 + shown.reduce((n, r) => n + (r.kind === 'part' ? part : sp.row), 0) + (tax ? sp.row : 0) + (showTotal ? sp.row : 0) + (paid > 0 ? sp.row : 0) + 40;
  const bankRows = [], bankNotes = [];
  if (isInv) lines(biz.bank_details).forEach(l => { const m = l.match(/^([^:]{1,28}):\s*(.+)$/); m ? bankRows.push([m[1], m[2]]) : bankNotes.push(l); });
  const noteL = bankNotes.flatMap(l => wrap(l, boxW - 28, 8)), vals = bankRows.map(([, v]) => wrap(v, boxW - 100, 8.5, true));
  const bankH = bankRows.length + noteL.length ? 34 + vals.reduce((n, v) => n + 7 + v.length * 11, 0) + (noteL.length ? 14 + noteL.length * 11 : 0) + 8 : 0;
  let y = pdf.lastAutoTable.finalY + sp.gap;
  if (y + Math.max(sumsH, bankH) > END) { pdf.addPage(); topBar(); y = 50; }
  const top = y;
  let ty = top + 8;
  const trow = (l, v, color = MUTED) => { text(l, tx, ty, { size: 9 }); text(v, R, ty, { size: 9, color, align: 'right' }); ty += sp.row; };
  shown.forEach(r => {
    if (r.kind === 'part') { text(r.label, tx + 10, ty, { size: 8 }); text(`(${num(r.value)})`, R, ty, { size: 8, align: 'right' }); ty += part; }
    else trow(r.label, r.kind === 'off' ? `(${num(r.value)})` : num(r.value), r.kind === 'off' ? RED : INK);
  });
  if (tax) trow(`Tax (${Number(d.tax_rate)}%)`, num(tax), INK);
  if (showTotal) trow('Total', num(d.total), INK);
  if (paid > 0) trow('Paid', `(${num(paid)})`, INK);
  ty += 2;
  pdf.setFillColor(...BAR); pdf.roundedRect(tx, ty, R - tx, 38, 3, 3, 'F');
  text(isInv ? 'TOTAL DUE' : netInBar ? 'NET TOTAL' : 'TOTAL', tx + 14, ty + 23, { size: 8, bold: true, color: ON_BAR });
  text(`${cur} ${num(due)}`, R - 14, ty + 24, { size: 14, bold: true, color: ON_BAR, align: 'right' });
  ty += 38;

  if (bankH) {
    pdf.setFillColor(...BOX); pdf.roundedRect(M, top, boxW, bankH, 4, 4, 'F');
    label('PAYMENT DETAILS', M + 14, top + 20);
    let by = top + 40;
    bankRows.forEach(([k], n) => { text(k, M + 14, by, { size: 8.5 }); text(vals[n], M + 86, by, { size: 8.5, bold: true, color: INK }); by += 7 + vals[n].length * 11; });
    if (noteL.length) text(noteL, M + 14, by + 6, { size: 8 });
  }
  y = Math.max(ty, top + bankH);

  if (d.notes) {
    const nl = wrap(d.notes, R - M, 8.5), fresh = () => { pdf.addPage(); topBar(); y = 50; };
    y += sp.gap - 4; if (y + 12 + Math.min(nl.length, 4) * 11 > END) fresh();
    label('NOTES', M, y); y += 12;
    nl.forEach(l => { if (y > END) fresh(); text(l, M, y, { size: 8.5, color: INK }); y += 11; });
  }

  // ---- signature
  if (isInv) {
  const signName = data.signer ? data.signer.name : biz.signatory_name;
  const under = [data.signer ? data.signer.title : biz.signatory_title, name].filter(Boolean).flatMap(l => wrap(l, 230, 8.5)), depth = (signName ? 43 : 28) + Math.max(0, under.length - 1) * 10.5;
  let sy = y + sp.sign;
  if (sy + depth > END) { pdf.addPage(); topBar(); sy = 140; }
  else sy = Math.max(sy, Math.min(560, END - depth));             // on a short invoice the signature sits lower on the page
  if (sig) { const sh = 34, sw = Math.min(150, sh * sig.w / sig.h), shh = sw * sig.h / sig.w; pdf.addImage(sig.data, 'PNG', M + 2, sy - shh - 2, sw, shh); }
  const lineW = 190;
  pdf.setDrawColor(...INK); pdf.line(M, sy, M + lineW, sy);
  label('AUTHORIZED SIGNATURE', M, sy + 13);
  if (signName) text(signName, M, sy + 30, { size: 10, bold: true, color: INK });
  text(under, M, sy + (signName ? 43 : 28), { size: 8.5 });
  text(fmtLong(d.issue_date), colC, sy - 4, { size: 9.5, color: INK });
  pdf.line(colC, sy, R, sy); label('DATE', colC, sy + 13);
  }

  allFooters();
}

/**
 * kind: 'invoice' | 'quotation'
 * data: { number, doc (row), items[], payments[], biz, client, project }
 */
export async function downloadPDF(kind, data) {
  await ensureLibs();
  const biz = data.biz || {}, [logo, sig] = await Promise.all([loadImage(biz.logo), loadImage(biz.signature)]);
  const pdf = await fewestPages(SPACING, async sp => {
    const pdf = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', compress: true });
    await useLook(pdf, biz, data); drawDocument(pdf, kind, data, { logo, sig: data.signer?.noSig ? null : sig }, sp);
    return pdf;
  });
  pdf.save(`${data.number}${data.client?.name ? '-' + safeName(data.client.name) : ''}.pdf`);
}

/* ======================================================================
   Reports: per-client report and monthly studio summary
   ====================================================================== */
const safeName = s => String(s || '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '');
const fmtStamp = () => new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function reportShell(pdf, { biz, title, subtitle }) {
  const W = pdf.internal.pageSize.getWidth(), M = 44;
  pdf.setFillColor(...BAR); pdf.rect(0, 0, W, 8, 'F');
  pdf.setFont(HEAD, 'bold'); pdf.setFontSize(18); pdf.setTextColor(...INK);
  pdf.text(biz.business_name || 'StudioDesk', M, 50);
  pdf.setFont(BODY, 'normal'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
  pdf.text(`Generated ${fmtStamp()}`, M, 65);
  pdf.setFont(HEAD, 'bold'); pdf.setFontSize(20); pdf.setTextColor(...ACCENT);
  pdf.text(title, W - M, 50, { align: 'right' });
  pdf.setFont(BODY, 'normal'); pdf.setFontSize(10); pdf.setTextColor(...INK);
  pdf.text(subtitle, W - M, 67, { align: 'right' });
  return { W, M, y: 96 };
}

function kpiRow(pdf, ctx, items) {
  const { W, M } = ctx, gap = 8, bw = (W - M * 2 - gap * (items.length - 1)) / items.length;
  items.forEach(([label, value], i) => {
    const x = M + i * (bw + gap);
    pdf.setFillColor(...BOX); pdf.roundedRect(x, ctx.y, bw, 52, 5, 5, 'F');
    pdf.setFont(BODY, 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(...MUTED); pdf.text(label.toUpperCase(), x + 10, ctx.y + 17);
    pdf.setTextColor(...INK);
    let fs = 12; pdf.setFontSize(fs); while (fs > 6 && pdf.getTextWidth(String(value)) > bw - 16) { fs -= 0.5; pdf.setFontSize(fs); }   // shrink to fit, never wrap
    pdf.text(String(value), x + 10, ctx.y + 38);
  });
  ctx.y += 52 + 20;
}

function section(pdf, ctx, heading, head, body, opts = {}) {
  const { W, M } = ctx;
  if (ctx.y > 740) { pdf.addPage(); ctx.y = 56; }
  pdf.setFont(BODY, 'bold'); pdf.setFontSize(11); pdf.setTextColor(...INK); pdf.text(heading, M, ctx.y);
  pdf.autoTable({
    startY: ctx.y + 8, head: [head], theme: 'plain',
    body: body.length ? body : [[{ content: 'Nothing to show.', colSpan: head.length, styles: { textColor: MUTED, fontStyle: 'italic' } }]],
    styles: { font: BODY, fontSize: 8.5, cellPadding: { top: 5, bottom: 5, left: 5, right: 5 }, textColor: INK, overflow: 'linebreak' },
    headStyles: { fillColor: BOX, textColor: MUTED, fontStyle: 'bold', fontSize: 7.5 },
    columnStyles: opts.columnStyles || {},
    didParseCell: h => { const a = (opts.columnStyles || {})[h.column.index]?.halign; if (a && h.section === 'head') h.cell.styles.halign = a; },
    didDrawCell: h => { if (h.section === 'body') { pdf.setDrawColor(...LINE); pdf.line(M, h.cell.y + h.cell.height, W - M, h.cell.y + h.cell.height); } },
    margin: { left: M, right: M, bottom: 40 }
  });
  ctx.y = pdf.lastAutoTable.finalY + 24;
}

function footers(pdf, left) {
  const W = pdf.internal.pageSize.getWidth(), pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i); pdf.setFont(BODY, 'normal'); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
    pdf.text(left, 44, 818); pdf.text(`Page ${i} of ${pages}`, W - 44, 818, { align: 'right' });
  }
}

/** data: { client, projects[], invoices[], payments[], activity[], biz } */
export async function downloadClientReport(data) {
  await ensureLibs();
  const { jsPDF } = window.jspdf;
  const { client: c, projects = [], invoices = [], payments = [], activity = [], biz = {} } = data;
  const cur = biz.currency || 'LKR';
  const money = n => `${cur} ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const today = new Date().toLocaleDateString('en-CA');
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  await useLook(pdf, biz, data);
  const ctx = reportShell(pdf, { biz, title: 'CLIENT REPORT', subtitle: c.name || '' });
  const { M } = ctx;

  // client card
  pdf.setFont(BODY, 'bold'); pdf.setFontSize(8); pdf.setTextColor(...MUTED); pdf.text('CLIENT', M, ctx.y);
  pdf.setFontSize(13); pdf.setTextColor(...INK); pdf.text(c.name || '-', M, ctx.y + 16);
  pdf.setFont(BODY, 'normal'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
  const lines = [c.business_name, c.email, c.phone, c.address, `Client since ${fmtDate(c.created_at)}`, c.archived_at ? 'Status: Archived' : 'Status: Active'].filter(Boolean);
  pdf.text(lines.flatMap(l => pdf.splitTextToSize(String(l), 480)), M, ctx.y + 31);
  ctx.y += 31 + lines.length * 12 + 14;

  const live = invoices.filter(i => i.status !== 'Void');
  const paidBy = {}; payments.filter(p => p.verified).forEach(p => { paidBy[p.invoice_id] = (paidBy[p.invoice_id] || 0) + Number(p.amount); });
  const invoiced = live.reduce((n, i) => n + Number(i.total), 0);
  const paid = live.reduce((n, i) => n + (paidBy[i.id] || 0), 0);
  const open = projects.filter(p => !['Completed', 'Cancelled'].includes(p.status));
  kpiRow(pdf, ctx, [['Projects', `${projects.length} (${open.length} open)`], ['Completed', projects.filter(p => p.status === 'Completed').length], ['Invoiced', money(invoiced)], ['Paid', money(paid)], ['Outstanding', money(Math.max(0, invoiced - paid))]]);

  section(pdf, ctx, 'Projects', ['Code', 'Project', 'Category', 'Status', 'Progress', 'Deadline', 'Agreed price'],
    projects.map(p => [`P-${p.project_code}`, p.title, p.category || '-', p.status, `${p.progress || 0}%`, fmtDate(p.deadline), money(p.agreed_price)]),
    { columnStyles: { 6: { halign: 'right' }, 4: { halign: 'right' } } });
  section(pdf, ctx, 'Invoices', ['Invoice', 'Issued', 'Due', 'Total', 'Paid', 'Balance', 'Status'],
    invoices.map(i => {
      const eff = (['Pending', 'Partially Paid'].includes(i.status) && i.due_date && i.due_date < today) ? 'Overdue' : i.status;
      return [data.invoiceLabel(i), fmtDate(i.issue_date), fmtDate(i.due_date), money(i.total), money(paidBy[i.id] || 0), i.status === 'Void' ? '-' : money(Math.max(0, i.total - (paidBy[i.id] || 0))), eff];
    }), { columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } } });
  const invNum = Object.fromEntries(invoices.map(i => [i.id, data.invoiceLabel(i)]));
  section(pdf, ctx, 'Payments received', ['Date', 'Invoice', 'Method', 'Reference', 'Amount', 'Verified'],
    payments.map(p => [fmtDate(p.paid_at), invNum[p.invoice_id] || '-', p.method, p.reference || '-', money(p.amount), p.verified ? 'Yes' : 'No']),
    { columnStyles: { 4: { halign: 'right' } } });
  section(pdf, ctx, 'Recent activity', ['When', 'Event', 'Detail'],
    activity.map(a => [new Date(a.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }), a.action.replace(/^db\./, '').replace(/\./g, ' '), [a.detail?.label, a.detail?.changed && `changed: ${Object.keys(a.detail.changed).join(', ')}`, a.detail?.message].filter(Boolean).join(' · ')]));

  footers(pdf, `Client report · ${c.name || ''}`);
  pdf.save(`Client-report-${safeName(c.name) || 'client'}-${today}.pdf`);
}

/** data: { month: 'YYYY-MM', label, newClients[], projectsCreated[], projectsCompleted[], activeProjects[], invoices[], payments[], quotations[], filesCount, messagesCount, activityCounts{}, clientNames{}, snapshot:{outstanding, overdue}, biz } */
export async function downloadMonthlyReport(data) {
  await ensureLibs();
  const { jsPDF } = window.jspdf;
  const { biz = {}, label } = data;
  const cur = biz.currency || 'LKR';
  const money = n => `${cur} ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  await useLook(pdf, biz, data);
  const ctx = reportShell(pdf, { biz, title: 'MONTHLY SUMMARY', subtitle: label });
  const sum = (arr, f) => arr.reduce((n, x) => n + Number(f(x) || 0), 0);
  const issued = data.invoices.filter(i => i.status !== 'Void');
  const received = data.payments.filter(p => p.verified);

  kpiRow(pdf, ctx, [['New clients', data.newClients.length], ['New projects', data.projectsCreated.length], ['Completed', data.projectsCompleted.length], ['Invoiced', money(sum(issued, i => i.total))], ['Received', money(sum(received, p => p.amount))]]);
  if (data.expenses?.length) {
    const spent = sum(data.expenses, e => e.amount), got = sum(received, p => p.amount);
    kpiRow(pdf, ctx, [['Expenses', money(spent)], ['Net profit (cash)', money(got - spent)]]);
  }
  kpiRow(pdf, ctx, [['Quotations sent', data.quotations.length], ['Accepted', data.quotations.filter(x => x.status === 'Accepted').length], ['Files uploaded', data.filesCount], ['Messages', data.messagesCount], ['Outstanding now', money(data.snapshot.outstanding)]]);

  const byClient = {};
  received.forEach(p => { const n = data.clientNames[p.client_id] || 'Unknown'; byClient[n] = (byClient[n] || 0) + Number(p.amount); });
  const top = Object.entries(byClient).sort((a, b) => b[1] - a[1]).slice(0, 8);
  section(pdf, ctx, 'Revenue by client (payments received)', ['Client', 'Received'], top.map(([n, v]) => [n, money(v)]), { columnStyles: { 1: { halign: 'right' } } });
  if (data.expenses?.length) {
    const byCat = {}; data.expenses.forEach(e => { byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount); });
    section(pdf, ctx, 'Expenses by category', ['Category', 'Spent'], Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => [c, money(v)]), { columnStyles: { 1: { halign: 'right' } } });
    section(pdf, ctx, 'Expenses', ['Date', 'Category', 'Paid to', 'Notes', 'Amount'], data.expenses.map(e => [fmtDate(e.spent_on), e.category, e.vendor || '-', e.description || '-', money(e.amount)]), { columnStyles: { 4: { halign: 'right' } } });
  }
  section(pdf, ctx, 'New clients', ['Name', 'Business', 'Email', 'Registered'], data.newClients.map(c => [c.name, c.business_name || '-', c.email, fmtDate(c.created_at)]));
  section(pdf, ctx, 'Projects started this month', ['Code', 'Project', 'Client', 'Status', 'Agreed price'], data.projectsCreated.map(p => [`P-${p.project_code}`, p.title, data.clientNames[p.client_id] || '-', p.status, money(p.agreed_price)]), { columnStyles: { 4: { halign: 'right' } } });
  section(pdf, ctx, 'Projects completed this month', ['Code', 'Project', 'Client', 'Completed'], data.projectsCompleted.map(p => [`P-${p.project_code}`, p.title, data.clientNames[p.client_id] || '-', fmtDate(p.updated_at)]));
  section(pdf, ctx, 'Invoices issued', ['Invoice', 'Client', 'Issued', 'Total', 'Status'], data.invoices.map(i => [data.invoiceLabel(i), data.clientNames[i.client_id] || '-', fmtDate(i.issue_date), money(i.total), i.status]), { columnStyles: { 3: { halign: 'right' } } });
  section(pdf, ctx, 'Payments received', ['Date', 'Client', 'Method', 'Reference', 'Amount'], received.map(p => [fmtDate(p.paid_at), data.clientNames[p.client_id] || '-', p.method, p.reference || '-', money(p.amount)]), { columnStyles: { 4: { halign: 'right' } } });
  section(pdf, ctx, 'Projects in progress (current)', ['Code', 'Project', 'Client', 'Status', 'Progress', 'Deadline'], data.activeProjects.map(p => [`P-${p.project_code}`, p.title, data.clientNames[p.client_id] || '-', p.status, `${p.progress || 0}%`, fmtDate(p.deadline)]), { columnStyles: { 4: { halign: 'right' } } });
  if (Object.keys(data.activityCounts).length) section(pdf, ctx, 'Database activity this month', ['Event', 'Count'], Object.entries(data.activityCounts).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, String(v)]), { columnStyles: { 1: { halign: 'right' } } });

  footers(pdf, `Monthly summary · ${label}`);
  pdf.save(`Monthly-summary-${data.month}.pdf`);
}

/* ======================================================================
   Client documents: agreement, scope of work, NDA… (contents: documents.js)
   ====================================================================== */
/** Letters the PDF fonts do not have (for example Sinhala or Tamil), so the page can warn before printing. */
export const unprintable = v => !latin(v);
/** data: { doc: printable() from documents.js, heading, number, biz, client } */
export async function downloadDocument(data) {
  await ensureLibs();
  const { biz = {}, client } = data, logo = await loadImage(biz.logo);
  const pdf = await fewestPages([1, .92, .85], async k => {
    const pdf = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4', compress: true });
    await useLook(pdf, biz, data); drawClientDocument(pdf, data, logo, k);
    return pdf;
  });
  pdf.save(`${[data.number, data.heading, client?.name].filter(Boolean).map(safeName).filter(Boolean).join('-') || 'document'}.pdf`);
}
/** k: 1 = roomy; smaller brings the lines and letters closer together. */
function drawClientDocument(pdf, data, logo, k) {
  const { doc, biz = {} } = data, small = .6 + .4 * k;             // letters shrink less than the space between them
  const { H, M, R, wrap, text, topBar, footers: allFooters, letterhead } = kit(pdf, biz, 'Confidential'), FULL = R - M, GAP = 20, END = H - 68;
  letterhead(logo, '', data.number || '');
  text(doc.title, M, 128, { size: 21, bold: true, color: ACCENT, head: true });
  text(doc.sub, M, 143, { size: 9 });
  let y = 152;
  const room = need => { if (y + need > END) { pdf.addPage(); topBar(); y = 36; } };
  const rule = (x, w) => { pdf.setDrawColor(...mixed); pdf.line(x, y, x + w, y); };
  const mixed = MUTED.map(v => Math.round(v + (255 - v) * .5));

  /** One row of labelled lines. A long answer makes the whole row taller. */
  const lineRow = row => {
    const cells = row.map(b => ({ ...b, width: FULL * b.w / 6 - (b.w === 6 ? 0 : GAP * (1 - b.w / 6)) }));
    cells.forEach(b => { b.ls = b.text ? b.text.split(/\r?\n/).flatMap(l => wrap(l || ' ', b.width - 2, (b.strong ? 10.5 : 9.5) * small, b.strong)) : []; b.lab = wrap(b.label, b.width, 7.5); });
    const lab = Math.max(...cells.map(b => b.lab.length)) * 9, step = 12.5 * k, n = Math.max(...cells.map(b => b.ls.length || (b.lines || 1))), h = lab + (n - 1) * step + 12.5 + (cells.some(b => b.tall) ? 15 : 3);
    // An answer longer than a page is the only thing that is ever split.
    if (h > END - 60) { const b = cells[0]; text(b.lab, M, y + 7, { size: 7.5 }); y += lab + 12; b.ls.forEach(l => { room(13); text(l, M, y, { size: 9.5, color: INK }); y += 12.5; }); y += 6; return; }
    room(h + 6 * k);
    let x = M; const top = y;
    cells.forEach(b => {
      text(b.lab, x, top + 7, { size: 7.5 });
      if (b.ls.length) b.ls.forEach((l, i) => text(l, x, top + lab + 10 + i * step, { size: (b.strong ? 10.5 : 9.5) * small, bold: !!b.strong, color: INK }));
      if (!b.ls.length && b.lines > 1) { y = top + lab + 13; rule(x, b.width); }
      y = top + h; rule(x, b.width); x += b.width + GAP;
    });
    y = top + h + 6 * k;
  };
  doc.sections.forEach((s, no) => {
    const last = s.blocks.some(b => b.tall);
    room(last && s.blocks.every(b => b.t === 'line') && s.blocks.length < 7 ? 27 + 36 * Math.ceil(s.blocks.length / 2) : s.blocks[0].t === 'table' ? 92 : 64);         // a heading never stands alone, and signatures stay together
    pdf.setFillColor(...BOX); pdf.rect(M, y, FULL, 19, 'F');
    text(`${String(no + 1).padStart(2, '0')}  /  ${s.h}`, M + 9, y + 13, { size: 9.5, bold: true, color: ACCENT, head: true }); y += 27;
    let row = [], used = 0;
    const flush = () => { if (row.length) lineRow(row); row = []; used = 0; };
    for (const b of s.blocks) {
      if (b.t === 'line') { if (used + b.w > 6) flush(); row.push(b); used += b.w; if (used === 6) flush(); continue; }
      flush();
      if (b.t === 'clause') {
        const ls = b.text.split(/\r?\n/).flatMap(l => wrap(l || ' ', FULL, 8.8 * small));
        room((b.label ? 13 : 0) + Math.min(ls.length, 4) * 11.5 * k);
        if (b.label) { text(b.label, M, y + 6, { size: 9, bold: true, color: INK }); y += 12.5; }
        ls.forEach(l => { room(12); text(l, M, y + 6, { size: 8.8 * small, color: INK }); y += 11.5 * k; }); y += 4 * k;
      }
      if (b.t === 'choice') {
        room(30); text(b.label, M, y + 7, { size: 7.5 }); y += 13; let x = M;
        b.options.forEach(([o, on]) => {
          const w = 14 + (wrap(o, FULL, 9), pdf.getTextWidth(o)) + 16; if (x + w - 16 > R) { x = M; y += 15; room(16); }
          pdf.setDrawColor(...MUTED); pdf.rect(x, y, 8.5, 8.5);
          if (on) { pdf.setDrawColor(...INK); pdf.setLineWidth(1.3); pdf.lines([[2.2, 2.4], [3.8, -5]], x + 1.4, y + 4.4); pdf.setLineWidth(.5); }
          text(o, x + 13, y + 7.4, { size: 9, color: INK, bold: on }); x += w + (on ? 4 : 0);
        });
        y += 18;
      }
      if (b.t === 'table') {
        const units = b.cols.reduce((n, c) => n + c.w, 0);
        pdf.autoTable({
          startY: y - 2, head: [b.cols.map(c => c.label)], body: b.body, theme: 'plain', rowPageBreak: 'avoid',
          styles: { font: BODY, fontSize: 9 * small, cellPadding: { top: 4 * k * k, bottom: 4 * k * k, left: 8, right: 8 }, textColor: INK, valign: 'top', overflow: 'linebreak', minCellHeight: 18 * k },
          headStyles: { fillColor: BAR, textColor: ON_BAR, fontStyle: 'bold', fontSize: 8, valign: 'middle' },
          columnStyles: Object.fromEntries(b.cols.map((c, i) => [i, { cellWidth: FULL * c.w / units, halign: c.right ? 'right' : 'left' }])),
          didParseCell: h => { if (h.section === 'head' && b.cols[h.column.index]?.right) h.cell.styles.halign = 'right'; },
          didDrawCell: h => { if (h.section === 'body' && h.column.index === b.cols.length - 1) { pdf.setDrawColor(...LINE); pdf.line(M, h.cell.y + h.cell.height, R, h.cell.y + h.cell.height); } },
          didDrawPage: () => topBar(), margin: { left: M, right: M, top: 36, bottom: H - END }
        });
        y = pdf.lastAutoTable.finalY + 9 * k;
      }
    }
    flush(); y += 3 * k;
  });
  allFooters();
}
