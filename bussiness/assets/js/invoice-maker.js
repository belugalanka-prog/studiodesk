// Invoice Maker: opens only for a signed-in admin. The letterhead, bank accounts and signature come from the database.
// What you type is stored only in this browser (localStorage).
import { supabase } from './supabase.js';
import { requireUser } from './common.js';
import { EMPTY } from './invoice-defaults.js';
import { readDiscount, totalRows } from './line-discount.js';
import { BUILT_IN, onColor, palette, rgb } from './brands.js';

const LIBS = ['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'];
const DRAFT = 'sd-inv-draft', PRESETS = 'sd-inv-presets';
const $ = s => document.querySelector(s);
const fmt = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clone = o => JSON.parse(JSON.stringify(o));
const say = t => { $('#msg').textContent = t; clearTimeout(say.t); say.t = setTimeout(() => $('#msg').textContent = '', 3500); };
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { say('Could not save (browser storage full or blocked).'); return false; } };

const toDataURL = async url => { if (!url) return ''; if (url.startsWith('data:')) return url; try { const b = await (await fetch(url)).blob(); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); } catch (_) { return ''; } };
const fileToDataURL = f => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });

let DEFAULTS = EMPTY, ACCOUNTS = [], PRESET_NAME = 'My invoice', signatures = {};   // filled after sign-in
let S;            // current invoice
let presets = {}; // name -> invoice snapshot

async function baseDefault() {
  const { logoUrl, ...rest } = clone(DEFAULTS);
  return { ...rest, logo: await toDataURL(logoUrl), signature: await toDataURL(signatures[DEFAULTS.brand]) };
}
// Bring drafts/presets saved by the first version of the tool up to the current layout.
function migrate(o, def) {
  if (!o) return clone(def);
  if (o.v === 2) { const r = { ...clone(def), ...o }; r.items = Array.isArray(r.items) && r.items.length ? r.items : clone(def.items); return r; }
  const r = clone(def);
  ['logo', 'signature', 'fromName', 'fromTel', 'invoiceNo'].forEach(k => { if (o[k] !== undefined && o[k] !== '') r[k] = o[k]; });
  if (o.consignee) r.billName = o.consignee;
  if (typeof o.discount === 'number') r.discount = o.discount;
  if (Array.isArray(o.items) && o.items.length) r.items = o.items.map(x => { const L = String(x.desc || '').split('\n').filter(Boolean); return { title: L[0] || '', details: L.slice(1).join('\n'), qty: x.qty, rate: x.rate }; });
  return r;
}

/* ---------- render ---------- */
const gross = it => (Number(it.qty) || 0) * (Number(it.rate) || 0);
const offOf = it => { const d = readDiscount(it.off, gross(it)); return d.error ? { ...d, amount: 0, percent: null } : d; };   // it.off is what was typed: 500 or 10%
const net = it => gross(it) - offOf(it).amount;
function paintItems() {
  $('#items').innerHTML = S.items.map((it, i) => `<div class="item" data-i="${i}"><span class="no">${String(i + 1).padStart(2, '0')}</span><div class="desc"><input data-f="title" placeholder="Service title"><textarea data-f="details" class="details" rows="4" placeholder="Details, one line per bullet point"></textarea></div><input data-f="qty" type="number" min="0" step="any" value="${it.qty}"><input data-f="rate" type="number" min="0" step="0.01" value="${it.rate}" aria-label="Rate"><input data-f="off" autocomplete="off" placeholder="500 or 10%" aria-label="Discount on this service, as an amount or a percentage"><span class="tot">${fmt(net(it))}</span><button type="button" data-act="rm-item" title="Remove row">✕</button></div>`).join('');
  $('#items').querySelectorAll('.item').forEach((el, i) => { el.querySelector('[data-f=title]').value = S.items[i].title || ''; el.querySelector('[data-f=details]').value = S.items[i].details || ''; el.querySelector('[data-f=off]').value = S.items[i].off || ''; });
}
function calc() {
  const sub = S.items.reduce((n, x) => n + net(x), 0), disc = Number(S.discount) || 0, all = S.items.reduce((n, x) => n + gross(x), 0), rows = totalRows(all, all - sub, disc), total = Math.max(0, sub - disc), paid = Number(S.paid) || 0;
  return { rows, total, paid, bal: Math.max(0, total - paid) };
}
function paintTotals() {
  const c = calc();
  $('#t-sums').innerHTML = c.rows.map(r => `<div class="${r.kind}"><span>${r.label}</span><b>${r.kind === 'part' || r.kind === 'off' ? '−' : ''}${fmt(r.value)}</b></div>`).join(''); $('#t-grand').textContent = fmt(c.total); $('#t-bal').textContent = fmt(c.bal);
  $('#t-bal-row').style.display = c.paid > 0 ? '' : 'none';
  document.querySelectorAll('.item').forEach((el, i) => { el.querySelector('.tot').textContent = fmt(net(S.items[i])); });
  return c;
}
function paintAll() {
  document.querySelectorAll('[data-k]').forEach(el => { el.value = S[el.dataset.k] ?? ''; });
  $('#logo-img').src = S.logo || ''; $('#sig-img').src = S.signature || '';
  $('#brand').innerHTML = BUILT_IN.map(b => `<option value="${b.slug}">${b.name}</option>`).join(''); $('#brand').value = BUILT_IN.some(b => b.slug === S.brand) ? S.brand : BUILT_IN[0].slug;
  for (const [id, k] of [['#logo-img', 'logo'], ['#sig-img', 'signature']]) if (!S[k]) $(id).removeAttribute('src');
  paintAcct(); paintItems(); paintTotals();
}
const ACCT_KEYS = ['accName', 'bank', 'branch', 'accNo', 'payNote'];
function paintAcct() {
  $('#acct').innerHTML = ACCOUNTS.map(a => `<option value="${a.id}">${a.label}</option>`).join('') + '<option value="custom">Custom (type details below)</option>';
  const match = ACCOUNTS.find(a => ACCT_KEYS.every(k => (S[k] || '') === (a[k] || '')));
  S.acctId = match ? match.id : 'custom'; $('#acct').value = S.acctId;
}
function paintPresets(sel) {
  const names = Object.keys(presets);
  $('#preset').innerHTML = names.length ? names.map(n => `<option>${n.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</option>`).join('') : '<option value="">No presets yet</option>';
  if (sel && names.includes(sel)) $('#preset').value = sel;
}
const saveDraft = () => store(DRAFT, S);

/* ---------- PDF ---------- */
const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the PDF library. Check your internet connection.')); document.head.append(s); });
let libs; const ensureLibs = () => libs || (libs = (async () => { for (const s of LIBS) await loadScript(s); })().catch(e => { libs = null; throw e; }));
const imgSize = src => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.onerror = () => r(null); i.src = src; });
async function addImg(pdf, data, x, y, maxW, maxH) {
  if (!data) return { w: 0, h: 0 };
  const sz = await imgSize(data); if (!sz) return { w: 0, h: 0 };
  const k = Math.min(maxW / sz[0], maxH / sz[1]), w = sz[0] * k, h = sz[1] * k;
  pdf.addImage(data, /^data:image\/jpe?g/.test(data) ? 'JPEG' : 'PNG', x, y, w, h); return { w, h };
}
const fmtDate = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : (d || ''); };
let NAVY = [20, 40, 90], ON = [255, 255, 255];                    // set from the chosen business before each PDF
const GREY = [244, 246, 250], LINE = [221, 226, 236], MUT = [110, 122, 150], INK = [28, 35, 55];

// Roomy spacing first, then tighter: one page unless it really does not fit.
const SPACING = [{ pad: 11, gap: 22, row: 18, sign: 14 }, { pad: 7, gap: 14, row: 16, sign: 8 }, { pad: 4, gap: 10, row: 14, sign: 2 }, { pad: 2, gap: 8, row: 13, sign: 0 }];
async function makePDF() {
  const bad = S.items.find(it => readDiscount(it.off, gross(it)).error); if (bad) throw new Error(`${bad.title || 'Item'}: ${readDiscount(bad.off, gross(bad)).error}`);
  await ensureLibs();
  let best = null;
  for (const sp of SPACING) { const pdf = await drawPDF(sp); if (!best || pdf.getNumberOfPages() < best.getNumberOfPages()) best = pdf; if (best.getNumberOfPages() === 1) break; }
  const safe = s => String(s || '').replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '');
  best.save(`${safe(S.invoiceNo) || 'Invoice'}${S.billName ? '-' + safe(S.billName).slice(0, 40) : ''}.pdf`);
}
async function drawPDF(sp) {
  const look = palette(BUILT_IN.find(b => b.slug === S.brand) || BUILT_IN[0]).document; NAVY = rgb(look); ON = rgb(onColor(look));
  const { jsPDF } = window.jspdf, pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 44, CW = W - M * 2, cur = (S.currency || 'LKR').trim();
  const c = calc();
  const txt = (t, x, y, o) => pdf.text(String(t), x, y, o);
  const font = (st = 'normal', sz = 10, col = INK) => { pdf.setFont('helvetica', st); pdf.setFontSize(sz); pdf.setTextColor(...col); };
  const label = (t, x, y) => { font('bold', 7.5, MUT); txt(t.toUpperCase(), x, y); };
  const wrap = (t, w) => String(t || '').split('\n').flatMap(l => pdf.splitTextToSize(l || ' ', w));

  // ----- header
  pdf.setFillColor(...NAVY); pdf.rect(0, 0, W, 6, 'F');
  const top = 32, lg = await addImg(pdf, S.logo, M, top, 110, 58);
  const nx = M + (lg.w ? lg.w + 14 : 0);
  font('bold', 17, NAVY); txt(S.fromName || '', nx, top + 24);
  if (S.tagline) { font('normal', 7.5, MUT); txt(S.tagline, nx, top + 38); }
  font('bold', 28, NAVY); txt('INVOICE', W - M, top + 24, { align: 'right' });
  font('normal', 11, INK); if (S.invoiceNo) txt(S.invoiceNo, W - M, top + 42, { align: 'right' });
  const hy = top + Math.max(lg.h, 50) + 14;
  pdf.setDrawColor(...NAVY); pdf.setLineWidth(1.2); pdf.line(M, hy, W - M, hy);

  // ----- from / bill to / meta
  const iy = hy + 24;
  label('From', M, iy); font('bold', 10); txt(S.fromName || '', M, iy + 15); font('normal', 9, MUT);
  const fromLines = [...wrap(S.fromAddress, 165), S.fromTel && `Tel: ${S.fromTel.replace(/^tel[-:\s]*/i, '')}`, S.fromEmail, S.fromWeb, S.regNo && `Reg. No: ${S.regNo}`].filter(Boolean);
  fromLines.forEach((l, i) => txt(l, M, iy + 29 + i * 12));
  const bx = M + 200; label('Bill to', bx, iy); font('bold', 10); const bn = wrap(S.billName, 145); bn.forEach((l, i) => txt(l, bx, iy + 15 + i * 13));
  font('normal', 9, MUT); const ba = wrap(S.billAddress, 145); ba.forEach((l, i) => txt(l, bx, iy + 15 + bn.length * 13 + 2 + i * 12));
  const mx = W - M - 150, meta = [['Invoice date', fmtDate(S.invoiceDate)], S.dueDate && ['Due date', fmtDate(S.dueDate)], S.terms && ['Terms', S.terms], ['Currency', cur]].filter(Boolean);
  meta.forEach(([k, v], i) => { font('bold', 7.5, MUT); txt(k.toUpperCase(), mx, iy + i * 26); font('normal', 9.5, INK); txt(pdf.splitTextToSize(String(v), 150)[0], mx, iy + 12 + i * 26); });
  let y = Math.max(iy + 29 + fromLines.length * 12, iy + 15 + bn.length * 13 + ba.length * 12 + 2, iy + meta.length * 26) + sp.gap + 2;

  // ----- items table (drawn by hand)
  const colNo = M + 12, colDesc = M + 44, hasOff = S.items.some(it => offOf(it).amount), offR = W - M - 92, shift = hasOff ? 72 : 0, qtyR = W - M - 170 - shift, rateR = W - M - 100 - shift, amtR = W - M - 12, descW = qtyR - 50 - colDesc;
  const head = () => { pdf.setFillColor(...NAVY); pdf.rect(M, y, CW, 24, 'F'); font('bold', 8, ON); txt('NO', colNo, y + 15); txt('DESCRIPTION', colDesc, y + 15); txt('QTY', qtyR, y + 15, { align: 'right' }); txt('RATE', rateR, y + 15, { align: 'right' }); if (hasOff) txt('DISCOUNT', offR, y + 15, { align: 'right' }); txt('AMOUNT', amtR, y + 15, { align: 'right' }); y += 24; };
  head();
  const drawRow = (it, i) => {
    font('bold', 10.5); const tl = wrap(it.title, descW); font('normal', 9); const dl = String(it.details || '').split('\n').map(l => l.trim()).filter(Boolean).flatMap(l => pdf.splitTextToSize('•  ' + l, descW - 8));
    const d = offOf(it), base = y + sp.pad + 9, rh = sp.pad * 2 + Math.max(tl.length * 13 + (dl.length ? 4 + dl.length * 12 : 0), d.percent ? 20 : 0);
    if (y + rh > H - 70 && y > 80) { pdf.addPage(); y = 50; head(); return drawRow(it, i); }
    if (i % 2) { pdf.setFillColor(...GREY); pdf.rect(M, y, CW, rh, 'F'); }
    font('normal', 9.5, MUT); txt(String(i + 1).padStart(2, '0'), colNo, base);
    font('bold', 10.5, INK); tl.forEach((l, k) => txt(l, colDesc, base + k * 13));
    font('normal', 9, MUT); dl.forEach((l, k) => txt(l, colDesc + 6, base + tl.length * 13 + 4 + k * 12));
    font('normal', 10, INK); txt(String(it.qty), qtyR, base, { align: 'right' }); txt(fmt(it.rate), rateR, base, { align: 'right' }); txt(fmt(net(it)), amtR, base, { align: 'right' });
    if (d.amount) { font('normal', 10, [180, 40, 40]); txt(`(${fmt(d.amount)})`, offR, base, { align: 'right' }); if (d.percent !== null) { font('normal', 8, MUT); txt(`${d.percent}%`, offR, base + 11, { align: 'right' }); } }
    y += rh; pdf.setDrawColor(...LINE); pdf.setLineWidth(0.6); pdf.line(M, y, W - M, y);
  };
  S.items.forEach(drawRow);

  // ----- payment details (left) + totals (right)
  y += sp.gap;
  const tw = 235, tx = W - M - tw, bw = CW - tw - 24;
  const payRows = [['Account name', S.accName], ['Bank', S.bank], ['Branch', S.branch], ['Account no.', S.accNo]].filter(r => r[1]);
  const pn = wrap(S.payNote, bw - 24).filter(l => l.trim()), pbh = 34 + payRows.length * 15 + (pn.length ? 8 + pn.length * 11 : 0) + 6;
  const sumsH = 8 + c.rows.reduce((n, r) => n + (r.kind === 'part' ? sp.row - 3 : sp.row), 0) + 50 + (c.paid > 0 ? sp.row * 2 : 0);
  if (y + Math.max(pbh, sumsH) > H - 64) { pdf.addPage(); y = 50; }
  pdf.setFillColor(...GREY); pdf.roundedRect(M, y, bw, pbh, 5, 5, 'F');
  label('Payment details', M + 12, y + 20);
  payRows.forEach(([k, v], i) => { font('normal', 8.5, MUT); txt(k, M + 12, y + 38 + i * 15); font('bold', 9.5, INK); txt(String(v), M + 90, y + 38 + i * 15); });
  font('normal', 8.5, MUT); pn.forEach((l, i) => txt(l, M + 12, y + 38 + payRows.length * 15 + 8 + i * 11));
  let ty = y + 8; const row = (k, v, col = INK) => { font('normal', 9.5, MUT); txt(k, tx, ty); font('normal', 9.5, col); txt(v, W - M, ty, { align: 'right' }); ty += sp.row; };
  c.rows.forEach(r => {
    if (r.kind === 'part') { font('normal', 8.5, MUT); txt(r.label, tx + 10, ty); txt(`(${fmt(r.value)})`, W - M, ty, { align: 'right' }); ty += sp.row - 3; }
    else row(r.label, r.kind === 'off' ? `(${fmt(r.value)})` : fmt(r.value), r.kind === 'off' ? [180, 40, 40] : INK);
  });
  ty += 2; pdf.setFillColor(...NAVY); pdf.roundedRect(tx, ty - 6, tw, 38, 5, 5, 'F');
  font('bold', 9, ON); txt('TOTAL DUE', tx + 12, ty + 17); font('bold', 14, ON); txt(`${cur} ${fmt(c.total)}`, W - M - 12, ty + 18, { align: 'right' }); ty += 48;
  if (c.paid > 0) { row('Amount paid', `(${fmt(c.paid)})`); font('bold', 10.5, NAVY); txt('Balance due', tx, ty); txt(`${cur} ${fmt(c.bal)}`, W - M, ty, { align: 'right' }); ty += 18; }
  y = Math.max(y + pbh, ty) + sp.gap - 4;
  if (S.notes && S.notes.trim()) { const nl = wrap(S.notes, CW); if (y + 13 + nl.length * 12 > H - 64) { pdf.addPage(); y = 50; } label('Notes', M, y); font('normal', 9, INK); nl.forEach((l, i) => txt(l, M, y + 13 + i * 12)); y += 18 + nl.length * 12; }

  // ----- signature
  const st = wrap(S.signTitle, 300).filter(l => l.trim());
  y += sp.sign; if (y + 54 + 41 + Math.max(0, st.length - 1) * 12 > H - 62) { pdf.addPage(); y = 64; }
  await addImg(pdf, S.signature, M, y, 140, 48);
  const ly = y + 54; pdf.setDrawColor(...INK); pdf.setLineWidth(0.7); pdf.line(M, ly, M + 170, ly); pdf.line(W - M - 150, ly, W - M, ly);
  label('Authorized signature', M, ly + 12); label('Date', W - M - 150, ly + 12);
  if (S.signDate) { font('normal', 10, INK); txt(fmtDate(S.signDate), W - M - 75, ly - 5, { align: 'center' }); }
  font('bold', 10.5, INK); txt(S.signName || '', M, ly + 28); font('normal', 9, MUT);
  st.forEach((l, i) => txt(l, M, ly + 41 + i * 12));

  // ----- footer on every page
  const info = [S.fromName, S.fromAddress, S.fromTel && `Tel: ${S.fromTel.replace(/^tel[-:\s]*/i, '')}`, S.fromEmail, S.fromWeb, S.regNo && `Reg. No: ${S.regNo}`].filter(Boolean).join('  |  ');
  const n = pdf.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    pdf.setPage(p); pdf.setDrawColor(...LINE); pdf.setLineWidth(0.6); pdf.line(M, H - 58, W - M, H - 58);
    font('normal', 7.5, MUT); pdf.splitTextToSize(info, CW).slice(0, 2).forEach((l, i) => txt(l, W / 2, H - 46 + i * 10, { align: 'center' }));
    if (S.footerNote) { font('bold', 8.5, NAVY); txt(S.footerNote, W / 2, H - 22, { align: 'center' }); }
    if (n > 1) { font('normal', 7.5, MUT); txt(`Page ${p} of ${n}`, W - M, H - 22, { align: 'right' }); }
  }
  return pdf;
}

/* ---------- events ---------- */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'acct') return;
  if (t.dataset.k) S[t.dataset.k] = t.type === 'number' ? Number(t.value) || 0 : t.value;
  else if (t.dataset.f) { const i = Number(t.closest('.item').dataset.i); S.items[i][t.dataset.f] = ['title', 'details', 'off'].includes(t.dataset.f) ? t.value : Number(t.value) || 0; }
  else return;
  if (ACCT_KEYS.includes(t.dataset.k)) paintAcct();
  paintTotals(); saveDraft();
});
// Changing the business swaps the letterhead and signature, and leaves the client, items and dates alone.
$('#brand').addEventListener('change', async e => {
  const b = BUILT_IN.find(x => x.slug === e.target.value), own = b.slug === DEFAULTS.brand;
  Object.assign(S, { brand: b.slug, fromName: b.name, tagline: b.tagline || '', logo: await toDataURL(b.logo), signature: await toDataURL(signatures[b.slug]), signName: b.signatory_name || '', signTitle: own ? DEFAULTS.signTitle : b.name,
    ...Object.fromEntries(['fromAddress', 'fromTel', 'fromEmail', 'fromWeb', 'regNo'].map(k => [k, own ? DEFAULTS[k] : ''])) });
  paintAll(); saveDraft(); say(own ? `Letterhead: ${b.name}.` : `Letterhead: ${b.name}. Add its address and phone, and check the bank account.`);
});
$('#acct').addEventListener('change', async e => {
  const a = ACCOUNTS.find(x => x.id === e.target.value); if (!a) { S.acctId = 'custom'; return; }
  ACCT_KEYS.forEach(k => { S[k] = a[k] || ''; });
  document.querySelectorAll('[data-k]').forEach(el => { if (ACCT_KEYS.includes(el.dataset.k)) el.value = S[el.dataset.k]; });
  S.fromTel = a.tel; S.signName = a.signName; S.signTitle = S.brand === DEFAULTS.brand ? a.signTitle : S.fromName; S.signature = a.signImg ? await toDataURL(signatures[DEFAULTS.brand]) : '';
  document.querySelectorAll('[data-k=signName],[data-k=signTitle],[data-k=fromTel]').forEach(el => { el.value = S[el.dataset.k]; });
  if (S.signature) $('#sig-img').src = S.signature; else $('#sig-img').removeAttribute('src');
  S.acctId = a.id; saveDraft();
});
for (const [inputId, key, imgId] of [['#logo-file', 'logo', '#logo-img'], ['#sig-file', 'signature', '#sig-img']]) {
  $(inputId).addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 1.5e6) { say('Image too large (max 1.5 MB).'); return; } S[key] = await fileToDataURL(f); $(imgId).src = S[key]; saveDraft(); e.target.value = ''; });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, name = $('#preset').value;
  try {
    if (act === 'add-item') { S.items.push({ title: '', details: '', qty: 1, rate: 0 }); paintItems(); paintTotals(); saveDraft(); }
    else if (act === 'rm-item') { if (S.items.length > 1) S.items.splice(Number(b.closest('.item').dataset.i), 1); else S.items[0] = { title: '', details: '', qty: 1, rate: 0 }; paintItems(); paintTotals(); saveDraft(); }
    else if (act === 'clear-logo') { S.logo = ''; $('#logo-img').removeAttribute('src'); saveDraft(); }
    else if (act === 'clear-sig') { S.signature = ''; $('#sig-img').removeAttribute('src'); saveDraft(); }
    else if (act === 'load') { if (presets[name]) { S = migrate(presets[name], await baseDefault()); paintAll(); saveDraft(); say(`Loaded “${name}”.`); } }
    else if (act === 'save-new') { const n = (prompt('Name for this preset:') || '').trim(); if (!n) return; if (presets[n] && !confirm(`Replace the existing preset “${n}”?`)) return; presets[n] = clone(S); if (store(PRESETS, presets)) { paintPresets(n); say(`Saved preset “${n}”.`); } }
    else if (act === 'update') { if (!presets[name]) return say('Pick a preset first.'); if (confirm(`Overwrite “${name}” with what is on screen?`)) { presets[name] = clone(S); if (store(PRESETS, presets)) say(`Updated “${name}”.`); } }
    else if (act === 'delete') { if (presets[name] && confirm(`Delete preset “${name}”?`)) { delete presets[name]; store(PRESETS, presets); paintPresets(); say('Preset deleted.'); } }
    else if (act === 'reset') { if (confirm('Discard the current content and go back to the default?')) { S = await baseDefault(); paintAll(); saveDraft(); } }
    else if (act === 'pdf') { b.disabled = true; try { await makePDF(); } finally { b.disabled = false; } }
  } catch (err) { say(err.message || 'Something went wrong.'); }
});

/* ---------- boot ---------- */
(async () => {
  const me = await requireUser('admin');
  if (!me) return;                                              // on the way to the sign-in page
  const { data: own, error } = await supabase.from('invoice_maker').select('data').eq('id', true).maybeSingle();
  if (own) { DEFAULTS = { ...EMPTY, ...own.data.defaults }; ACCOUNTS = own.data.accounts || []; PRESET_NAME = own.data.presetName || PRESET_NAME; }
  signatures = Object.fromEntries((me.brands || []).map(b => [b.slug, b.signature]));
  document.body.hidden = false;
  if (error) say('Your saved letterhead and bank accounts could not be loaded.');
  const def = await baseDefault();
  const saved = load(PRESETS) || {};
  presets = Object.fromEntries(Object.entries(saved).map(([n, p]) => [n, migrate(p, def)]));
  if (!Object.keys(presets).length) presets[PRESET_NAME] = clone(def);
  store(PRESETS, presets);
  S = migrate(load(DRAFT), def);
  paintAll(); paintPresets();
})().catch(e => { document.body.hidden = false; document.body.textContent = e.message || 'Could not open the Invoice Maker. Reload the page.'; });
