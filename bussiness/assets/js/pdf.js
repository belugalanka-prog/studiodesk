// Client-side PDF generation for invoices and quotations (jsPDF + autoTable, loaded on demand).
const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'
];
import { BRANDING } from './branding.js';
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

const ACCENT = [47, 95, 232], INK = [28, 43, 81], MUTED = [110, 122, 150], LINE = [226, 231, 243];
const fmtDate = d => d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';


/* ======================================================================
   Invoice layout (Beluga-style): logo header, FROM / BILL TO / meta, navy item table,
   payment-details box + totals, signature block, footer.
   ====================================================================== */
const NAVY = [20, 40, 90], RED = [190, 30, 30], BOX = [244, 245, 250];
const fmtLong = d => d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';
const imgCache = {};
/** Loads an image next to the app and returns { data, w, h }, or null if it is missing (the PDF is still produced). */
export function loadImage(path) {
  if (!path) return Promise.resolve(null);
  const url = new URL(path, import.meta.url).href;
  return imgCache[url] ||= (async () => {
    try {
      const blob = await (await fetch(url)).blob();
      const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
      const dim = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = rej; i.src = data; });
      return { data, ...dim };
    } catch { return null; }
  })();
}

/** Draws the invoice onto an existing jsPDF instance (separate from save so it can be tested headless). */
export function drawInvoice(pdf, data, { logo, sig } = {}) {
  const { doc: d, items, payments = [], biz = {}, client = {}, project } = data;
  const cur = biz.currency || 'LKR';
  const num = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 44, R = W - M;
  const name = biz.business_name || 'StudioDesk';
  const lines = s => String(s || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const wrap = (t, w, size, bold = false) => { pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); return pdf.splitTextToSize(t, w); };
  const text = (t, x, y, { size = 9, bold = false, color = MUTED, align = 'left' } = {}) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(...color); pdf.text(t, x, y, { align });
  };
  const label = (t, x, y) => text(t, x, y, { size: 7, bold: true });
  const topBar = () => { pdf.setFillColor(...NAVY); pdf.rect(0, 0, W, 8, 'F'); };
  const footer = () => {
    pdf.setDrawColor(...LINE); pdf.line(M, H - 62, R, H - 62);
    const addr = lines(biz.address).map(l => l.replace(/[,\s]+$/, '')).join(', ');
    text([name, addr, biz.phone && `Tel: ${biz.phone}`, biz.email].filter(Boolean).join('  |  '), W / 2, H - 48, { size: 7.5, align: 'center' });
    text(BRANDING.thanks, W / 2, H - 30, { size: 8.5, bold: true, color: NAVY, align: 'center' });
  };

  // ---- header
  topBar();
  let nameX = M;
  if (logo) { const lh = 52, lw = Math.min(110, lh * logo.w / logo.h), lhh = lw * logo.h / logo.w; pdf.addImage(logo.data, 'PNG', M, 28 + (lh - lhh) / 2, lw, lhh); nameX = M + lw + 22; }
  text(name, nameX, 58, { size: 18, bold: true, color: NAVY });
  if (BRANDING.tagline) text(BRANDING.tagline, nameX, 71, { size: 7.5 });
  text('INVOICE', R, 60, { size: 30, bold: true, color: NAVY, align: 'right' });
  text(data.number, R, 76, { size: 10, color: INK, align: 'right' });
  pdf.setDrawColor(...NAVY); pdf.setLineWidth(0.8); pdf.line(M, 100, R, 100); pdf.setLineWidth(0.5);

  // ---- from / bill to / meta
  const y0 = 124, colB = 232, colC = 400;
  label('FROM', M, y0);
  text(name, M, y0 + 15, { size: 10, bold: true, color: INK });
  const from = [...lines(biz.address), biz.phone && `Tel: ${biz.phone}`, biz.email].filter(Boolean).flatMap(l => wrap(l, colB - M - 20, 8.5));
  text(from, M, y0 + 29, { size: 8.5 });
  label('BILL TO', colB, y0);
  const bt = wrap(client.name || '-', colC - colB - 14, 10, true);
  text(bt, colB, y0 + 15, { size: 10, bold: true, color: INK });
  const btY = y0 + 15 + bt.length * 12.5;
  const billRest = [client.business_name && client.business_name !== client.name ? client.business_name : '', ...lines(client.address), client.email].filter(Boolean).flatMap(l => wrap(l, colC - colB - 14, 8.5));
  text(billRest, colB, btY + 1, { size: 8.5 });
  [['INVOICE DATE', fmtLong(d.issue_date)], ['TERMS', d.payment_terms || 'Due upon receipt'], ['CURRENCY', cur]].forEach(([l, v], i) => {
    label(l, colC, y0 + i * 29); text(v, colC, y0 + 12 + i * 29, { size: 9.5, color: INK });
  });
  if (project) { label('PROJECT', colC, y0 + 87); text(pdf.splitTextToSize(project, R - colC), colC, y0 + 99, { size: 9.5, color: INK }); }

  // ---- items
  const startY = Math.max(y0 + 29 + from.length * 10.5, btY + billRest.length * 10.5 + 12, y0 + (project ? 120 : 92)) + 22;
  const colW = { no: 36, qty: 44, rate: 88, amt: 92 }; colW.desc = R - M - colW.no - colW.qty - colW.rate - colW.amt;
  pdf.autoTable({
    startY,
    head: [['NO', 'DESCRIPTION', 'QTY', 'RATE', 'AMOUNT']],
    body: items.map((x, i) => [String(i + 1).padStart(2, '0'), '', String(Number(x.quantity)), num(x.unit_price), num(x.quantity * x.unit_price)]),
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 9, bottom: 9, left: 8, right: 8 }, textColor: INK, valign: 'top' },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7.5, cellPadding: { top: 7, bottom: 7, left: 8, right: 8 } },
    columnStyles: { 0: { cellWidth: colW.no, textColor: MUTED }, 1: { cellWidth: colW.desc }, 2: { cellWidth: colW.qty, halign: 'right' }, 3: { cellWidth: colW.rate, halign: 'right' }, 4: { cellWidth: colW.amt, halign: 'right' } },
    didParseCell: h => {
      if (h.section === 'head' && h.column.index >= 2) h.cell.styles.halign = 'right';
      if (h.section === 'body' && h.column.index === 1) {
        const it = items[h.row.index], ls = lines(it.description);
        const title = pdf.splitTextToSize(ls[0] || '-', colW.desc - 16);
        const sub = ls.slice(1).flatMap(l => pdf.splitTextToSize(`•  ${l.replace(/^[•\-*]\s*/, '')}`, colW.desc - 24));
        h.cell.custom = { title, sub };
        h.cell.styles.minCellHeight = 18 + title.length * 12 + sub.length * 11 + (sub.length ? 4 : 0);
      }
    },
    didDrawCell: h => {
      if (h.section === 'body' && h.column.index === 1 && h.cell.custom) {
        const { title, sub } = h.cell.custom, x = h.cell.x + 8; let y = h.cell.y + 18;
        text(title, x, y, { size: 9.5, bold: true, color: INK }); y += title.length * 12 + 2;
        if (sub.length) text(sub, x + 4, y + 3, { size: 8 });
      }
      if (h.section === 'body' && h.column.index === 4) { pdf.setDrawColor(...LINE); pdf.line(M, h.cell.y + h.cell.height, R, h.cell.y + h.cell.height); }
    },
    didDrawPage: () => topBar(),
    margin: { left: M, right: M, top: 40, bottom: 80 }
  });

  // ---- payment details (left) + totals (right)
  const need = 190;
  let y = pdf.lastAutoTable.finalY + 26;
  if (y + need > H - 80) { pdf.addPage(); topBar(); y = 50; }
  const top = y, tx = W - M - 215, boxW = tx - M - 28;
  const paid = payments.filter(p => p.verified).reduce((n, p) => n + Number(p.amount), 0);
  const tax = Number(d.tax_rate) ? d.total - (d.subtotal - d.discount) : 0;
  const due = d.status === 'Void' ? 0 : Math.max(0, d.total - paid);
  let ty = top + 8;
  const trow = (l, v, color = MUTED) => { text(l, tx, ty, { size: 9 }); text(v, R, ty, { size: 9, color, align: 'right' }); ty += 20; };
  trow('Subtotal', num(d.subtotal), INK);
  if (Number(d.discount)) trow('Discount', `(${num(d.discount)})`, RED);
  if (tax) trow(`Tax (${Number(d.tax_rate)}%)`, num(tax), INK);
  if (paid > 0) trow('Total', num(d.total), INK), trow('Paid', `(${num(paid)})`, INK);
  ty += 2;
  pdf.setFillColor(...NAVY); pdf.roundedRect(tx, ty, R - tx, 38, 3, 3, 'F');
  text('TOTAL DUE', tx + 14, ty + 23, { size: 8, bold: true, color: [255, 255, 255] });
  text(`${cur} ${num(due)}`, R - 14, ty + 24, { size: 14, bold: true, color: [255, 255, 255], align: 'right' });
  ty += 38;

  let bankH = 0;
  if (biz.bank_details) {
    const rows = [], notes = [];
    lines(biz.bank_details).forEach(l => { const m = l.match(/^([^:]{1,28}):\s*(.+)$/); m ? rows.push([m[1], m[2]]) : notes.push(l); });
    const noteL = notes.flatMap(l => pdf.splitTextToSize(l, boxW - 28));
    bankH = 34 + rows.length * 18 + (noteL.length ? 14 + noteL.length * 11 : 0) + 8;
    pdf.setFillColor(...BOX); pdf.roundedRect(M, top, boxW, bankH, 4, 4, 'F');
    label('PAYMENT DETAILS', M + 14, top + 20);
    let by = top + 40;
    rows.forEach(([k, v]) => { text(k, M + 14, by, { size: 8.5 }); text(pdf.splitTextToSize(v, boxW - 100), M + 86, by, { size: 8.5, bold: true, color: INK }); by += 18; });
    if (noteL.length) text(noteL, M + 14, by + 6, { size: 8 });
  }
  y = Math.max(ty, top + bankH);

  if (d.notes) {
    y += 22; label('NOTES', M, y);
    const nl = pdf.splitTextToSize(d.notes, R - M); text(nl, M, y + 12, { size: 8.5, color: INK }); y += 12 + nl.length * 11;
  }

  // ---- signature
  let sy = Math.max(y + 56, 560);
  if (sy + 90 > H - 70) { pdf.addPage(); topBar(); sy = 140; }
  if (sig) { const sh = 34, sw = Math.min(150, sh * sig.w / sig.h), shh = sw * sig.h / sig.w; pdf.addImage(sig.data, 'PNG', M + 2, sy - shh - 2, sw, shh); }
  const lineW = 190;
  pdf.setDrawColor(...INK); pdf.line(M, sy, M + lineW, sy);
  label('AUTHORIZED SIGNATURE', M, sy + 13);
  text(data.signer?.name ?? BRANDING.signatoryName, M, sy + 30, { size: 10, bold: true, color: INK });
  text([data.signer ? data.signer.title : BRANDING.signatoryTitle, name].filter(Boolean).flatMap(l => pdf.splitTextToSize(l, 230)), M, sy + 43, { size: 8.5 });
  text(fmtLong(d.issue_date), colC, sy - 4, { size: 9.5, color: INK });
  pdf.line(colC, sy, R, sy); label('DATE', colC, sy + 13);

  // ---- footer + page numbers
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i); footer();
    if (pages > 1) text(`Page ${i} of ${pages}`, R, H - 30, { size: 8, align: 'right' });
  }
}

/**
 * kind: 'invoice' | 'quotation'
 * data: { number, doc (row), items[], payments[], biz, client, project }
 */
export async function downloadPDF(kind, data) {
  await ensureLibs();
  const { jsPDF } = window.jspdf;
  if (kind === 'invoice') {
    const [logo, sig] = await Promise.all([loadImage(BRANDING.logo), loadImage(BRANDING.signature)]);
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    drawInvoice(pdf, data, { logo, sig: data.signer?.noSig ? null : sig });
    return pdf.save(`${data.number}${data.client?.name ? '-' + String(data.client.name).replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '') : ''}.pdf`);
  }
  const { doc: d, items, payments = [], biz = {}, client = {}, project } = data;
  const cur = biz.currency || 'LKR';
  const money = n => `${cur} ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = pdf.internal.pageSize.getWidth(), M = 44;
  const isInv = kind === 'invoice';

  // header band
  pdf.setFillColor(...ACCENT); pdf.rect(0, 0, W, 8, 'F');
  pdf.setTextColor(...INK); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(20);
  pdf.text(biz.business_name || 'StudioDesk', M, 52);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
  const contact = [biz.address, [biz.email, biz.phone].filter(Boolean).join('  |  ')].filter(Boolean).join('\n');
  if (contact) pdf.text(pdf.splitTextToSize(contact, 230), M, 68);

  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(26); pdf.setTextColor(...ACCENT);
  pdf.text(isInv ? 'INVOICE' : 'QUOTATION', W - M, 52, { align: 'right' });
  pdf.setFontSize(11); pdf.setTextColor(...INK); pdf.text(data.number, W - M, 70, { align: 'right' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
  const meta = isInv
    ? [`Issued: ${fmtDate(d.issue_date)}`, `Due: ${fmtDate(d.due_date)}`, `Status: ${data.status || d.status}`]
    : [`Date: ${fmtDate(d.created_at)}`, `Valid until: ${fmtDate(d.valid_until)}`, `Status: ${d.status}`];
  meta.forEach((t, i) => pdf.text(t, W - M, 86 + i * 12, { align: 'right' }));

  // bill to
  let y = 140;
  pdf.setDrawColor(...LINE); pdf.line(M, y - 14, W - M, y - 14);
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
  pdf.text(isInv ? 'BILL TO' : 'PREPARED FOR', M, y);
  pdf.setFontSize(11); pdf.setTextColor(...INK); pdf.text(client.name || '-', M, y + 15);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
  const clientLines = [client.business_name, client.email, client.address].filter(Boolean).join('\n');
  if (clientLines) pdf.text(pdf.splitTextToSize(clientLines, 240), M, y + 29);
  if (project) {
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.text('PROJECT', W / 2 + 40, y);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(...INK); pdf.text(pdf.splitTextToSize(project, 220), W / 2 + 40, y + 15);
  }

  // items
  pdf.autoTable({
    startY: y + 80,
    head: [['Description', 'Qty', 'Unit price', 'Amount']],
    body: items.map(x => [x.description, String(Number(x.quantity)), money(x.unit_price), money(x.quantity * x.unit_price)]),
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9.5, cellPadding: { top: 8, bottom: 8, left: 6, right: 6 }, textColor: INK },
    headStyles: { fillColor: [242, 245, 255], textColor: MUTED, fontStyle: 'bold', fontSize: 8.5 },
    columnStyles: { 0: { cellWidth: 'auto' }, 1: { halign: 'right', cellWidth: 50 }, 2: { halign: 'right', cellWidth: 100 }, 3: { halign: 'right', cellWidth: 100 } },
    didDrawCell: h => { if (h.section === 'body' && h.column.index === 3) { pdf.setDrawColor(...LINE); pdf.line(M, h.cell.y + h.cell.height, W - M, h.cell.y + h.cell.height); } },
    margin: { left: M, right: M }
  });

  // totals
  let ty = pdf.lastAutoTable.finalY + 22;
  const tx = W - M - 200;
  const row = (label, value, bold = false) => {
    if (ty > 760) { pdf.addPage(); ty = 60; }
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(bold ? 11 : 9.5); pdf.setTextColor(...(bold ? INK : MUTED));
    pdf.text(label, tx, ty); pdf.setTextColor(...INK); pdf.text(value, W - M, ty, { align: 'right' }); ty += bold ? 20 : 16;
  };
  row('Subtotal', money(d.subtotal));
  if (Number(d.discount)) row('Discount', `- ${money(d.discount)}`);
  if (Number(d.tax_rate)) row(`Tax (${Number(d.tax_rate)}%)`, money(d.total - (d.subtotal - d.discount)));
  pdf.setDrawColor(...ACCENT); pdf.line(tx, ty - 10, W - M, ty - 10); ty += 4;
  row('Total', money(d.total), true);
  if (isInv) {
    const paid = payments.filter(p => p.verified).reduce((n, p) => n + Number(p.amount), 0);
    if (paid > 0) row('Paid', `- ${money(paid)}`);
    row('Balance due', money(Math.max(0, d.total - paid)), true);
  }

  // notes / terms / bank
  const blocks = [];
  if (isInv && d.payment_terms) blocks.push(['PAYMENT TERMS', d.payment_terms]);
  if (d.notes) blocks.push(['NOTES', d.notes]);
  if (isInv && biz.bank_details) blocks.push(['PAYMENT DETAILS', biz.bank_details]);
  ty += 14;
  blocks.forEach(([t, body]) => {
    const lines = pdf.splitTextToSize(body, W - M * 2);
    if (ty + 20 + lines.length * 12 > 800) { pdf.addPage(); ty = 60; }
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(...MUTED); pdf.text(t, M, ty);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); pdf.setTextColor(...INK); pdf.text(lines, M, ty + 13);
    ty += 28 + lines.length * 12;
  });

  // footer on every page
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
    pdf.text(isInv ? 'Thank you for your business.' : 'Thank you for considering us. This quotation is valid until the date shown above.', M, 818);
    pdf.text(`Page ${i} of ${pages}`, W - M, 818, { align: 'right' });
  }
  const safe = s => String(s || '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '');
  pdf.save(`${data.number}${client.name ? '-' + safe(client.name) : ''}.pdf`);
}

/* ======================================================================
   Reports: per-client report and monthly studio summary
   ====================================================================== */
const safeName = s => String(s || '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '');
const fmtStamp = () => new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function reportShell(pdf, { biz, title, subtitle }) {
  const W = pdf.internal.pageSize.getWidth(), M = 44;
  pdf.setFillColor(...ACCENT); pdf.rect(0, 0, W, 8, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18); pdf.setTextColor(...INK);
  pdf.text(biz.business_name || 'StudioDesk', M, 50);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
  pdf.text(`Generated ${fmtStamp()}`, M, 65);
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(22); pdf.setTextColor(...ACCENT);
  pdf.text(title, W - M, 50, { align: 'right' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(...INK);
  pdf.text(subtitle, W - M, 67, { align: 'right' });
  return { W, M, y: 96 };
}

function kpiRow(pdf, ctx, items) {
  const { W, M } = ctx, gap = 8, bw = (W - M * 2 - gap * (items.length - 1)) / items.length;
  items.forEach(([label, value], i) => {
    const x = M + i * (bw + gap);
    pdf.setFillColor(242, 245, 255); pdf.roundedRect(x, ctx.y, bw, 52, 5, 5, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(...MUTED); pdf.text(label.toUpperCase(), x + 10, ctx.y + 17);
    pdf.setTextColor(...INK);
    let fs = 12; pdf.setFontSize(fs); while (fs > 6 && pdf.getTextWidth(String(value)) > bw - 16) { fs -= 0.5; pdf.setFontSize(fs); }   // shrink to fit, never wrap
    pdf.text(String(value), x + 10, ctx.y + 38);
  });
  ctx.y += 52 + 20;
}

function section(pdf, ctx, heading, head, body, opts = {}) {
  const { W, M } = ctx;
  if (ctx.y > 740) { pdf.addPage(); ctx.y = 56; }
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.setTextColor(...INK); pdf.text(heading, M, ctx.y);
  pdf.autoTable({
    startY: ctx.y + 8, head: [head], theme: 'plain',
    body: body.length ? body : [[{ content: 'Nothing to show.', colSpan: head.length, styles: { textColor: MUTED, fontStyle: 'italic' } }]],
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: { top: 5, bottom: 5, left: 5, right: 5 }, textColor: INK, overflow: 'linebreak' },
    headStyles: { fillColor: [242, 245, 255], textColor: MUTED, fontStyle: 'bold', fontSize: 7.5 },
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
    pdf.setPage(i); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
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
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const ctx = reportShell(pdf, { biz, title: 'CLIENT REPORT', subtitle: c.name || '' });
  const { M } = ctx;

  // client card
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8); pdf.setTextColor(...MUTED); pdf.text('CLIENT', M, ctx.y);
  pdf.setFontSize(13); pdf.setTextColor(...INK); pdf.text(c.name || '-', M, ctx.y + 16);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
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
      return [`INV-${String(i.invoice_number).padStart(4, '0')}`, fmtDate(i.issue_date), fmtDate(i.due_date), money(i.total), money(paidBy[i.id] || 0), i.status === 'Void' ? '-' : money(Math.max(0, i.total - (paidBy[i.id] || 0))), eff];
    }), { columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } } });
  const invNum = Object.fromEntries(invoices.map(i => [i.id, `INV-${String(i.invoice_number).padStart(4, '0')}`]));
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
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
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
  section(pdf, ctx, 'Invoices issued', ['Invoice', 'Client', 'Issued', 'Total', 'Status'], data.invoices.map(i => [`INV-${String(i.invoice_number).padStart(4, '0')}`, data.clientNames[i.client_id] || '-', fmtDate(i.issue_date), money(i.total), i.status]), { columnStyles: { 3: { halign: 'right' } } });
  section(pdf, ctx, 'Payments received', ['Date', 'Client', 'Method', 'Reference', 'Amount'], received.map(p => [fmtDate(p.paid_at), data.clientNames[p.client_id] || '-', p.method, p.reference || '-', money(p.amount)]), { columnStyles: { 4: { halign: 'right' } } });
  section(pdf, ctx, 'Projects in progress (current)', ['Code', 'Project', 'Client', 'Status', 'Progress', 'Deadline'], data.activeProjects.map(p => [`P-${p.project_code}`, p.title, data.clientNames[p.client_id] || '-', p.status, `${p.progress || 0}%`, fmtDate(p.deadline)]), { columnStyles: { 4: { halign: 'right' } } });
  section(pdf, ctx, 'Database activity this month', ['Event', 'Count'], Object.entries(data.activityCounts).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, String(v)]), { columnStyles: { 1: { halign: 'right' } } });

  footers(pdf, `Monthly summary · ${label}`);
  pdf.save(`Monthly-summary-${data.month}.pdf`);
}
