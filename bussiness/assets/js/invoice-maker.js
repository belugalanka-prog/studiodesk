// Invoice Maker: no login, no database. Everything is editable and stored only in this browser (localStorage).
import { DEFAULTS, DEFAULT_PRESET_NAME } from './invoice-defaults.js';

const LIBS = ['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'];
const DRAFT = 'sd-inv-draft', PRESETS = 'sd-inv-presets';
const $ = s => document.querySelector(s);
const fmt = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clone = o => JSON.parse(JSON.stringify(o));
const say = t => { $('#msg').textContent = t; clearTimeout(say.t); say.t = setTimeout(() => $('#msg').textContent = '', 3500); };
const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { say('Could not save (browser storage full or blocked).'); return false; } };

const toDataURL = async url => { if (!url) return ''; try { const b = await (await fetch(url)).blob(); return await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); } catch (_) { return ''; } };
const fileToDataURL = f => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });

let S;            // current invoice
let presets = {}; // name -> invoice snapshot

async function baseDefault() {
  const { logoUrl, signatureUrl, ...rest } = clone(DEFAULTS);
  return { ...rest, logo: await toDataURL(logoUrl), signature: await toDataURL(signatureUrl) };
}

/* ---------- render ---------- */
function paintItems() {
  $('#items').innerHTML = S.items.map((it, i) => `<div class="item" data-i="${i}"><span class="no">${String(i + 1).padStart(2, '0')}</span><textarea class="desc" data-f="desc" rows="3" placeholder="Description"></textarea><input data-f="qty" type="number" min="0" step="any" value="${it.qty}"><input data-f="rate" type="number" min="0" step="0.01" value="${it.rate}"><span class="tot">${fmt(it.qty * it.rate)}</span><button type="button" data-act="rm-item" title="Remove row">✕</button></div>`).join('');
  $('#items').querySelectorAll('.item').forEach((el, i) => { el.querySelector('.desc').value = S.items[i].desc; });
}
function paintTotals() {
  const sub = S.items.reduce((n, x) => n + x.qty * x.rate, 0), grand = sub - (Number(S.discount) || 0);
  $('#t-sub').textContent = fmt(sub); $('#t-grand').textContent = fmt(grand);
  document.querySelectorAll('.item').forEach((el, i) => { el.querySelector('.tot').textContent = fmt(S.items[i].qty * S.items[i].rate); });
  return { sub, grand };
}
function paintAll() {
  document.querySelectorAll('[data-k]').forEach(el => { el.value = S[el.dataset.k] ?? ''; });
  $('#logo-img').src = S.logo || ''; $('#sig-img').src = S.signature || '';
  paintItems(); paintTotals();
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
  if (!data) return 0;
  const sz = await imgSize(data); if (!sz) return 0;
  const k = Math.min(maxW / sz[0], maxH / sz[1]), w = sz[0] * k, h = sz[1] * k;
  pdf.addImage(data, /^data:image\/jpe?g/.test(data) ? 'JPEG' : 'PNG', x, y, w, h); return h;
}
async function makePDF() {
  await ensureLibs();
  const { jsPDF } = window.jspdf, pdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 44, INK = [28, 43, 81], MUT = [110, 122, 150];
  pdf.setTextColor(...INK);
  // letterhead
  const lh = await addImg(pdf, S.logo, M, 40, 120, 64);
  let y = 40 + (lh || 0) + 16;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13); pdf.text(S.fromName || '', M, y);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10);
  const addr = [S.fromAddress, S.fromTel && `Tel-${S.fromTel.replace(/^tel[-:\s]*/i, '')}`].filter(Boolean).join('\n');
  const al = pdf.splitTextToSize(addr, 300); pdf.text(al, M, y + 14); y += 14 + al.length * 12 + 8;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(24); pdf.text('INVOICE', W - M, 62, { align: 'right' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(...MUT);
  [S.invoiceNo && `No: ${S.invoiceNo}`, S.invoiceDate && `Date: ${S.invoiceDate}`].filter(Boolean).forEach((t, i) => pdf.text(t, W - M, 80 + i * 14, { align: 'right' }));
  pdf.setTextColor(...INK);
  // consignee
  y = Math.max(y, 130) + 6;
  pdf.setFont('helvetica', 'bold'); pdf.text('Consignee Name:', M, y);
  pdf.setFont('helvetica', 'normal'); const cl = pdf.splitTextToSize(S.consignee || '', W - M * 2 - 100); pdf.text(cl, M + 100, y); y += Math.max(1, cl.length) * 13 + 12;
  // table
  const { sub, grand } = paintTotals(), disc = Number(S.discount) || 0;
  const body = S.items.map((x, i) => [String(i + 1).padStart(2, '0'), x.desc, String(x.qty), fmt(x.rate), fmt(x.qty * x.rate)]);
  if (disc) body.push(['', 'Discount', '', fmt(disc), fmt(disc)]);
  body.push([{ content: 'Grand Total', colSpan: 4, styles: { halign: 'right', fontStyle: 'bold' } }, { content: fmt(grand), styles: { fontStyle: 'bold' } }]);
  pdf.autoTable({
    startY: y, theme: 'grid', head: [['No', 'Description', 'Qty.', 'Rate', 'Total Amount']], body,
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 7, textColor: INK, lineColor: [190, 198, 220], lineWidth: 0.6 },
    headStyles: { fillColor: [242, 245, 255], textColor: INK, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 34 }, 2: { halign: 'right', cellWidth: 44 }, 3: { halign: 'right', cellWidth: 80 }, 4: { halign: 'right', cellWidth: 90 } },
    didParseCell: h => { if (h.section === 'head' && h.column.index >= 2) h.cell.styles.halign = 'right'; },
    margin: { left: M, right: M }
  });
  y = pdf.lastAutoTable.finalY + 26;
  // payment note
  const pl = pdf.splitTextToSize(S.payNote || '', W - M * 2);
  const need = pl.length * 13 + 190; if (y + need > H - 40) { pdf.addPage(); y = 60; }
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.text(pl, M, y); y += pl.length * 13 + 22;
  // signature block
  const sh = await addImg(pdf, S.signature, M, y, 150, 50);
  const ly = y + 54;
  pdf.setLineDashPattern([1.5, 2.5], 0); pdf.setDrawColor(...INK);
  pdf.line(M, ly, M + 160, ly); pdf.line(W - M - 150, ly, W - M, ly); pdf.setLineDashPattern([], 0);
  if (S.signDate) pdf.text(S.signDate, W - M - 75, ly - 4, { align: 'center' });
  pdf.setFont('helvetica', 'bold'); pdf.text('Authorized Signature', M, ly + 14); pdf.text('Date', W - M - 150, ly + 14);
  pdf.setFont('helvetica', 'normal');
  const tl = pdf.splitTextToSize([S.signName, S.signTitle].filter(Boolean).join('\n'), 320); pdf.text(tl, M, ly + 28);
  const safe = String(S.consignee || 'invoice').split('\n')[0].replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  pdf.save(`Invoice${S.invoiceNo ? '-' + S.invoiceNo.replace(/[^\w\-]+/g, '_') : ''}-${safe}.pdf`);
}

/* ---------- events ---------- */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.k) S[t.dataset.k] = t.type === 'number' ? Number(t.value) : t.value;
  else if (t.dataset.f) { const i = Number(t.closest('.item').dataset.i); S.items[i][t.dataset.f] = t.dataset.f === 'desc' ? t.value : Number(t.value) || 0; }
  else return;
  paintTotals(); saveDraft();
});
for (const [inputId, key, imgId] of [['#logo-file', 'logo', '#logo-img'], ['#sig-file', 'signature', '#sig-img']]) {
  $(inputId).addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 1.5e6) { say('Image too large (max 1.5 MB).'); return; } S[key] = await fileToDataURL(f); $(imgId).src = S[key]; saveDraft(); e.target.value = ''; });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, name = $('#preset').value;
  try {
    if (act === 'add-item') { S.items.push({ desc: '', qty: 1, rate: 0 }); paintItems(); paintTotals(); saveDraft(); }
    else if (act === 'rm-item') { if (S.items.length > 1) S.items.splice(Number(b.closest('.item').dataset.i), 1); else S.items[0] = { desc: '', qty: 1, rate: 0 }; paintItems(); paintTotals(); saveDraft(); }
    else if (act === 'clear-logo') { S.logo = ''; $('#logo-img').removeAttribute('src'); saveDraft(); }
    else if (act === 'clear-sig') { S.signature = ''; $('#sig-img').removeAttribute('src'); saveDraft(); }
    else if (act === 'load') { if (presets[name]) { S = clone(presets[name]); paintAll(); saveDraft(); say(`Loaded “${name}”.`); } }
    else if (act === 'save-new') { const n = (prompt('Name for this preset:') || '').trim(); if (!n) return; if (presets[n] && !confirm(`Replace the existing preset “${n}”?`)) return; presets[n] = clone(S); if (store(PRESETS, presets)) { paintPresets(n); say(`Saved preset “${n}”.`); } }
    else if (act === 'update') { if (!presets[name]) return say('Pick a preset first.'); if (confirm(`Overwrite “${name}” with what is on screen?`)) { presets[name] = clone(S); if (store(PRESETS, presets)) say(`Updated “${name}”.`); } }
    else if (act === 'delete') { if (presets[name] && confirm(`Delete preset “${name}”?`)) { delete presets[name]; store(PRESETS, presets); paintPresets(); say('Preset deleted.'); } }
    else if (act === 'reset') { if (confirm('Discard the current content and go back to the default?')) { S = await baseDefault(); paintAll(); saveDraft(); } }
    else if (act === 'pdf') { b.disabled = true; try { await makePDF(); } finally { b.disabled = false; } }
  } catch (err) { say(err.message || 'Something went wrong.'); }
});

/* ---------- boot ---------- */
(async () => {
  presets = load(PRESETS) || {};
  const def = await baseDefault();
  if (!Object.keys(presets).length) { presets[DEFAULT_PRESET_NAME] = clone(def); store(PRESETS, presets); }
  S = load(DRAFT) || def;
  S.items = Array.isArray(S.items) && S.items.length ? S.items : clone(def.items);
  paintAll(); paintPresets();
})();
