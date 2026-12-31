import { supabase } from './supabase.js';
import { requireUser, signOut, money, date, toast, escapeHTML as h, setCurrency } from './common.js';
import { downloadPDF, downloadClientReport, downloadMonthlyReport, downloadDocument, unprintable } from './pdf.js';
import { DOCS, DOC_STATUSES, fieldsOf, prefill, printable } from './documents.js';
import { bankAccounts } from './branding.js';
import { downloadCSV } from './csv.js';
import { icon } from './icons.js';
import { lineNet, lineOff, percentOf, readDiscount, savedRows, totalRows } from './line-discount.js';
import { ALL, BUILT_IN, FONTS, COLOR_FIELDS, applyLook, asset, cacheBrands, cachedBrands, contrast, cssVars, fontVars, fontsHref, fontsOf, forgetBrands, isDark, isHex, logoHTML, markHTML, onColor, palette, saveActive, savedActive, saveSlug, tokens } from './brands.js';

/* ---------- setup ---------- */
const clientMode = document.body.dataset.role === 'client';
const page = (location.pathname.split('/').pop() || '').replace(/\.html$/, '');
const params = new URLSearchParams(location.search);
const state = { user: null, profile: null, biz: {}, settings: {}, brands: [], active: ALL, multi: false };   // multi: supabase/brands.sql has been run
const $ = s => document.querySelector(s);
const today = () => new Date().toLocaleDateString('en-CA');
const monthKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
const sum = (arr, f) => arr.reduce((n, x) => n + Number(f(x) || 0), 0);
const clean = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v]));

const PROJECT_STATUSES = ['New Enquiry', 'Quotation Sent', 'Awaiting Confirmation', 'Confirmed', 'In Progress', 'Internal Review', 'Client Review', 'Revision Requested', 'Approved', 'Ready for Delivery', 'Completed', 'On Hold', 'Cancelled'];
const FILE_CATEGORIES = ['References', 'Original Photos', 'Raw Videos', 'Design Files', 'Previews', 'Edited Videos', 'Final Deliverables', 'Documents', 'Invoices', 'Receipts'];
const QUOTE_STATUSES = ['Draft', 'Sent', 'Accepted', 'Declined', 'Expired'];
const EXPENSE_CATS = ['Equipment', 'Freelancers', 'Software', 'Travel', 'Marketing', 'Rent & utilities', 'Other'];
const EVENT_KINDS = ['Shoot', 'Meeting', 'Delivery', 'Other'];
const EXPORT_RANGES = [['all', 'All time'], ['month', 'This month'], ['last', 'Last month'], ['year', 'This year'], ['lastyear', 'Last year']];

const navAdmin = [
  ['', [['Dashboard', 'dashboard.html', 'home'], ['Calendar', 'calendar.html', 'calendar'], ['Messages', 'messages.html', 'messages']]],
  ['WORK', [['Clients', 'clients.html', 'clients'], ['Projects', 'projects.html', 'projects'], ['Tasks', 'tasks.html', 'tasks'], ['Files', 'files.html', 'files'], ['Documents', 'documents.html', 'quote'], ['Portfolio', 'portfolio.html', 'portfolio']]],
  ['MONEY', [['Quotations', 'quotations.html', 'quote'], ['Invoices', 'invoices.html', 'invoice'], ['Payments', 'payments.html', 'payments'], ['Expenses', 'expenses.html', 'expenses'], ['Services', 'services.html', 'services'], ['Reports', 'reports.html', 'reports']]],
  ['SET UP', [['Businesses', 'businesses.html', 'business'], ['Settings', 'settings.html', 'settings'], ['Audit log', 'audit.html', 'audit']]]
];
const navClient = [['', [['Overview', 'client-dashboard.html', 'home'], ['My projects', 'client-projects.html', 'projects'], ['Files', 'client-files.html', 'files'], ['Quotations', 'client-quotations.html', 'quote'], ['Invoices', 'client-invoices.html', 'invoice'], ['Messages', 'client-messages.html', 'messages'], ['My profile', 'client-profile.html', 'profile']]]];
const nav = clientMode ? navClient : navAdmin;
const parentPage = { 'client-details': 'clients', 'project-details': 'projects', 'invoice-details': 'invoices', 'client-project-details': 'client-projects', 'client-invoice-details': 'client-invoices', 'quotation-details': 'quotations', 'client-quotation-details': 'client-quotations' };

const VIEWS = {
  dashboard: { title: 'Dashboard', sub: 'Here’s what’s happening across your studio.', render: () => dashboard() },
  'client-dashboard': { title: 'Overview', sub: 'Your projects, updates and next steps.', render: () => dashboard() },
  clients: { title: 'Clients', sub: 'Manage relationships and keep every client detail in one place.', action: ['＋ New client', 'client'], export: 'clients', render: () => clientsList() },
  'client-details': { title: 'Client', sub: 'Contact details, projects and portal access.', render: () => clientDetails() },
  projects: { title: 'Projects', sub: 'Track creative work from enquiry through final delivery.', action: ['＋ New project', 'project'], render: () => projectsList() },
  'project-details': { title: 'Project', sub: 'Status, tasks, files and conversation.', render: () => projectDetails() },
  tasks: { title: 'Tasks', sub: 'Keep the next actions and deadlines in view.', action: ['＋ New task', 'task'], render: () => tasksList() },
  quotations: { title: 'Quotations', sub: 'Prepare and follow up on project quotations.', action: ['＋ New quotation', 'quote'], render: () => quotationsList() },
  services: { title: 'Services', sub: 'Your price list. Pick these when building quotations and invoices.', action: ['＋ New service', 'service'], render: () => servicesList() },
  'quotation-details': { title: 'Quotation', sub: 'Line items, status and PDF.', render: () => quotationDetails() },
  'client-quotations': { title: 'Quotations', sub: 'Quotes your studio has sent you.', render: () => quotationsList() },
  'client-quotation-details': { title: 'Quotation', sub: 'Review, accept or decline.', render: () => quotationDetails() },
  invoices: { title: 'Invoices', sub: 'Track billing and outstanding balances.', action: ['＋ New invoice', 'invoice'], export: 'invoices', render: () => invoicesList() },
  'invoice-details': { title: 'Invoice', sub: 'Line items, payments and balance.', render: () => invoiceDetails() },
  payments: { title: 'Payments', sub: 'Review verified receipts and payment history.', action: ['＋ Record payment', 'payment'], export: 'payments', render: () => paymentsList() },
  files: { title: 'Files', sub: 'Project assets and client approved deliverables.', action: ['＋ Upload files', 'upload'], render: () => filesList() },
  documents: { title: 'Documents', sub: 'Agreements, proposals and forms for your clients, in your business’s look.', render: () => documentsView() },
  messages: { title: 'Messages', sub: 'Project conversations in one place.', action: ['＋ New message', 'message'], render: () => messagesList() },
  expenses: { title: 'Expenses', sub: 'Equipment, freelancers, software and other costs.', action: ['＋ Add expense', 'expense'], export: 'expenses', render: () => expensesList() },
  calendar: { title: 'Calendar', sub: 'Deadlines, shoots, tasks and invoices due.', render: () => calendarView() },
  portfolio: { title: 'Portfolio', sub: 'Your public website: the work it shows and the requests it brings in.', render: () => portfolioPage() },
  audit: { title: 'Audit log', sub: 'Who changed what, and who signed in.', render: () => auditView() },
  reports: { title: 'Reports', sub: 'A clear view of your business activity.', render: () => reports() },
  activity: { title: 'Audit log', sub: 'Who changed what, and who signed in.', render: () => auditView() },
  businesses: { title: 'Businesses', sub: 'The names you trade under. Each has its own look, details and documents.', render: () => businessesView() },
  settings: { title: 'Settings', sub: 'Currency and security for the whole workspace.', render: () => settings() },
  'client-projects': { title: 'My projects', sub: 'Follow progress and deadlines for your projects.', render: () => projectsList() },
  'client-project-details': { title: 'Project', sub: 'Status, tasks, files and conversation.', render: () => projectDetails() },
  'client-files': { title: 'Files', sub: 'Files your studio has shared with you.', render: () => filesList() },
  'client-invoices': { title: 'Invoices', sub: 'Your invoices and balances.', render: () => invoicesList() },
  'client-invoice-details': { title: 'Invoice', sub: 'Line items, payments and balance.', render: () => invoiceDetails() },
  'client-messages': { title: 'Messages', sub: 'Project conversations with your studio.', action: ['＋ New message', 'message'], render: () => messagesList() },
  'client-profile': { title: 'My profile', sub: 'Your contact details and account.', render: () => clientProfile() }
};
VIEWS.activity = VIEWS.audit; // an older address of the same page
const view = VIEWS[page] || (clientMode ? VIEWS['client-dashboard'] : VIEWS.dashboard);

/* ---------- layout ---------- */
function layout() {
  const active = (parentPage[page] || (page === 'activity' ? 'audit' : page)) + '.html';
  const exportHtml = view.export ? `<select class="field inline-select" id="export-range" aria-label="Export period">${EXPORT_RANGES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><button class="button" data-action="export-csv" data-kind="${view.export}">Export CSV</button>` : '';
  const actionHtml = exportHtml + (view.action ? `<button class="button primary" data-create="${view.action[1]}">${view.action[0]}</button>` : '');
  document.body.innerHTML = `<div class="app-shell"><aside class="sidebar" id="sidebar"><div class="switcher" id="switcher"></div><nav aria-label="Main">${nav.map(([group, links]) => `${group ? `<div class="nav-label">${group}</div>` : ''}${links.map(([label, url, ic]) => `<a class="nav-link ${active === url ? 'active' : ''}" ${active === url ? 'aria-current="page"' : ''} href="${url}">${icon(ic)}<span>${label}</span></a>`).join('')}`).join('')}</nav><div class="sidebar-bottom"><div class="side-user"><span class="side-name"><b data-user-name>&nbsp;</b><span>${clientMode ? 'Client' : 'Administrator'}</span></span><button class="icon-btn" data-action="signout" title="Sign out" aria-label="Sign out">${icon('signout')}</button></div></div></aside><div class="scrim" data-action="nav"></div><main class="main"><header class="topbar"><button class="icon-btn nav-toggle" data-action="nav" aria-label="Open menu" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button><span class="crumb"><span id="crumb-brand"></span><span id="crumb-title">${h(view.title)}</span></span><div class="top-actions"><span class="bell-wrap"><button class="icon-btn bell" data-action="bell" title="Notifications" aria-label="Notifications">${icon('bell')}<span id="bell-count" class="bell-count hidden"></span></button><div id="bell-pop" class="pop hidden"></div></span><button class="icon-btn" data-action="theme" title="Light or dark" aria-label="Switch between light and dark">${icon('theme')}</button><span class="avatar" data-avatar aria-hidden="true"></span></div></header><section class="page-content"><div class="page-head"><div><h1 id="page-title">${h(view.title)}</h1><p id="page-sub">${h(view.sub)}</p></div><div id="page-action" class="head-actions">${actionHtml}</div></div><div id="notice"></div><div id="content"><div class="panel skeleton" aria-label="Loading"><i></i><i></i><i></i><i></i></div></div></section></main></div>`;
  paintBrand();
}
const setHead = (title, sub) => { if (title) { $('#page-title').textContent = title; $('#crumb-title').textContent = title; setTitle(); } if (sub !== undefined) $('#page-sub').textContent = sub; };
const setTitle = () => { document.title = `${$('#page-title').textContent} · ${state.active.id === 'all' ? 'StudioDesk' : state.active.name}`; };
const setAction = html => { $('#page-action').innerHTML = html; };
const content = html => {
  $('#content').innerHTML = html;
  // Phones show each table row as a small card, so every cell needs to know its column name.
  document.querySelectorAll('#content table').forEach(t => { const heads = [...t.querySelectorAll('thead th')].map(x => x.textContent); t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { if (td.colSpan === 1 && heads[i]) td.dataset.label = heads[i]; })); });
};

/* ---------- businesses: which one is active ---------- */
const liveBrands = () => state.brands.filter(b => !b.archived_at);
const mainBrand = () => state.brands.find(b => b.is_default) || state.brands[0] || BUILT_IN[0];
const brandById = id => state.brands.find(b => b.id === id) || (state.active.id !== 'all' ? state.active : mainBrand());
/** Everything a document needs to print: the business's own details plus the shared currency. */
const bizOf = doc => { const b = brandById(doc?.brand_id); return { ...(state.multi ? {} : state.settings), ...b, business_name: state.multi ? b.name : state.settings.business_name || b.name, currency: state.settings.currency || 'LKR' }; };
const several = () => state.multi && (clientMode ? state.brands : liveBrands()).length > 1;
/** Small label saying which business a row belongs to. Only shown where rows can be mixed. */
const bizTag = (r, always = clientMode) => several() && r?.brand_id && (always || state.active.id === 'all') ? `<span class="biz-tag"><i style="background:${palette(brandById(r.brand_id)).primary}"></i>${h(brandById(r.brand_id).name)}</span>` : '';

function paintBrand() {
  const b = state.active, dark = document.documentElement.classList.contains('dark'), sideDark = isDark(tokens(b, dark).sidebar);
  const pickable = !clientMode && (several() || (!state.user && cachedBrands().length > 1));
  const list = [...(pickable ? liveBrands() : []), ...(pickable ? [ALL] : [])];
  $('#switcher').innerHTML = pickable
    ? `<button class="switch-btn" data-action="switcher" aria-haspopup="true" aria-expanded="false" aria-label="Business: ${h(b.name)}. Switch business"><span class="switch-logo">${logoHTML(b, sideDark)}</span>${icon('switch')}</button><div class="switch-pop hidden" id="switch-pop"><div class="pop-head">Switch business</div>${list.map(x => `<button class="switch-item" data-action="switch-brand" data-id="${h(x.id)}" ${x.id === b.id ? 'aria-current="true"' : ''}>${markHTML(x)}<span><b>${h(x.name)}</b><small>${h(x.tagline || '')}</small></span>${x.id === b.id ? icon('check') : ''}</button>`).join('')}<a class="switch-manage" href="businesses.html">Manage businesses</a></div>`
    : `<a class="switch-btn" href="${clientMode ? 'client-dashboard.html' : 'dashboard.html'}"><span class="switch-logo">${logoHTML(b, sideDark)}</span></a>`;
  $('#crumb-brand').textContent = b.id === 'all' ? 'All businesses' : b.name;
  setTitle();
}
function setActive(b) {
  state.active = b; applyLook(b); saveSlug(b);
  if (!clientMode) saveActive(b);
  state.biz = bizOf(b.id === 'all' ? null : { brand_id: b.id });
  paintBrand();
}
/** A page about one record always wears that record's business. */
function follow(record) {
  if (!state.multi || !record?.brand_id || record.brand_id === state.active.id) return;
  const b = state.brands.find(x => x.id === record.brand_id); if (!b) return;
  if (clientMode) return setActive(b);
  if (state.active.id !== 'all') { setActive(b); toast(`Switched to ${b.name}`); }
}

/* ---------- data helpers ---------- */
async function q(table, cols = '*', mod) {
  let r = supabase.from(table).select(cols);
  if (mod) r = mod(r);
  const { data, error } = await r;
  if (error) throw error;
  return data || [];
}
async function one(table, cols, id) {
  const { data, error } = await supabase.from(table).select(cols).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}
// Adds "only the active business" to a query. Tasks, files and messages follow their project; payments and slips their invoice.
const OWN_BRAND = ['projects', 'quotations', 'invoices', 'expenses', 'events', 'documents'];
const VIA_BRAND = { project_tasks: 'projects', project_files: 'projects', messages: 'projects', payments: 'invoices', payment_slips: 'invoices' };
function scoped(run, table, cols = '*', mod = r => r) {
  const id = state.active.id;
  if (clientMode || !state.multi || id === 'all') return run(table, cols, mod);
  if (OWN_BRAND.includes(table)) return run(table, cols, r => mod(r.eq('brand_id', id)));
  if (VIA_BRAND[table]) return run(table, `${cols},_biz:${VIA_BRAND[table]}!inner(brand_id)`, r => mod(r.eq('_biz.brand_id', id)));
  return run(table, cols, mod);
}
const bq = (...a) => scoped(q, ...a), bqAll = (...a) => scoped(qAll, ...a), safeBq = (...a) => bq(...a).catch(() => []);
const INV = () => `invoices(invoice_number${state.multi ? ',brand_id' : ''},clients(name))`;
/** Clients are shared. A business lists those it registered and those it has worked with. */
async function clientsOf(cols = '*') {
  const rows = await q('clients', cols + (state.multi && cols !== '*' ? ',brand_id' : ''), newest);
  if (!state.multi || clientMode || state.active.id === 'all') return rows;
  const used = new Set((await Promise.all(['projects', 'quotations', 'invoices'].map(t => bqAll(t, 'id,client_id')))).flat().map(x => x.client_id));
  return rows.filter(c => c.brand_id === state.active.id || used.has(c.id));
}
const newest = r => r.order('created_at', { ascending: false });
// Tables added by features.sql: the rest of the app keeps working until that file has been run.
const safeQ = (...a) => q(...a).catch(() => []);
async function qAll(table, cols, mod) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    let r = supabase.from(table).select(cols); if (mod) r = mod(r);
    const { data, error } = await r.order('id').range(from, from + 999);
    if (error) throw error; out.push(...data); if (data.length < 1000) break;
  }
  return out;
}
const monthOf = d => String(d || '').slice(0, 7);
const isHttps = v => /^https:\/\/[^\s<>"']+$/i.test(v || '');
const must = ({ error }) => { if (error) throw error; };

/* ---------- ui helpers ---------- */
const statusClass = s => ['Completed', 'Paid', 'Approved', 'Accepted', 'Ready for Delivery'].includes(s) ? 'green' : ['Overdue', 'Cancelled', 'Declined', 'Void', 'Expired'].includes(s) ? 'red' : ['In Progress', 'Partially Paid', 'Client Review', 'Internal Review', 'Sent', 'Confirmed'].includes(s) ? 'blue' : ['On Hold', 'Pending', 'Awaiting Confirmation', 'Revision Requested'].includes(s) ? 'orange' : '';
const badge = s => `<span class="badge ${statusClass(s)}">${h(s)}</span>`;
const invStatus = i => (['Pending', 'Partially Paid'].includes(i.status) && i.due_date && i.due_date < today()) ? 'Overdue' : i.status;
const options = (list, selected) => list.map(o => `<option ${o === selected ? 'selected' : ''}>${h(o)}</option>`).join('');
const stat = (label, value, note, ic) => `<article class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon(ic)}</span></div><div class="stat-value">${value}</div><div class="stat-note">${note}</div></article>`;
const kv = (label, value) => `<div class="kv"><span>${label}</span><b>${value || '—'}</b></div>`;
const panel = (heading, sub, body, headExtra = '') => `<section class="panel"><div class="panel-head"><div><h2>${heading}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${headExtra}</div>${body}</section>`;
const tableHTML = (headers, rowsHtml, empty) => `<div class="table-wrap"><table><thead><tr>${headers.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rowsHtml || `<tr><td colspan="${headers.length}" class="empty">${empty}</td></tr>`}</tbody></table></div>`;
const back = (href, label) => `<a class="button" href="${href}">← ${label}</a>`;
const prefixOf = r => state.multi ? brandById(r?.brand_id).invoice_prefix || 'INV' : 'INV';
const invNo = i => i.invoice_number ? `${prefixOf(i)}-${String(i.invoice_number).padStart(4, '0')}` : 'Draft';
const qNo = x => `${prefixOf(x) === 'INV' ? 'QUO-' : prefixOf(x) + '-Q'}${String(x.quote_number).padStart(4, '0')}`;

function dataTable({ headers, rows, row, status, search, placeholder = 'Search…', filterLabel = 'All statuses', empty = 'Nothing here yet. Use the button above to create your first record.' }) {
  const statuses = status ? [...new Set(rows.map(status).filter(Boolean))] : [];
  const body = rows.map(r => row(r).replace('<tr', () => `<tr data-search="${h((search ? search(r) : '').toLowerCase())}" data-status="${h(status ? status(r) || '' : '')}"`)).join('');
  return `<div class="panel"><div class="toolbar"><input class="search" id="table-search" type="search" placeholder="${placeholder}" aria-label="${placeholder.replace('…', '')}">${statuses.length ? `<select id="table-filter" aria-label="Filter"><option value="">${filterLabel}</option>${statuses.map(s => `<option ${s === params.get('status') ? 'selected' : ''}>${h(s)}</option>`).join('')}</select>` : ''}</div><div class="table-wrap"><table><thead><tr>${headers.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody id="table-body">${body || `<tr><td colspan="${headers.length}" class="empty">${empty}</td></tr>`}<tr id="no-match" class="hidden"><td colspan="${headers.length}" class="empty">No matching records.</td></tr></tbody></table></div></div>`;
}
function applyFilter() {
  const term = ($('#table-search')?.value || '').trim().toLowerCase(), st = $('#table-filter')?.value || '';
  let shown = 0;
  document.querySelectorAll('#table-body tr[data-search]').forEach(tr => {
    const ok = tr.dataset.search.includes(term) && (!st || tr.dataset.status === st);
    tr.classList.toggle('hidden', !ok); if (ok) shown++;
  });
  $('#no-match')?.classList.toggle('hidden', shown > 0 || !document.querySelector('#table-body tr[data-search]'));
}

/* ---------- dashboard & reports ---------- */
function revenueBars(payments) {
  const now = new Date();
  const bars = Array.from({ length: 6 }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - k), 1);
    const key = monthKey(d);
    return { label: d.toLocaleDateString('en', { month: 'short' }), amount: sum(payments.filter(p => p.verified && p.paid_at && monthKey(p.paid_at) === key), p => p.amount) };
  });
  if (!sum(bars, b => b.amount)) return '<div class="empty">No verified payments in the last six months.</div>';
  const max = Math.max(1, ...bars.map(b => b.amount));
  return `<div class="chart">${bars.map(b => `<div class="bar-col"><div class="bar" title="${money(b.amount)}" style="height:${Math.max(3, b.amount / max * 85)}%"></div><span class="bar-label">${b.label}</span></div>`).join('')}</div><div class="sub-cell">${money(sum(bars, b => b.amount))} received during this period</div>`;
}
function balances(invoices, payments) {
  const paid = {};
  payments.filter(p => p.verified).forEach(p => { paid[p.invoice_id] = (paid[p.invoice_id] || 0) + Number(p.amount); });
  return { paid, balance: i => Math.max(0, Number(i.total) - (paid[i.id] || 0)) };
}
async function dashboard() {
  const month = monthKey(new Date()), soon = addDays(7);
  const [clients, projects, invoices, payments, exps, slips, evs, quotes] = await Promise.all([
    clientMode ? [] : clientsOf('id,archived_at'),
    bq('projects', `id,title,status,deadline,progress,created_at,category${state.multi ? ',brand_id' : ''}`, newest),
    bqAll('invoices', `id,total,status,due_date,quotation_id${state.multi ? ',brand_id' : ''}`),
    bqAll('payments', 'id,invoice_id,amount,verified,paid_at'),
    ...(clientMode ? [[], [], []] : [safeBq('expenses', `amount,spent_on${state.multi ? ',brand_id' : ''}`), safeBq('payment_slips', 'id', r => r.eq('status', 'Pending')), safeBq('events', 'id', r => r.gte('starts_on', today()).lte('starts_on', soon))]),
    bq('quotations', 'id,status,valid_until')
  ]);
  const open = projects.filter(p => !['Completed', 'Cancelled'].includes(p.status)), live = invoices.filter(i => i.status !== 'Void');
  const { balance } = balances(live, payments);
  const unpaid = live.filter(i => i.status !== 'Paid'), outstanding = sum(unpaid, balance), overdue = unpaid.filter(i => invStatus(i) === 'Overdue');
  const thisMonth = p => p.verified && p.paid_at && monthKey(p.paid_at) === month;
  const spent = sum(exps.filter(e => monthOf(e.spent_on) === month), e => e.amount), income = sum(payments.filter(thisMonth), p => p.amount);
  const waiting = quotes.filter(x => x.status === 'Sent' && !(x.valid_until && x.valid_until < today()));
  const invoiced = new Set(live.map(i => i.quotation_id).filter(Boolean)), toInvoice = quotes.filter(x => x.status === 'Accepted' && !invoiced.has(x.id));
  const late = open.filter(p => p.deadline && p.deadline < today()), due = open.filter(p => p.deadline && p.deadline >= today() && p.deadline <= soon), enquiries = projects.filter(p => p.status === 'New Enquiry');
  const one_ = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const todo = (clientMode ? [
    [overdue.length, `${one_(overdue.length, 'invoice is', 'invoices are')} overdue`, money(sum(overdue, balance)), 'client-invoices.html?status=Overdue', 'red'],
    [waiting.length, `${one_(waiting.length, 'quotation needs', 'quotations need')} your answer`, 'Accept or decline', 'client-quotations.html?status=Sent', 'orange'],
    [projects.filter(p => p.status === 'Client Review').length, `${one_(projects.filter(p => p.status === 'Client Review').length, 'project is', 'projects are')} ready for your review`, 'Approve or request changes', 'client-projects.html?status=Client Review', 'blue']
  ] : [
    [overdue.length, `${one_(overdue.length, 'invoice', 'invoices')} overdue`, money(sum(overdue, balance)), 'invoices.html?status=Overdue', 'red'],
    [slips.length, `${one_(slips.length, 'transfer slip', 'transfer slips')} to check`, 'Confirm to record the payment', 'payments.html', 'orange'],
    [late.length, `${one_(late.length, 'project is', 'projects are')} past the deadline`, late.slice(0, 2).map(p => p.title).join(', '), 'projects.html', 'red'],
    [enquiries.length, one_(enquiries.length, 'new enquiry', 'new enquiries'), 'Reply or send a quotation', 'projects.html?status=New Enquiry', 'blue'],
    [toInvoice.length, `${one_(toInvoice.length, 'accepted quotation', 'accepted quotations')} to invoice`, 'Turn into an invoice', 'quotations.html?status=Accepted', 'green'],
    [waiting.length, `${one_(waiting.length, 'quotation', 'quotations')} waiting for the client`, 'Follow up if it has been a while', 'quotations.html?status=Sent', ''],
    [due.length + evs.length, `${one_(due.length + evs.length, 'deadline or event', 'deadlines and events')} in the next 7 days`, 'See the calendar', 'calendar.html', '']
  ]).filter(x => x[0]);
  const todoPanel = panel(clientMode ? 'For you to do' : 'Needs your attention', '', todo.length ? `<div class="todo">${todo.map(([, title, note, href, cls]) => `<a href="${h(href)}"><i class="${cls}"></i><span><b>${h(title)}</b><small>${h(note)}</small></span></a>`).join('')}</div>` : `<div class="empty">You’re all caught up.</div>`);
  const stats = clientMode
    ? stat('Active projects', open.length, 'Underway now', 'projects') + stat('Completed projects', projects.filter(x => x.status === 'Completed').length, 'Delivered', 'tasks') + stat('Open invoices', unpaid.length, 'Not fully paid', 'invoice') + stat('Balance to pay', money(outstanding), 'Across your invoices', 'payments')
    : stat('Income', money(income), 'Received this month', 'payments') + stat('Expenses', money(spent), 'Logged this month', 'expenses') + stat('Profit', money(income - spent), 'Income minus expenses', 'profit') + stat('Outstanding', money(outstanding), `${one_(unpaid.length, 'unpaid invoice', 'unpaid invoices')}`, 'clock');
  const small = clientMode ? '' : `<p class="glance">${[[clients.filter(x => !x.archived_at).length, 'client', 'clients', 'clients.html'], [open.length, 'active project', 'active projects', 'projects.html'], [projects.filter(x => x.status === 'Completed').length, 'completed project', 'completed projects', 'projects.html?status=Completed']].map(([n, a, b, href]) => `<a href="${href}"><b>${n}</b> ${n === 1 ? a : b}</a>`).join('')}<span><b>${money(sum(live, i => i.total))}</b> invoiced in total</span></p>`;
  const byBrand = !clientMode && state.active.id === 'all' && several() ? panel('By business', 'This month, and what is still owed', tableHTML(['BUSINESS', 'INCOME', 'EXPENSES', 'PROFIT', 'OUTSTANDING', 'ACTIVE PROJECTS'], liveBrands().map(b => {
    const mine = new Set(live.filter(i => i.brand_id === b.id).map(i => i.id)), all = new Set(invoices.filter(i => i.brand_id === b.id).map(i => i.id));
    const inc = sum(payments.filter(p => thisMonth(p) && all.has(p.invoice_id)), p => p.amount), out = sum(exps.filter(e => e.brand_id === b.id && monthOf(e.spent_on) === month), e => e.amount);
    return `<tr><td><button class="link-btn name-cell" data-action="switch-brand" data-id="${b.id}">${markHTML(b)}${h(b.name)}</button></td><td>${money(inc)}</td><td>${money(out)}</td><td>${money(inc - out)}</td><td>${money(sum(unpaid.filter(i => mine.has(i.id)), balance))}</td><td>${open.filter(p => p.brand_id === b.id).length}</td></tr>`;
  }).join(''), '')) : '';
  const link = id => `${clientMode ? 'client-' : ''}project-details.html?id=${id}`;
  const recent = (clientMode ? projects.filter(p => p.status !== 'Cancelled') : open).slice(0, 6).map(p => `<tr><td><a class="name-cell" href="${link(p.id)}">${h(p.title)}</a><div class="sub-cell">${h(p.category || 'Other')}${bizTag(p) && ' · '}${bizTag(p)}</div></td><td>${badge(p.status)}</td><td>${date(p.deadline)}</td><td><div class="progress"><span style="width:${p.progress || 0}%"></span></div><div class="sub-cell">${p.progress || 0}%</div></td></tr>`).join('');
  const projectsPanel = panel(clientMode ? 'Your projects' : 'Recent projects', '', tableHTML(['PROJECT', 'STATUS', 'DEADLINE', 'PROGRESS'], recent, clientMode ? 'Your projects will appear here.' : 'No open projects. Add one from the Projects page.'), `<a href="${clientMode ? 'client-projects.html' : 'projects.html'}">View all</a>`);
  content(`<div class="stats-grid">${stats}</div>${small}<div class="grid-two">${projectsPanel}${todoPanel}</div>${byBrand}${clientMode ? '' : panel('Income', 'Verified payments, last six months', revenueBars(payments))}`);
}
function profitPanels(payments, expenses) {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, k) => { const d = new Date(now.getFullYear(), now.getMonth() - k, 1); return { key: monthKey(d), label: d.toLocaleDateString('en', { month: 'short', year: 'numeric' }) }; });
  const rows = months.map(m => { const inc = sum(payments.filter(p => p.verified && p.paid_at && monthKey(p.paid_at) === m.key), p => p.amount), exp = sum(expenses.filter(e => monthOf(e.spent_on) === m.key), e => e.amount); return { ...m, inc, exp, profit: inc - exp }; });
  const tot = { inc: sum(rows, r => r.inc), exp: sum(rows, r => r.exp) };
  const colour = n => `<b style="color:${n < 0 ? 'var(--red)' : 'var(--green)'}">${money(n)}</b>`;
  const body = rows.map(r => `<tr><td>${r.label}</td><td>${money(r.inc)}</td><td>${money(r.exp)}</td><td>${colour(r.profit)}</td></tr>`).join('') + `<tr><td><b>Total</b></td><td><b>${money(tot.inc)}</b></td><td><b>${money(tot.exp)}</b></td><td>${colour(tot.inc - tot.exp)}</td></tr>`;
  const keys = new Set(months.map(m => m.key)), byCat = {};
  expenses.filter(e => keys.has(monthOf(e.spent_on))).forEach(e => { byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount); });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<tr><td>${h(c)}</td><td>${money(v)}</td><td>${tot.exp ? Math.round(v / tot.exp * 100) : 0}%</td></tr>`).join('');
  return `<div class="grid-two">${panel('Profit & loss', 'Cash basis: verified payments received minus expenses, last six months', tableHTML(['MONTH', 'INCOME', 'EXPENSES', 'PROFIT'], body, ''))}${panel('Where the money goes', 'Expenses by category, same period', tableHTML(['CATEGORY', 'SPENT', 'SHARE'], cats, 'No expenses recorded yet.'))}</div>`;
}
async function reports() {
  setAction(`<input class="field" type="month" id="report-month" value="${today().slice(0, 7)}" max="${today().slice(0, 7)}" aria-label="Report month" style="width:auto"><button class="button primary" data-action="pdf-monthly">⬇ Monthly summary PDF</button>`);
  const [projects, invoices, payments, expenses] = await Promise.all([bqAll('projects', 'id,status'), bqAll('invoices', 'id,status,total,due_date,clients(name)'), bqAll('payments', 'id,invoice_id,amount,verified,paid_at'), safeBq('expenses', 'spent_on,amount,category')]);
  const count = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
  const rowsOf = (obj, cls) => Object.entries(obj).map(([k, v]) => `<tr><td>${cls ? badge(k) : h(k)}</td><td>${v}</td></tr>`).join('');
  const live = invoices.filter(i => i.status !== 'Void');
  const byClient = {};
  live.forEach(i => { const n = i.clients?.name || 'Unknown'; byClient[n] = (byClient[n] || 0) + Number(i.total); });
  const top = Object.entries(byClient).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, v]) => `<tr><td>${h(n)}</td><td>${money(v)}</td></tr>`).join('');
  content(`${profitPanels(payments, expenses)}<div class="grid-two">${panel('Revenue overview', 'Verified payments, last six months', revenueBars(payments))}${panel('Top clients', 'By invoiced total', tableHTML(['CLIENT', 'INVOICED'], top, 'No invoices yet.'))}</div><div class="grid-two">${panel('Projects by status', '', tableHTML(['STATUS', 'COUNT'], rowsOf(count(projects, p => p.status), true), 'No projects yet.'))}${panel('Invoices by status', '', tableHTML(['STATUS', 'COUNT'], rowsOf(count(invoices, invStatus), true), 'No invoices yet.'))}</div>`);
}

/* ---------- lists ---------- */
async function clientsList() {
  const [rows, projects] = await Promise.all([clientsOf(), bqAll('projects', 'id,client_id')]);
  const n = {}; projects.forEach(p => { n[p.client_id] = (n[p.client_id] || 0) + 1; });
  content(dataTable({ headers: ['CLIENT', 'EMAIL', 'PHONE', 'PROJECTS', 'STATUS', 'REGISTERED'], rows, placeholder: 'Search clients…', status: r => r.archived_at ? 'Archived' : 'Active', search: r => [r.name, r.business_name, r.email, r.phone].join(' '), row: r => `<tr><td><a class="name-cell" href="client-details.html?id=${r.id}">${h(r.name)}</a><div class="sub-cell">${h(r.business_name)} ${bizTag(r)}</div></td><td>${h(r.email)}</td><td>${h(r.phone || '—')}</td><td>${n[r.id] || 0}</td><td>${r.archived_at ? '<span class="badge">Archived</span>' : '<span class="badge green">Active</span>'}</td><td>${date(r.created_at)}</td></tr>` }));
}
async function projectsList() {
  const rows = await bq('projects', '*,clients(name)', newest);
  const base = clientMode ? 'client-project-details.html' : 'project-details.html';
  content(dataTable({ headers: ['PROJECT', 'CLIENT', 'CATEGORY', 'STATUS', 'DEADLINE', 'PROGRESS'], rows, placeholder: 'Search projects…', status: r => r.status, search: r => [r.title, r.category, r.clients?.name, 'P-' + r.project_code].join(' '), row: r => `<tr><td><a class="name-cell" href="${base}?id=${r.id}">${h(r.title)}</a><div class="sub-cell">P-${r.project_code}${bizTag(r) && ' · '}${bizTag(r)}</div></td><td>${h(r.clients?.name)}</td><td>${h(r.category)}</td><td>${badge(r.status)}</td><td>${date(r.deadline)}</td><td><div class="progress"><span style="width:${r.progress}%"></span></div><div class="sub-cell">${r.progress}%</div></td></tr>` }));
}
async function tasksList() {
  const rows = await bq('project_tasks', `*,projects(title${state.multi ? ',brand_id' : ''})`, r => r.order('completed').order('due_date', { nullsFirst: false }).order('created_at', { ascending: false }));
  content(dataTable({ headers: ['TASK', 'PROJECT', 'DUE DATE', 'STATUS', ''], rows, placeholder: 'Search tasks…', status: r => r.completed ? 'Completed' : 'Open', search: r => [r.title, r.projects?.title].join(' '), row: r => `<tr><td class="name-cell">${h(r.title)}</td><td><a href="project-details.html?id=${r.project_id}">${h(r.projects?.title)}</a><div class="sub-cell">${bizTag(r.projects)}</div></td><td>${date(r.due_date)}${!r.completed && r.due_date && r.due_date < today() ? ' <span class="badge red">Late</span>' : ''}</td><td>${taskButton(r)}</td><td class="row-actions">${clientMode ? '' : `<button class="button" data-action="edit-task" data-id="${r.id}">Edit</button><button class="button danger" data-action="delete-task" data-id="${r.id}">Delete</button>`}</td></tr>` }));
}
const taskButton = r => clientMode ? `<span class="badge ${r.completed ? 'green' : 'orange'}">${r.completed ? 'Completed' : 'Open'}</span>` : `<button class="badge ${r.completed ? 'green' : 'orange'}" data-action="toggle-task" data-id="${r.id}" data-done="${r.completed}" title="Click to toggle">${r.completed ? 'Completed' : 'Open'}</button>`;
async function quotationsList() {
  const rows = await bq('quotations', '*,clients(name)', newest);
  const base = clientMode ? 'client-quotation-details.html' : 'quotation-details.html';
  const eff = r => (['Sent'].includes(r.status) && r.valid_until && r.valid_until < today()) ? 'Expired' : r.status;
  content(dataTable({ headers: ['QUOTE', 'CLIENT', 'DATE', 'VALID UNTIL', 'TOTAL', 'STATUS'], rows, placeholder: 'Search quotations…', status: eff, search: r => [qNo(r), r.clients?.name].join(' '), row: r => `<tr><td><a class="name-cell" href="${base}?id=${r.id}">${qNo(r)}</a><div class="sub-cell">${bizTag(r)}</div></td><td>${h(r.clients?.name)}</td><td>${date(r.created_at)}</td><td>${date(r.valid_until)}</td><td>${money(r.total)}</td><td>${badge(eff(r))}</td></tr>` }));
}
async function invoicesList() {
  const [rows, payments] = await Promise.all([bq('invoices', '*,clients(name)', newest), bqAll('payments', 'id,invoice_id,amount,verified')]);
  const { balance } = balances(rows, payments);
  const base = clientMode ? 'client-invoice-details.html' : 'invoice-details.html';
  content(dataTable({ headers: ['INVOICE', 'CLIENT', 'DATE', 'DUE', 'TOTAL', 'BALANCE', 'STATUS'], rows, placeholder: 'Search invoices…', status: invStatus, search: r => [invNo(r), r.clients?.name].join(' '), row: r => `<tr><td><a class="name-cell" href="${base}?id=${r.id}">${invNo(r)}</a><div class="sub-cell">${bizTag(r)}</div></td><td>${h(r.clients?.name)}</td><td>${date(r.issue_date)}</td><td>${date(r.due_date)}</td><td>${money(r.total)}</td><td>${r.status === 'Void' ? '—' : money(balance(r))}</td><td>${badge(invStatus(r))}</td></tr>` }));
}
async function paymentsList() {
  const [rows, slips] = await Promise.all([bq('payments', `*,${INV()}`, r => r.order('paid_at', { ascending: false })), safeBq('payment_slips', `*,${INV()}`, r => r.eq('status', 'Pending').order('created_at'))]);
  const slipPanel = slips.length ? panel('Transfer slips to review', 'Uploaded by clients. Confirming records a verified payment and updates the invoice.', tableHTML(['UPLOADED', 'CLIENT', 'INVOICE', 'AMOUNT', 'REFERENCE', ''], slips.map(sl => `<tr><td>${date(sl.created_at)}</td><td>${h(sl.invoices?.clients?.name)}</td><td><a href="invoice-details.html?id=${sl.invoice_id}">${invNo(sl.invoices || {})}</a></td><td>${money(sl.amount)}</td><td>${h(sl.reference || '—')}</td><td class="row-actions">${slipButtons(sl)}</td></tr>`).join(''), '')) : '';
  content(slipPanel + dataTable({ headers: ['REFERENCE', 'INVOICE', 'CLIENT', 'DATE', 'METHOD', 'AMOUNT', 'STATUS'], rows, placeholder: 'Search payments…', status: r => r.verified ? 'Verified' : 'Pending', search: r => [r.invoices?.clients?.name, r.reference, r.method, invNo(r.invoices || {})].join(' '), row: r => `<tr><td class="name-cell">${h(r.reference || r.id.slice(0, 8))}</td><td>${r.invoices ? `<a href="invoice-details.html?id=${r.invoice_id}">${invNo(r.invoices)}</a><div class="sub-cell">${bizTag(r.invoices)}</div>` : '—'}</td><td>${h(r.invoices?.clients?.name)}</td><td>${date(r.paid_at)}</td><td>${h(r.method)}</td><td>${money(r.amount)}</td><td><span class="badge ${r.verified ? 'green' : 'orange'}">${r.verified ? 'Verified' : 'Pending'}</span></td></tr>` }));
}
const slipButtons = sl => `<button class="button" data-action="view-slip" data-path="${h(sl.storage_path)}">View slip</button>` + (clientMode || sl.status !== 'Pending' ? '' : `<button class="button primary" data-action="confirm-slip" data-id="${sl.id}" data-amount="${sl.amount}">Confirm</button><button class="button danger" data-action="reject-slip" data-id="${sl.id}">Reject</button>`);
const REVIEWABLE = ['Previews', 'Edited Videos', 'Final Deliverables', 'Design Files', 'Original Photos'];
function fileRows(rows, showProject = true, opts = {}) {
  return rows.map(r => {
    const last = opts.latest?.[r.id];
    const verdict = last ? ` <span class="badge ${last.decision === 'Approved' ? 'green' : 'orange'}" title="${h(last.comment || '')}">${last.decision}</span>` : '';
    const review = opts.review && REVIEWABLE.includes(r.category) ? `<button class="button primary" data-action="review" data-decision="Approved" data-file="${r.id}">Approve</button><button class="button" data-action="review" data-decision="Changes requested" data-file="${r.id}">Request changes</button>` : '';
    return `<tr><td class="name-cell">${h(r.name)}${verdict}</td>${showProject ? `<td>${h(r.projects?.title)}<div class="sub-cell">${bizTag(r.projects)}</div></td>` : ''}<td>${h(r.category)}</td>${clientMode ? '' : `<td>${r.visible_to_client ? 'Shared with client' : 'Only you'}</td>`}<td>${date(r.created_at)}</td><td class="row-actions">${review}<button class="button" data-action="download" data-path="${h(r.storage_path)}" data-name="${h(r.name)}">Download</button>${clientMode ? '' : `<button class="button" data-action="toggle-visibility" data-id="${r.id}" data-visible="${r.visible_to_client}">${r.visible_to_client ? 'Hide' : 'Share'}</button><button class="button danger" data-action="delete-file" data-id="${r.id}" data-path="${h(r.storage_path)}">Delete</button>`}</td></tr>`;
  }).join('');
}
async function filesList() {
  const [rows, reviews] = await Promise.all([bq('project_files', `*,projects(title${state.multi ? ',brand_id' : ''})`, newest), clientMode ? safeQ('deliverable_reviews', '*', r => r.order('created_at')) : []]);
  const latest = {}; reviews.forEach(rv => { if (rv.file_id) latest[rv.file_id] = rv; });
  content(dataTable({ headers: ['FILE', 'PROJECT', 'CATEGORY', ...(clientMode ? [] : ['VISIBILITY']), 'ADDED', ''], rows, placeholder: 'Search files…', filterLabel: 'All categories', status: r => r.category, search: r => [r.name, r.projects?.title, r.category].join(' '), empty: clientMode ? 'Files your studio shares with you will appear here.' : 'No files yet. Upload the first one with the button above.', row: r => fileRows([r], true, { review: clientMode, latest }) }));
}
async function messagesList() {
  // The sender-name embed depends on a profiles policy; if it fails, still show the messages.
  const load = cols => bq('messages', cols, r => r.order('created_at', { ascending: false }).limit(300));
  let rows;
  try { rows = await load('*,projects(title,clients(name)),profiles!sender_id(full_name)'); }
  catch (_) { rows = await load('*,projects(title,clients(name))'); }
  const who = m => m.sender_id === state.user.id ? 'You' : h(m.profiles?.full_name || (clientMode ? 'Studio team' : (m.projects?.clients?.name || 'Client')));
  const item = m => `<div class="activity"><span class="activity-dot"></span><span><b>${h(m.projects?.title || 'Project')} · ${who(m)}</b><div class="msg-body">${h(m.body)}</div><time>${new Date(m.created_at).toLocaleString()}</time> <button class="button" data-create="message" data-project="${m.project_id}">Reply</button></span></div>`;
  content(panel('Conversations', rows.length >= 300 ? 'Latest 300 messages, newest first' : 'Newest first', `<div class="activity-list">${rows.map(item).join('') || '<div class="empty">No messages yet.</div>'}</div>`));
}

/* ---------- settings & profile ---------- */
async function settings() {
  const { data: b, error } = await supabase.from('business_settings').select('*').eq('id', true).maybeSingle();
  if (error) throw error;
  if (!b) { content('<div class="panel empty">No settings row found. Run <code>insert into public.business_settings(id) values(true);</code> in the SQL editor.</div>'); return; }
  const currencies = ['LKR', 'USD', 'EUR', 'GBP', 'AUD', 'INR', 'AED', 'SGD'];
  const currency = `<label>Currency<select class="field" name="currency">${options(currencies.includes(b.currency) ? currencies : [b.currency, ...currencies], b.currency)}</select></label>`;
  const save = '<div class="wide"><button class="button primary" data-action="save-settings">Save settings</button></div>';
  const f = (name, label, type = 'text', extra = '') => `<label>${label}<input class="field" name="${name}" type="${type}" value="${h(b[name])}" ${extra}></label>`;
  const main = state.multi
    ? panel('Workspace', 'Names, logos, contact and bank details are set per business.', `<div id="settings-form" class="form-grid">${currency}<div></div>${save}</div>`, '<a class="button" href="businesses.html">Open Businesses</a>')
    : panel('Business settings', 'These details appear on every quotation and invoice PDF.', `<div id="settings-form" class="form-grid">${f('business_name', 'Business name', 'text', 'required')}${currency}${f('tax_rate', 'Default tax rate (%)', 'number', 'step=".01" min="0"')}<label>Default payment terms<input class="field" name="payment_terms" list="terms-list" value="${h(b.payment_terms)}"></label>${termsDatalist()}${f('email', 'Business email', 'email')}${f('phone', 'Business phone', 'tel')}${f('payment_link', 'Online payment link (optional, https://…)', 'url', 'placeholder="https://pay.example.com/your-studio" maxlength="500"')}<label class="wide">Address<textarea class="field" name="address">${h(b.address)}</textarea></label><label class="wide">Bank / payment details (printed on invoices)<textarea class="field" name="bank_details" placeholder="Bank, account name, account number, branch…">${h(b.bank_details)}</textarea></label>${save}</div>`);
  const mfa = await mfaPanel(b);
  content(main + mfa + panel('Your password', 'You stay signed in on this browser after changing it.', '<a class="button" href="../set-password.html">Change password</a>'));
}
async function mfaPanel(b) {
  let verified = null, aal = null;
  try { const [{ data: f }, { data: a }] = await Promise.all([supabase.auth.mfa.listFactors(), supabase.auth.mfa.getAuthenticatorAssuranceLevel()]); verified = f?.totp?.[0] || null; aal = a?.currentLevel; } catch (_) { /* MFA not available */ }
  const on = !!b.enforce_admin_mfa;
  return panel('Admin security', 'Two-step verification for administrator accounts', `<div class="kvs kv-wide">${kv('Your account', verified ? '<span class="badge green">Authenticator on</span>' : '<span class="badge orange">Not set up</span>')}${kv('Required for all admins', on ? '<span class="badge green">On</span>' : '<span class="badge">Off</span>')}</div><div class="head-actions">${verified ? `<button class="button danger" data-action="remove-mfa" data-factor="${verified.id}">Remove my authenticator</button>` : '<a class="button primary" href="../mfa.html">Set up authenticator</a>'}${on ? '<button class="button" data-action="mfa-enforce" data-on="false">Stop requiring MFA</button>' : `<button class="button ${verified ? 'primary' : ''}" data-action="mfa-enforce" data-on="true" ${verified && aal === 'aal2' ? '' : 'disabled'}>Require MFA for all admins</button>`}</div><p class="sub-cell">Admins who set up an authenticator are asked for a code at every sign-in. “Require” also makes the database refuse admin actions from a session that skipped the code, so enrol every admin first. If you ever lock yourself out, run <code>update public.business_settings set enforce_admin_mfa=false;</code> in the Supabase SQL editor.</p>`);
}
async function clientProfile() {
  const { data: link } = await supabase.from('client_users').select('client_id').eq('user_id', state.user.id).maybeSingle();
  const c = link ? await one('clients', '*', link.client_id) : null;
  content(`<div class="grid-two">${panel('Your account', 'Visible only to you', `<div class="form-grid"><label class="wide">Full name<input class="field" id="profile-name" value="${h(state.profile.full_name)}"></label><label class="wide">Email<input class="field" value="${h(state.user.email)}" disabled></label><div class="wide"><button class="button primary" data-action="save-profile">Save name</button> <a class="button" href="../set-password.html">Change password</a></div></div>`)}${panel('Studio record', 'Details held by your studio', c ? `<div class="kvs">${kv('Name', h(c.name))}${kv('Business', h(c.business_name))}${kv('Email', h(c.email))}${kv('Phone', h(c.phone))}${kv('Address', h(c.address))}</div>` : '<div class="empty">Your account is not linked to a client record yet. Please ask your studio to link it.</div>')}</div>`);
}

/* ---------- detail pages ---------- */
async function clientDetails() {
  const id = params.get('id');
  const c = id && await one('clients', '*', id);
  if (!c) { content(`<div class="panel empty">Client not found. ${back('clients.html', 'Back to clients')}</div>`); return; }
  setHead(c.name, c.business_name || 'Client details');
  setAction(`${back('clients.html', 'Clients')}<button class="button" data-action="edit-client" data-id="${c.id}">Edit client</button><button class="button" data-action="archive-client" data-id="${c.id}" data-archived="${!!c.archived_at}">${c.archived_at ? 'Restore client' : 'Archive client'}</button><button class="button" data-action="pdf-client" data-id="${c.id}">Client report</button><a class="button" href="documents.html?client=${c.id}">＋ Document</a><button class="button" data-create="quote" data-client="${c.id}">＋ Quotation</button><button class="button" data-create="invoice" data-client="${c.id}">＋ Invoice</button><button class="button primary" data-create="project" data-client="${c.id}">＋ New project</button>`);
  const [projects, invoices, payments, links] = await Promise.all([q('projects', '*', r => r.eq('client_id', id).order('created_at', { ascending: false })), q('invoices', '*', r => r.eq('client_id', id).order('created_at', { ascending: false })), qAll('payments', 'id,invoice_id,amount,verified'), q('client_users', 'user_id,profiles(full_name,email)', r => r.eq('client_id', id))]);
  const { balance } = balances(invoices, payments);
  content(`<div class="grid-two">${panel('Contact', c.archived_at ? 'Archived' : 'Active client', `<div class="kvs">${kv('Email', h(c.email))}${kv('Phone', h(c.phone))}${kv('Business', h(c.business_name))}${kv('Address', h(c.address))}${several() ? kv('Main business', h(brandById(c.brand_id).name)) : ''}${kv('Registered', date(c.created_at))}${c.notes ? kv('Notes', h(c.notes)) : ''}</div>`)}${panel('Portal access', 'Let this client sign in to the client portal', `<div class="activity-list">${links.map(l => `<div class="activity"><span class="activity-dot"></span><span><b>${h(l.profiles?.full_name || l.profiles?.email)}</b><div class="sub-cell">${h(l.profiles?.email)}</div></span><button class="button danger small-btn" data-action="unlink" data-user="${l.user_id}" data-client="${id}">Remove</button></div>`).join('') || '<div class="empty">No portal account linked.</div>'}</div>${c.archived_at ? '' : `<div class="link-row"><button class="button primary" data-action="invite-client" data-client="${id}">✉ Send portal invite to ${h(c.email)}</button></div>`}<div class="link-row"><input class="field" id="link-email" type="email" placeholder="Registered user's email"><button class="button primary" data-action="link-account" data-client="${id}">Link account</button></div><p class="sub-cell">Use “Send portal invite”, or link an account you already created.</p>`)}</div>${panel('Projects', '', tableHTML(['PROJECT', 'STATUS', 'DEADLINE', 'PROGRESS'], projects.map(p => `<tr><td><a class="name-cell" href="project-details.html?id=${p.id}">${h(p.title)}</a><div class="sub-cell">${bizTag(p, true)}</div></td><td>${badge(p.status)}</td><td>${date(p.deadline)}</td><td>${p.progress}%</td></tr>`).join(''), 'No projects for this client yet.'))}${panel('Invoices', '', tableHTML(['INVOICE', 'DUE', 'TOTAL', 'BALANCE', 'STATUS'], invoices.map(i => `<tr><td><a class="name-cell" href="invoice-details.html?id=${i.id}">${invNo(i)}</a><div class="sub-cell">${bizTag(i, true)}</div></td><td>${date(i.due_date)}</td><td>${money(i.total)}</td><td>${i.status === 'Void' ? '—' : money(balance(i))}</td><td>${badge(invStatus(i))}</td></tr>`).join(''), 'No invoices for this client yet.'))}`);
}
async function projectDetails() {
  const id = params.get('id');
  const p = id && await one('projects', '*,clients(name)', id);
  const listPage = clientMode ? 'client-projects.html' : 'projects.html';
  if (!p) { content(`<div class="panel empty">Project not found. ${back(listPage, 'Back to projects')}</div>`); return; }
  follow(p); setHead(p.title, `P-${p.project_code} · ${p.clients?.name || ''}`);
  setAction(back(listPage, 'Projects') + (clientMode ? `<button class="button primary" data-create="message" data-project="${p.id}">＋ New message</button>` : `<button class="button" data-action="edit-project" data-id="${p.id}">Edit project</button><a class="button" href="documents.html?client=${p.client_id}&project=${p.id}">＋ Document</a><button class="button" data-create="quote" data-client="${p.client_id}" data-project="${p.id}">＋ Quotation</button><button class="button" data-create="invoice" data-client="${p.client_id}" data-project="${p.id}">＋ Invoice</button><button class="button" data-create="task" data-project="${p.id}">＋ Task</button><button class="button" data-create="upload" data-project="${p.id}">＋ Files</button><button class="button primary" data-create="message" data-project="${p.id}">＋ Message</button>`));
  const [tasks, files, msgs, reviews] = await Promise.all([q('project_tasks', '*', r => r.eq('project_id', id).order('created_at')), q('project_files', '*', r => r.eq('project_id', id).order('created_at', { ascending: false })), q('messages', '*,profiles!sender_id(full_name)', r => r.eq('project_id', id).order('created_at', { ascending: false })).catch(() => q('messages', '*', r => r.eq('project_id', id).order('created_at', { ascending: false }))), safeQ('deliverable_reviews', '*', r => r.eq('project_id', id).order('created_at', { ascending: false }))]);
  const latest = {}; reviews.slice().reverse().forEach(rv => { if (rv.file_id) latest[rv.file_id] = rv; });
  const included = Number(p.included_revisions ?? 2), usedRounds = reviews.filter(rv => rv.decision === 'Changes requested').length, extra = Math.max(0, usedRounds - included);
  const revPanel = panel('Revisions & approvals', clientMode ? 'Your feedback on delivered files' : 'Client decisions on shared files', `<div class="kvs kv-wide">${kv('Rounds used', `${usedRounds} of ${included} included`)}${extra ? kv('Extra rounds', `<span class="badge red">${extra} beyond what was quoted</span>`) : ''}</div>${clientMode ? '' : `<div class="link-row"><label>Included revision rounds<span class="inline-row"><input class="field" id="included-input" type="number" min="0" max="50" value="${included}"><button class="button" data-action="set-included" data-id="${p.id}">Update</button></span></label>${extra ? `<button class="button primary" data-create="invoice" data-client="${p.client_id}" data-project="${p.id}" data-extra="${extra}">Invoice ${extra} extra round${extra > 1 ? 's' : ''}</button>` : ''}</div>`}${tableHTML(['DATE', 'FILE', 'DECISION', 'ROUND', 'COMMENT'], reviews.map(rv => `<tr><td>${date(rv.created_at)}</td><td>${h(rv.file_name || '—')}</td><td><span class="badge ${rv.decision === 'Approved' ? 'green' : 'orange'}">${rv.decision}</span></td><td>${rv.decision === 'Approved' ? '—' : rv.round}</td><td class="wrap">${h(rv.comment || '—')}</td></tr>`).join(''), clientMode ? 'Use Approve or Request changes next to a shared file below.' : 'No approvals or change requests yet.')}`);
  const controls = clientMode ? '' : `<div class="form-grid control-row"><label>Status<select class="field" data-change="project-status" data-id="${p.id}">${options(PROJECT_STATUSES, p.status)}</select></label><label>Progress (%)<span class="inline-row"><input class="field" id="progress-input" type="number" min="0" max="100" value="${p.progress}"><button class="button" data-action="set-progress" data-id="${p.id}">Update</button></span></label></div>`;
  content(`${panel('Overview', '', `<div class="kvs kv-wide">${kv('Status', badge(p.status))}${kv('Category', h(p.category))}${kv('Priority', h(p.priority))}${kv('Deadline', date(p.deadline))}${clientMode ? '' : kv('Agreed price', money(p.agreed_price))}${kv('Progress', `${p.progress}%`)}</div><div class="progress big"><span style="width:${p.progress}%"></span></div>${p.description ? `<p class="desc">${h(p.description)}</p>` : ''}${controls}`)}<div class="grid-two">${panel('Tasks', `${tasks.filter(t => t.completed).length} of ${tasks.length} complete`, tableHTML(['TASK', 'DUE', 'STATUS'], tasks.map(t => `<tr><td class="name-cell">${h(t.title)}</td><td>${date(t.due_date)}</td><td>${taskButton(t)}</td></tr>`).join(''), 'No tasks yet.'), clientMode ? '' : `<button class="button" data-action="add-checklist" data-id="${p.id}" data-category="${h(p.category)}">＋ Standard checklist</button>`)}${panel('Messages', '', `<div class="activity-list">${msgs.map(m => `<div class="activity"><span class="activity-dot"></span><span><b>${m.sender_id === state.user.id ? 'You' : h(m.profiles?.full_name || (clientMode ? 'Studio team' : (p.clients?.name || 'Client')))}</b><div class="msg-body">${h(m.body)}</div><time>${new Date(m.created_at).toLocaleString()}</time></span></div>`).join('') || '<div class="empty">No messages yet.</div>'}</div>`)}</div>${panel('Files', '', tableHTML(['FILE', 'CATEGORY', ...(clientMode ? [] : ['VISIBILITY']), 'ADDED', ''], fileRows(files, false, { review: clientMode, latest }), 'No files yet.'))}${revPanel}`);
}
const lineItems = (kind, id) => q(`${kind}_items`, '*', r => { r = r.eq(`${kind}_id`, id); return state.multi ? r.order('line_no') : r; });
/** The lines of a saved quotation or invoice. The discount column only shows when a service has one. */
const linesTable = items => {
  const off = items.some(lineOff);
  return tableHTML(['DESCRIPTION', 'QTY', 'UNIT PRICE', ...(off ? ['DISCOUNT'] : []), 'AMOUNT'], items.map(x => `<tr><td>${h(x.description)}</td><td>${x.quantity}</td><td>${money(x.unit_price)}</td>${off ? `<td>${lineOff(x) ? `<div>−${money(lineOff(x))}${percentOf(x) ? `<div class="sub-cell">${percentOf(x)}</div>` : ''}</div>` : '—'}</td>` : ''}<td>${money(lineNet(x))}</td></tr>`).join(''), 'No line items.');
};
/** Gross, discounts, net, tax and total. Without tax the net total is the total, so it is written once. */
const sumsHTML = (rows, taxRate, tax, total, last = true) => {
  const netIsTotal = !taxRate && rows.some(r => r.kind === 'net'), end = last ? 'grand' : '';
  return (netIsTotal ? rows.slice(0, -1) : rows).map(r => `<div class="${r.kind}"><span>${r.label}</span><b>${r.kind === 'part' || r.kind === 'off' ? '−' : ''}${money(r.value)}</b></div>`).join('')
    + (taxRate ? `<div><span>Tax (${Number(taxRate)}%)</span><b>${money(tax)}</b></div>` : '') + `<div class="${end}"><span>${netIsTotal ? 'Net total' : 'Total'}</span><b>${money(total)}</b></div>`;
};
const letterhead = biz => `<div class="letterhead"><div class="letter-logo">${logoHTML(biz, false)}</div>${biz.logo ? `<b>${h(biz.business_name)}</b>` : ''}<p class="sub-cell">${[h(biz.address).replace(/\n/g, '<br>'), [biz.email, biz.phone].filter(Boolean).map(h).join(' · ')].filter(Boolean).join('<br>')}</p></div>`;
async function invoiceDetails() {
  const id = params.get('id');
  const i = id && await one('invoices', '*,clients(name,email,address),projects(title)', id);
  const listPage = clientMode ? 'client-invoices.html' : 'invoices.html';
  if (!i) { content(`<div class="panel empty">Invoice not found. ${back(listPage, 'Back to invoices')}</div>`); return; }
  const [items, payments, slips] = await Promise.all([lineItems('invoice', id), q('payments', '*', r => r.eq('invoice_id', id).order('paid_at')), safeQ('payment_slips', '*', r => r.eq('invoice_id', id).order('created_at', { ascending: false }))]);
  const paid = sum(payments.filter(p => p.verified), p => p.amount), bal = Math.max(0, Number(i.total) - paid);
  follow(i); setHead(invNo(i), i.clients?.name || '');
  const accounts = await bankAccounts(), biz = bizOf(i), acct = accounts.find(a => a.id === i.pay_account), bank = i.pay_account ? acct?.details : biz.bank_details;
  setAction(back(listPage, 'Invoices') + `<button class="button primary" data-action="pdf-invoice" data-id="${i.id}">Download PDF</button><button class="button" data-action="print">Print</button>` + (clientMode ? '' : (i.status === 'Void' ? `<button class="button" data-action="reopen-invoice" data-id="${i.id}" data-paid="${paid}" data-total="${i.total}">Reopen</button>` : `<button class="button" data-action="edit-invoice" data-id="${i.id}">Edit invoice</button><button class="button danger" data-action="void-invoice" data-id="${i.id}">Void</button>${bal > 0 ? `<button class="button" data-create="payment" data-invoice="${i.id}">＋ Record payment</button>` : ''}`)));
  const owing = clientMode && bal > 0 && !['Paid', 'Void'].includes(i.status);
  const payHow = owing ? panel('How to pay', 'Pay by bank transfer, then upload your slip so we can confirm it quickly.', `${bank ? `<p class="desc notes">${h(bank)}</p>` : ''}<div class="head-actions">${isHttps(biz.payment_link) ? `<a class="button primary" href="${h(biz.payment_link)}" target="_blank" rel="noopener noreferrer">Pay online</a>` : ''}<button class="button ${isHttps(biz.payment_link) ? '' : 'primary'}" data-create="slip" data-invoice="${i.id}" data-amount="${bal}">Upload transfer slip</button></div>`) : '';
  const payPanel = panel('Where the client pays', 'Printed on the PDF and shown to the client in the portal.', `${state.multi ? `<select class="field" data-change="pay-account" data-id="${i.id}" aria-label="Bank account for this invoice"><option value="">${h(biz.business_name)} (its own bank details)</option>${accounts.map(a => `<option value="${h(a.id)}" ${a.id === i.pay_account ? 'selected' : ''}>${h(a.label)}</option>`).join('')}</select>` : ''}${bank ? `<p class="desc notes">${h(bank)}</p>` : `<div class="banner">No bank details for ${h(biz.business_name)} yet, so this invoice does not say where to pay. <a href="${state.multi ? `businesses.html?id=${h(biz.id)}` : 'settings.html'}">Add them</a></div>`}`);
  const slipPanel = slips.length ? panel('Transfer slips', clientMode ? 'Slips you uploaded' : 'Uploaded by the client', tableHTML(['UPLOADED', 'AMOUNT', 'REFERENCE', 'STATUS', ''], slips.map(sl => `<tr><td>${date(sl.created_at)}</td><td>${money(sl.amount)}</td><td>${h(sl.reference || '—')}</td><td><span class="badge ${sl.status === 'Confirmed' ? 'green' : sl.status === 'Rejected' ? 'red' : 'orange'}" title="${h(sl.reviewer_note || '')}">${sl.status}</span>${sl.reviewer_note ? `<div class="sub-cell">${h(sl.reviewer_note)}</div>` : ''}</td><td class="row-actions">${slipButtons(sl)}</td></tr>`).join(''), '')) : '';
  content(`<div class="panel invoice-sheet"><div class="inv-head">${letterhead(biz)}<div class="inv-meta"><b>${invNo(i)}</b><div>${badge(invStatus(i))}</div><div class="sub-cell">Issued ${date(i.issue_date)} · Due ${date(i.due_date)}</div></div></div><div class="kvs kv-wide">${kv('Bill to', h(i.clients?.name))}${kv('Email', h(i.clients?.email))}${kv('Project', h(i.projects?.title))}${kv('Terms', h(i.payment_terms))}</div>${linesTable(items)}<div class="totals">${sumsHTML(savedRows(i, items), Number(i.tax_rate), i.total - (i.subtotal - i.discount), i.total, false)}<div><span>Paid</span><b>${money(paid)}</b></div><div class="grand"><span>Balance due</span><b>${i.status === 'Void' ? '—' : money(bal)}</b></div></div>${i.notes ? `<p class="desc notes">${h(i.notes)}</p>` : ''}</div>${clientMode ? '' : payPanel}${panel('Payments', '', tableHTML(['DATE', 'METHOD', 'REFERENCE', 'AMOUNT', 'STATUS', ...(clientMode ? [] : [''])], payments.map(p => `<tr><td>${date(p.paid_at)}</td><td>${h(p.method)}</td><td>${h(p.reference || '—')}</td><td>${money(p.amount)}</td><td><span class="badge ${p.verified ? 'green' : 'orange'}">${p.verified ? 'Verified' : 'Pending'}</span></td>${clientMode ? '' : `<td class="row-actions"><button class="button danger" data-action="delete-payment" data-id="${p.id}" data-amount="${p.amount}">Remove</button></td>`}</tr>`).join(''), 'No payments recorded yet.'))}${payHow}${slipPanel}`);
}

/* ---------- modal forms ---------- */
const field = (name, label, type = 'text', required = true, extra = '') => `<label>${label}<input class="field" name="${name}" type="${type}" ${required ? 'required' : ''} ${extra}></label>`;
const sel = (name, label, first, required = true, wide = false) => `<label ${wide ? 'class="wide"' : ''}>${label}<select class="field" name="${name}" ${required ? 'required' : ''}><option value="">${first}</option></select></label>`;
const textarea = (name, label, required = false, extra = '') => `<label class="wide">${label}<textarea class="field" name="${name}" ${required ? 'required' : ''} ${extra}></textarea></label>`;

const TASK_PRESETS = ['Client brief & references', 'Concept / moodboard', 'First draft', 'Client review', 'Revisions', 'Final delivery', 'Send invoice', 'Collect payment'];
const QUICK_ADMIN = ['Your draft is ready for review.', 'Files have been delivered. Please check the Files tab.', 'Your invoice has been issued.', 'Payment received, thank you!', 'Could you share the reference material for this project?'];
const QUICK_CLIENT = ['Approved. Please proceed.', 'I have some revisions, details below:', 'When can I expect the next update?', 'Could you resend the invoice?'];
const DUE_PRESETS = [['0', 'On receipt'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['', 'Custom date']];
const VALID_PRESETS = [['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['60', '60 days'], ['', 'Custom date']];
const TERMS = ['Due on receipt', 'Due within 7 days', 'Due within 14 days', 'Due within 30 days', '50% advance, 50% on delivery'];
// The due date and the written terms describe the same thing, so changing one updates the other.
const termDays = t => /receipt/i.test(t || '') ? '0' : (/(?:within|net)\s+(\d+)/i.exec(t || '')?.[1] ?? null);
const dueDaysFor = t => { const d = termDays(t); return DUE_PRESETS.some(([v]) => v && v === d) ? d : '14'; };
const termsForDays = (days, now) => termDays(now) === null && now ? now : termDays(now) === days ? now : days === '0' ? 'Due on receipt' : `Due within ${days} days`;
const termsDatalist = () => `<datalist id="terms-list">${TERMS.map(t => `<option value="${h(t)}">`).join('')}</datalist>`;
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + Number(n)); return d.toLocaleDateString('en-CA'); };
const CHECKLISTS = {
  'Graphic Design': ['Client brief & references', 'Concepts / moodboard', 'First draft', 'Client review', 'Revisions', 'Final files delivered'],
  Photography: ['Shot list & location', 'Photo shoot', 'Culling & selects', 'Editing / retouching', 'Client review', 'Final delivery'],
  Videography: ['Treatment & shot list', 'Filming', 'Footage backup', 'Rough cut', 'Client review', 'Final delivery'],
  'Video Editing': ['Receive raw footage', 'Rough cut', 'Colour & sound', 'Client review', 'Revisions', 'Final export'],
  'Social Media Design': ['Content calendar', 'Design drafts', 'Client review', 'Revisions', 'Final assets delivered'],
  'Advertising Campaign': ['Campaign brief', 'Concept approval', 'Creative production', 'Client review', 'Launch', 'Performance report'],
  Other: ['Kick-off', 'First draft', 'Client review', 'Final delivery']
};
const brandSelect = (label = 'Business', none = '', cls = '') => several() ? `<label ${cls}>${label}<select class="field" name="brand_id">${none ? `<option value="">${none}</option>` : ''}${liveBrands().map(b => `<option value="${b.id}" ${!none && b.id === (state.active.id === 'all' ? mainBrand().id : state.active.id) ? 'selected' : ''}>${h(b.name)}</option>`).join('')}</select></label>` : '';
const clientPicker = `<label>Client<span class="inline-row"><select class="field" name="client_id" required><option value="">Choose a client</option></select><button type="button" class="button" data-new-client>New</button></span></label>`;
const FORMS = {
  client: { title: 'Add client', fields: () => field('name', 'Client name') + field('business_name', 'Business name', 'text', false) + field('email', 'Email', 'email') + field('phone', 'Contact number', 'tel', false) + brandSelect('Main business', '', 'class="wide"') + textarea('address', 'Address') },
  project: { title: 'Create project', fields: () => field('title', 'Project title') + clientPicker + brandSelect() + `<label>Category<select class="field" name="category">${options(['Graphic Design', 'Photography', 'Videography', 'Video Editing', 'Social Media Design', 'Advertising Campaign', 'Other'])}</select></label><label>Deadline<input class="field" name="deadline" type="date"></label>` + field('agreed_price', `Agreed price (${cur()})`, 'number', false, 'min="0" step=".01"') + `<label>Priority<select class="field" name="priority">${options(['Normal', 'Low', 'High', 'Urgent'])}</select></label>` + textarea('description', 'Description') },
  task: { title: 'New task', fields: () => sel('project_id', 'Project', 'Choose a project', true, true) + field('title', 'Task title (pick a preset or type your own)', 'text', true, 'list="task-presets"') + `<datalist id="task-presets">${TASK_PRESETS.map(t => `<option value="${h(t)}">`).join('')}</datalist>` + field('due_date', 'Due date', 'date', false) },
  payment: { title: 'Record payment', fields: () => sel('invoice_id', 'Invoice', 'Choose an invoice', true, true) + field('amount', `Amount (${cur()})`, 'number', true, 'min="0.01" step=".01"') + field('paid_on', 'Payment date', 'date', true, `value="${today()}"`) + `<label>Method<select class="field" name="method">${options(['Bank transfer', 'Cash', 'Card', 'Other'])}</select></label>` + field('reference', 'Reference', 'text', false) },
  message: { title: 'Send a project message', fields: () => sel('project_id', 'Project', 'Choose a project', true, true) + `<label class="wide">Quick reply<select class="field" data-quick><option value="">Choose a preset or write your own below…</option>${(clientMode ? QUICK_CLIENT : QUICK_ADMIN).map(t => `<option>${h(t)}</option>`).join('')}</select></label>` + textarea('body', 'Message', true, 'maxlength="4000" rows="5"') },
  service: { title: 'New service', fields: () => field('name', 'Service name') + field('unit_price', 'Default price', 'number', true, 'min="0" step=".01"') + brandSelect('Offered by', 'All businesses', 'class="wide"') + textarea('description', 'Description') + '<label class="check"><input type="checkbox" name="active" checked> Active</label>' },
  convert: { title: 'Convert to invoice', fields: () => `<label>Due in<select class="field" id="convert-due">${DUE_PRESETS.map(([v, l]) => `<option value="${v}" ${v === dueDaysFor(state.biz.payment_terms) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` + field('due_date', 'Due date', 'date', true, `value="${addDays(dueDaysFor(state.biz.payment_terms))}"`) + `<label class="wide">Payment terms<input class="field" name="payment_terms" list="terms-list" value="${h(state.biz.payment_terms || '')}"></label>${termsDatalist()}` },
  upload: { title: 'Upload files', fields: () => sel('project_id', 'Project', 'Choose a project', true, true) + `<label>Category<select class="field" name="category">${options(FILE_CATEGORIES, 'Documents')}</select></label><label class="check"><input type="checkbox" name="visible_to_client"> Visible to client</label><label class="wide">Files<input class="field" name="files" type="file" multiple required></label>` }
};

const SUBMIT = {
  async client(d, form, preset) { d.email = d.email.toLowerCase(); const row = clean(d), t = supabase.from('clients');
    const { data, error } = await (preset.id ? t.update(row).eq('id', preset.id) : t.insert(row)).select('id,name').single();
    if (error?.code === '23505') throw new Error('You already have a client with this email. Open that client instead, or use another email.');
    if (error) throw error; return data; },
  async project(d, form, preset) { const row = clean(d); row.agreed_price = Number(d.agreed_price || 0); must(preset.id ? await supabase.from('projects').update(row).eq('id', preset.id) : await supabase.from('projects').insert(row)); },
  async task(d, form, preset) { must(preset.id ? await supabase.from('project_tasks').update(clean(d)).eq('id', preset.id) : await supabase.from('project_tasks').insert(clean(d))); },
  async payment(d, form) {
    const amount = Number(d.amount), balance = Number(form.querySelector('[name=invoice_id] option:checked')?.dataset.balance ?? Infinity);
    if (!(amount > 0)) throw new Error('Enter an amount greater than zero.');
    if (amount > balance + 0.005) throw new Error(`Amount exceeds the remaining balance (${money(balance)}).`);
    const { error } = await supabase.rpc('record_payment', { p_invoice: d.invoice_id, p_amount: amount, p_method: d.method, p_reference: d.reference || null, p_paid_on: d.paid_on });
    if (error) throw error;
  },
  async service(d, form, preset) {
    const row = { name: d.name.trim(), description: d.description?.trim() || null, unit_price: Number(d.unit_price || 0), active: d.active === 'on', ...('brand_id' in d ? { brand_id: d.brand_id || null } : {}) };
    must(preset.id ? await supabase.from('services').update(row).eq('id', preset.id) : await supabase.from('services').insert(row));
  },
  async convert(d, form, preset) {
    const { data, error } = await supabase.rpc('convert_quotation', { p_quote: preset.quote, p_due: d.due_date, p_terms: d.payment_terms || null });
    if (error) throw error;
    location.href = `invoice-details.html?id=${data.id}`;
  },
  async message(d) {
    const body = (d.body || '').trim();
    if (!d.project_id) throw new Error('Choose a project.');
    if (!body) throw new Error('Please write a message.');
    if (body.length > 4000) throw new Error('Messages can be up to 4000 characters.');
    must(await supabase.from('messages').insert({ project_id: d.project_id, sender_id: state.user.id, body }));
  },
  async upload(d, form) {
    const files = [...form.querySelector('[name=files]').files];
    const { data: project, error } = await supabase.from('projects').select('id,client_id').eq('id', d.project_id).single();
    if (error) throw error;
    let failed = 0;
    for (const file of files) {
      const safe = file.name.replace(/[^\w.\-]+/g, '_');
      const path = `${project.client_id}/${project.id}/${crypto.randomUUID()}-${safe}`;
      const up = await supabase.storage.from('project-files').upload(path, file, { contentType: file.type || 'application/octet-stream' });
      if (up.error) { toast(`${file.name}: ${up.error.message}`); failed++; continue; }
      const ins = await supabase.from('project_files').insert({ project_id: project.id, uploaded_by: state.user.id, storage_path: path, name: file.name, category: d.category, visible_to_client: d.visible_to_client === 'on', mime_type: file.type || null, size_bytes: file.size });
      if (ins.error) { await supabase.storage.from('project-files').remove([path]); toast(ins.error.message); failed++; }
    }
    if (failed === files.length) throw new Error('No files were uploaded.');
    if (failed) return { message: `${files.length - failed} of ${files.length} files uploaded` };
  }
};

const cur = () => state.settings.currency || 'LKR';
FORMS.expense = { title: 'New expense', fields: () => field('spent_on', 'Date', 'date', true, `value="${today()}"`) + `<label>Category<select class="field" name="category">${options(EXPENSE_CATS, 'Other')}</select></label>` + field('amount', `Amount (${cur()})`, 'number', true, 'min="0.01" step=".01"') + field('vendor', 'Paid to', 'text', false, 'maxlength="120"') + brandSelect('Business', '', 'class="wide"') + sel('project_id', 'Project (optional)', 'Not tied to a project', false, true) + textarea('description', 'Notes') };
FORMS.event = { title: 'New event', fields: () => field('title', 'Title', 'text', true, 'maxlength="140"') + `<label>Type<select class="field" name="kind">${options(EVENT_KINDS, 'Shoot')}</select></label>` + field('starts_on', 'Date', 'date', true, `value="${today()}"`) + field('start_time', 'Start time', 'time', false) + sel('project_id', 'Project (optional)', 'Not tied to a project', false) + field('location', 'Location', 'text', false, 'maxlength="200"') + brandSelect() + textarea('notes', 'Notes') };
FORMS.slip = { title: 'Upload transfer slip', fields: () => field('amount', `Amount you transferred (${cur()})`, 'number', true, 'min="0.01" step=".01"') + field('paid_on', 'Transfer date', 'date', true, `value="${today()}" max="${today()}"`) + `<label class="wide">Reference (optional)<input class="field" name="reference" maxlength="120" placeholder="Bank reference or note"></label><label class="wide">Slip (photo, screenshot or PDF, up to 10 MB)<input class="field" name="file" type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" required></label>` };
SUBMIT.expense = async (d, form, preset) => {
  const row = clean(d); row.amount = Number(d.amount);
  if (!(row.amount > 0)) throw new Error('Enter an amount above zero.');
  if (!preset.id) row.created_by = state.user.id;
  must(preset.id ? await supabase.from('expenses').update(row).eq('id', preset.id) : await supabase.from('expenses').insert(row));
};
SUBMIT.event = async (d, form, preset) => {
  const row = clean(d); if (!preset.id) row.created_by = state.user.id;
  must(preset.id ? await supabase.from('events').update(row).eq('id', preset.id) : await supabase.from('events').insert(row));
};
SUBMIT.slip = async (d, form, preset) => {
  const file = form.querySelector('[name=file]').files[0], amount = Number(d.amount);
  if (!file) throw new Error('Choose the slip to upload.');
  if (!(amount > 0)) throw new Error('Enter the amount you transferred.');
  if (file.size > 10 * 1024 * 1024) throw new Error('That file is larger than 10 MB.');
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'].includes(file.type)) throw new Error('Upload a JPG, PNG, WebP or PDF file.');
  const inv = await one('invoices', 'id,client_id', preset.invoice_id);
  if (!inv) throw new Error('Invoice not found.');
  const path = `${inv.client_id}/${inv.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
  const up = await supabase.storage.from('payment-slips').upload(path, file, { contentType: file.type });
  if (up.error) throw up.error;
  const { error } = await supabase.rpc('submit_payment_slip', { p_invoice: inv.id, p_path: path, p_name: file.name, p_amount: amount, p_reference: d.reference || null, p_paid_on: d.paid_on || null });
  if (error) { await supabase.storage.from('payment-slips').remove([path]); throw error; }
};

async function populateSelects(root, preset) {
  const fill = (name, items, labelOf, dataOf) => {
    const s = root.querySelector(`[name="${name}"]`); if (!s) return;
    items.forEach(it => { const o = document.createElement('option'); o.value = it.id; o.textContent = labelOf(it); if (dataOf) Object.assign(o.dataset, dataOf(it)); s.append(o); });
    if (preset[name]) s.value = preset[name];
  };
  // Editing: the record's own client or project stays in the list even when it is archived or in another business.
  const withCurrent = async (rows, table, id, cols) => { if (id && !rows.some(x => x.id === id)) { const x = await one(table, cols, id); if (x) rows.unshift(x); } return rows; };
  const jobs = [];
  if (root.querySelector('[name=client_id]')) jobs.push(q('clients', 'id,name', r => r.is('archived_at', null).order('name')).then(r => withCurrent(r, 'clients', preset.client_id, 'id,name')).then(r => fill('client_id', r, c => c.name)));
  if (root.querySelector('[name=project_id]')) jobs.push(bq('projects', 'id,title,status', r => r.order('title')).then(rows => withCurrent(rows.filter(p => p.status !== 'Cancelled'), 'projects', preset.project_id, 'id,title')).then(r => fill('project_id', r, p => p.title)));
  if (root.querySelector('[name=invoice_id]')) jobs.push(Promise.all([bq('invoices', `id,invoice_number,total,status${state.multi ? ',brand_id' : ''},clients(name)`, r => r.not('status', 'in', '("Void","Paid")').order('created_at', { ascending: false })), bqAll('payments', 'id,invoice_id,amount,verified')]).then(([inv, pay]) => {
    const { balance } = balances(inv, pay);
    fill('invoice_id', inv.filter(i => balance(i) > 0), i => `${invNo(i)} · ${i.clients?.name || ''} · ${money(balance(i))} due`, i => ({ balance: balance(i) }));
    const s = root.querySelector('[name=invoice_id]'), amt = root.querySelector('[name=amount]');
    const sync = () => { const b = s.selectedOptions[0]?.dataset.balance; if (b) { amt.value = b; amt.max = b; } };
    s.addEventListener('change', sync); sync();
  }));
  await Promise.all(jobs);
}
/** Opens a dialog. Escape, Cancel and a click outside close it, but never throw away typed text without asking. */
function openDialog(html, { guardText = true } = {}) {
  const dlg = document.createElement('dialog'), from = document.activeElement;
  dlg.className = 'modal-backdrop'; dlg.innerHTML = html; document.body.append(dlg);
  let dirty = false, downOutside = false;
  dlg.close_ = () => { dlg.close(); dlg.remove(); if (from?.isConnected) from.focus(); dlg.onClosed?.(); };
  const leave = async () => { if (guardText && dirty && !await ask({ title: 'Discard what you typed?', yes: 'Discard', no: 'Keep editing', danger: true })) return; dlg.close_(); };
  dlg.addEventListener('input', () => { dirty = true; });
  dlg.addEventListener('cancel', e => { if (e.target === dlg) { e.preventDefault(); leave(); } });
  dlg.addEventListener('mousedown', e => { downOutside = e.target === dlg; });
  dlg.addEventListener('click', e => { if ((e.target === dlg && downOutside) || e.target.closest('[data-close]')) leave(); });
  dlg.showModal(); return dlg;
}
/** Our own confirm / prompt. Resolves to true/false, or to the text (null when cancelled) if `input` is given. */
function ask({ title, text = '', yes = 'Continue', no = 'Cancel', danger = false, input = null, value = '', required = false }) {
  return new Promise(done => {
    const dlg = openDialog(`<form class="modal ask"><h2>${h(title)}</h2>${text ? `<p class="desc">${h(text)}</p>` : ''}${input !== null ? `<label>${h(input)}<textarea class="field" name="v" maxlength="2000" ${required ? 'required' : ''}>${h(value)}</textarea></label>` : ''}<div class="modal-actions"><button type="button" class="button" data-close>${h(no)}</button><button type="submit" class="button ${danger ? 'danger solid' : 'primary'}">${h(yes)}</button></div></form>`, { guardText: false });
    let answer = input !== null ? null : false;
    dlg.onClosed = () => done(answer);
    dlg.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = dlg.querySelector('[name=v]')?.value.trim(); if (required && !v) return; answer = input !== null ? v : true; dlg.close_(); });
    (dlg.querySelector('textarea') || dlg.querySelector('[type=submit]')).focus();
  });
}
/** "New client" from inside another form: adds the client and selects it, so nothing typed is lost. */
function wireNewClient(root, selectEl) {
  root.querySelector('[data-new-client]')?.addEventListener('click', () => showModal('client', { quick: true, done: c => { const o = new Option(c.name, c.id); selectEl.append(o); selectEl.value = c.id; selectEl.dispatchEvent(new Event('change', { bubbles: true })); } }));
}
function showModal(kind, preset = {}) {
  const spec = FORMS[kind]; if (!spec) return;
  const dlg = openDialog(`<form class="modal"><h2>${preset.id ? spec.title.replace(/^(Add|Create|New) /, 'Edit ') : spec.title}</h2><div class="form-grid">${spec.fields()}</div><div class="form-error" role="alert"></div><div class="modal-actions"><button type="button" class="button" data-close>Cancel</button><button type="submit" class="button primary">Save</button></div></form>`);
  const form = dlg.querySelector('form'), err = form.querySelector('.form-error'), save = form.querySelector('[type=submit]');
  save.disabled = true;
  populateSelects(dlg, preset).catch(e => { err.textContent = e.message; }).finally(() => { save.disabled = false; });
  if (form.elements.client_id) wireNewClient(dlg, form.elements.client_id);
  form.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = ''; save.disabled = true; save.textContent = 'Saving…';
    try {
      const d = Object.fromEntries([...new FormData(form)].filter(([, v]) => typeof v === 'string'));
      const out = await SUBMIT[kind](d, form, preset);
      dlg.close_(); toast(out?.message || 'Saved'); if (preset.done) preset.done(out); else await refresh();
    } catch (error) { err.textContent = error.message; save.disabled = false; save.textContent = 'Save'; }
  });
  Object.entries(preset.values || {}).forEach(([k, v]) => { const el = form.elements[k]; if (!el) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? ''; });
  if (kind === 'project' && preset.id && form.elements.brand_id) form.elements.brand_id.insertAdjacentHTML('afterend', '<small class="hint">Its quotations, invoices, expenses and events move with it.</small>');
  // A project already decides the business, so the choice only matters without one.
  if (['expense', 'event'].includes(kind) && form.elements.brand_id) { const lock = () => { form.elements.brand_id.closest('label').classList.toggle('hidden', !!form.elements.project_id.value || (!form.elements.project_id.options[1] && !!preset.project_id)); }; form.elements.project_id.addEventListener('change', lock); lock(); }
  const dueSel = form.querySelector('#convert-due'), dueDate = form.querySelector('[name=due_date]');
  dueSel?.addEventListener('change', () => { if (dueSel.value === '') return; dueDate.value = addDays(dueSel.value); const t = form.elements.payment_terms; t.value = termsForDays(dueSel.value, t.value); });
  form.querySelector('input,select,textarea')?.focus();
}

/* ---------- actions (event delegation: survives every re-render) ---------- */
const ACTIONS = {
  async 'pdf-invoice'(el) {
    const id = el.dataset.id; toast('Preparing PDF…');
    const [i, items, payments] = await Promise.all([one('invoices', '*,clients(name,business_name,email,address),projects(title)', id), lineItems('invoice', id), q('payments', '*', r => r.eq('invoice_id', id))]);
    const acct = (await bankAccounts()).find(a => a.id === i.pay_account), biz = bizOf(i);
    if (i.pay_account && !acct) throw new Error('The bank account chosen on this invoice was not found. Choose it again under “Where the client pays”.');
    await downloadPDF('invoice', { number: invNo(i), status: invStatus(i), doc: i, items, payments, biz: acct ? { ...biz, bank_details: acct.details, phone: acct.phone || biz.phone } : biz, signer: acct?.signer, client: i.clients || {}, project: i.projects?.title });
  },
  async 'pdf-client'(el) {
    const id = el.dataset.id; toast('Preparing client report…');
    const [client, projects, invoices] = await Promise.all([one('clients', '*', id), q('projects', '*', r => r.eq('client_id', id).order('created_at', { ascending: false })), q('invoices', '*', r => r.eq('client_id', id).order('created_at', { ascending: false }))]);
    const ids = invoices.map(i => i.id);
    const [payments, activity] = await Promise.all([ids.length ? q('payments', '*', r => r.in('invoice_id', ids).order('paid_at', { ascending: false })) : [], q('activity_logs', 'action,detail,created_at', r => r.eq('client_id', id).order('created_at', { ascending: false }).limit(25))]);
    await downloadClientReport({ client, projects, invoices, payments, activity, biz: bizOf(state.active.id === 'all' ? client : { brand_id: state.active.id }), invoiceLabel: invNo });
  },
  async 'pdf-monthly'() {
    const month = $('#report-month')?.value;
    if (!/^\d{4}-\d{2}$/.test(month || '')) return toast('Choose a month first.');
    toast('Preparing monthly summary…');
    const [y, mo] = month.split('-').map(Number);
    const from = new Date(y, mo - 1, 1).toISOString(), to = new Date(y, mo, 1).toISOString();
    const fromDay = `${month}-01`, toDay = new Date(y, mo, 1).toLocaleDateString('en-CA');
    const inMonth = col => r => r.gte(col, from).lt(col, to);
    const [clients, projects, invoices, payments, quotations, files, messages, logs, allInvoices, allPayments, active] = await Promise.all([
      q('clients', '*', inMonth('created_at')).then(rows => !state.multi || state.active.id === 'all' ? rows : rows.filter(c => c.brand_id === state.active.id)), bq('projects', '*', inMonth('created_at')),
      bq('invoices', '*', r => r.gte('issue_date', fromDay).lt('issue_date', toDay)),
      bq('payments', '*,invoices(client_id)', inMonth('paid_at')), bq('quotations', 'id,status,client_id', inMonth('created_at')),
      bq('project_files', 'id', inMonth('created_at')), bq('messages', 'id', inMonth('created_at')),
      q('activity_logs', 'action', r => inMonth('created_at')(r).limit(5000)),
      bqAll('invoices', 'id,total,status'), bqAll('payments', 'id,invoice_id,amount,verified'),
      bq('projects', '*', r => r.in('status', ['Confirmed', 'In Progress', 'Internal Review', 'Client Review', 'Revision Requested', 'Approved', 'Ready for Delivery']).order('deadline', { ascending: true, nullsFirst: false }))
    ]);
    const completed = await bq('projects', '*', r => inMonth('updated_at')(r).eq('status', 'Completed'));
    const expenses = await safeBq('expenses', '*', r => r.gte('spent_on', fromDay).lt('spent_on', toDay).order('spent_on'));
    const names = Object.fromEntries((await q('clients', 'id,name')).map(c => [c.id, c.name]));
    const { balance } = balances(allInvoices, allPayments);
    const counts = {}; logs.forEach(l => { const k = l.action.replace(/^db\./, '').replace(/\./g, ' '); counts[k] = (counts[k] || 0) + 1; });
    await downloadMonthlyReport({
      month, label: new Date(y, mo - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), biz: state.active.id === 'all' ? { ...state.biz, ...ALL, business_name: several() ? 'All businesses' : state.biz.business_name } : state.biz, invoiceLabel: invNo,
      newClients: clients, projectsCreated: projects, projectsCompleted: completed, activeProjects: active, invoices,
      payments: payments.map(p => ({ ...p, client_id: p.invoices?.client_id })), quotations, filesCount: files.length, messagesCount: messages.length,
      expenses, activityCounts: state.active.id === 'all' || !several() ? counts : {}, clientNames: names, snapshot: { outstanding: sum(allInvoices.filter(i => i.status !== 'Void'), balance) }
    });
  },
  async 'pdf-quote'(el) {
    const id = el.dataset.id; toast('Preparing PDF…');
    const [x, items] = await Promise.all([one('quotations', '*,clients(name,business_name,email,address),projects(title)', id), lineItems('quotation', id)]);
    await downloadPDF('quotation', { number: qNo(x), doc: x, items, biz: bizOf(x), client: x.clients || {}, project: x.projects?.title });
  },
  async 'quote-status'(el) { const { error } = await supabase.rpc('set_quotation_status', { p_id: el.dataset.id, p_status: el.dataset.status }); if (error) throw error; toast(`Marked as ${el.dataset.status.toLowerCase()}`); await refresh(); },
  async 'respond-quote'(el) { const accept = el.dataset.accept === 'true'; if (!await ask({ title: accept ? 'Accept this quotation?' : 'Decline this quotation?', text: accept ? 'Your studio will start on the agreed work.' : 'Your studio can send you a new one if something should change.', yes: accept ? 'Accept' : 'Decline', danger: !accept })) return; const { error } = await supabase.rpc('respond_quotation', { p_id: el.dataset.id, p_accept: accept }); if (error) throw error; toast(accept ? 'Quotation accepted' : 'Quotation declined'); await refresh(); },
  'convert-quote'(el) { showModal('convert', { quote: el.dataset.id }); },
  async 'delete-quote'(el) { if (!await ask({ title: 'Delete this draft quotation?', yes: 'Delete', danger: true })) return; const { data, error } = await supabase.from('quotations').delete().eq('id', el.dataset.id).eq('status', 'Draft').select('id'); if (error) throw error; if (!data?.length) return toast('Only draft quotations can be deleted.'); location.href = 'quotations.html'; },
  async 'edit-invoice'(el) { await showBuilder('invoice', { edit: el.dataset.id }); },
  async 'edit-quote'(el) { if (['Accepted', 'Declined'].includes(el.dataset.status) && state.multi && !await ask({ title: `This quotation was ${el.dataset.status.toLowerCase()}`, text: 'If you save changes it goes back to Draft, so you can send the new version to the client.', yes: 'Edit anyway' })) return; await showBuilder('quote', { edit: el.dataset.id }); },
  async 'edit-client'(el) { const c = await one('clients', '*', el.dataset.id); if (c) showModal('client', { id: c.id, values: { name: c.name, business_name: c.business_name, email: c.email, phone: c.phone, address: c.address, brand_id: c.brand_id } }); },
  async 'edit-project'(el) { const p = await one('projects', '*', el.dataset.id); if (p) showModal('project', { id: p.id, client_id: p.client_id, values: { title: p.title, category: p.category, deadline: p.deadline, agreed_price: p.agreed_price, priority: p.priority, description: p.description, brand_id: p.brand_id } }); },
  async 'edit-task'(el) { const t = await one('project_tasks', '*', el.dataset.id); if (t) showModal('task', { id: t.id, project_id: t.project_id, values: { title: t.title, due_date: t.due_date } }); },
  async 'delete-task'(el) { if (!await ask({ title: 'Delete this task?', yes: 'Delete', danger: true })) return; must(await supabase.from('project_tasks').delete().eq('id', el.dataset.id)); toast('Task deleted'); await refresh(); },
  'edit-service'(el) { const d = el.dataset; showModal('service', { id: d.id, values: { name: d.name, description: d.description, unit_price: d.price, active: d.active === 'true', brand_id: d.brand || '' } }); },
  async 'toggle-service'(el) { must(await supabase.from('services').update({ active: el.dataset.active !== 'true' }).eq('id', el.dataset.id)); await refresh(); },
  async 'add-checklist'(el) {
    const existing = (await q('project_tasks', 'title', r => r.eq('project_id', el.dataset.id))).map(t => t.title.toLowerCase());
    const rows = (CHECKLISTS[el.dataset.category] || CHECKLISTS.Other).filter(t => !existing.includes(t.toLowerCase())).map(title => ({ project_id: el.dataset.id, title }));
    if (!rows.length) return toast('The standard checklist is already on this project.');
    must(await supabase.from('project_tasks').insert(rows)); toast(`${rows.length} tasks added`); await refresh();
  },
  async signout() { await signOut(); forgetBrands(); location.href = clientMode ? '../client-login.html' : '../login.html'; },
  theme() { document.documentElement.classList.toggle('dark'); localStorage.setItem('sd-theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light'); paintBrand(); },
  print() { window.print(); },
  async 'toggle-task'(el) { must(await supabase.from('project_tasks').update({ completed: el.dataset.done !== 'true' }).eq('id', el.dataset.id)); await refresh(); },
  async download(el) { const { data, error } = await supabase.storage.from('project-files').createSignedUrl(el.dataset.path, 120, { download: el.dataset.name }); if (error) throw error; location.href = data.signedUrl; },
  async 'toggle-visibility'(el) { must(await supabase.from('project_files').update({ visible_to_client: el.dataset.visible !== 'true' }).eq('id', el.dataset.id)); await refresh(); },
  async 'delete-file'(el) { if (!await ask({ title: 'Delete this file permanently?', yes: 'Delete', danger: true })) return; must(await supabase.from('project_files').delete().eq('id', el.dataset.id)); await supabase.storage.from('project-files').remove([el.dataset.path]); toast('File deleted'); await refresh(); },
  async 'archive-client'(el) { if (el.dataset.archived !== 'true' && !await ask({ title: 'Archive this client?', text: 'They disappear from pickers. Projects and invoices are kept, and you can restore the client at any time.', yes: 'Archive' })) return; must(await supabase.from('clients').update({ archived_at: el.dataset.archived === 'true' ? null : new Date().toISOString() }).eq('id', el.dataset.id)); await refresh(); },
  async 'invite-client'(el) {
    if (!await ask({ title: 'Email a portal invitation to this client?', text: 'They choose their own password from the link in the email.', yes: 'Send invitation' })) return;
    el.disabled = true;
    try {
      const { data, error } = await supabase.functions.invoke('invite-client', { body: { client_id: el.dataset.client } });
      if (error) throw new Error((await error.context?.json?.().catch(() => null))?.error || error.message);
      toast(data.invited ? 'Invitation emailed' : 'Existing account linked'); await refresh();
    } finally { el.disabled = false; }
  },
  async 'link-account'(el) {
    const email = $('#link-email').value.trim().toLowerCase(); if (!email) return toast('Enter the user’s email.');
    const { data: prof, error } = await supabase.from('profiles').select('id,role').ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle(); if (error) throw error;
    if (!prof) return toast('No registered user with that email. Create them in Supabase → Authentication → Users first.');
    if (prof.role !== 'client') return toast('That user is an admin, not a client account.');
    { const { error: le } = await supabase.from('client_users').insert({ client_id: el.dataset.client, user_id: prof.id }); if (le) throw new Error(le.code === '23505' ? 'That account is already linked to a client.' : le.message); } toast('Account linked'); await refresh();
  },
  async unlink(el) { if (!await ask({ title: 'Remove this portal access?', yes: 'Remove', danger: true })) return; must(await supabase.from('client_users').delete().eq('client_id', el.dataset.client).eq('user_id', el.dataset.user)); await refresh(); },
  async 'void-invoice'(el) { if (!await ask({ title: 'Void this invoice?', text: 'It no longer counts as owed. Payments already recorded are kept, and you can reopen it.', yes: 'Void invoice', danger: true })) return; const { error } = await supabase.rpc('set_invoice_void', { p_id: el.dataset.id, p_void: true }); if (error) throw error; await refresh(); },
  async 'reopen-invoice'(el) { const { error } = await supabase.rpc('set_invoice_void', { p_id: el.dataset.id, p_void: false }); if (error) throw error; await refresh(); },
  async 'set-progress'(el) { const v = Math.round(Number($('#progress-input').value)); if (!(v >= 0 && v <= 100)) return toast('Progress must be between 0 and 100.'); must(await supabase.from('projects').update({ progress: v }).eq('id', el.dataset.id)); toast('Progress updated'); await refresh(); },
  async 'save-settings'() {
    const values = Object.fromEntries([...document.querySelectorAll('#settings-form [name]')].map(i => [i.name, i.value.trim() === '' && i.name !== 'business_name' && i.name !== 'currency' ? null : i.value.trim()]));
    if ('tax_rate' in values) values.tax_rate = Number(values.tax_rate || 0);
    if (values.business_name === '') return toast('Business name is required.');
    if (values.payment_link && !isHttps(values.payment_link)) return toast('The payment link must start with https://');
    must(await supabase.from('business_settings').update(values).eq('id', true)); Object.assign(state.settings, values); setCurrency(values.currency); setActive(state.active); toast('Settings saved');
  },
  async 'save-profile'() {
    const name = $('#profile-name').value.trim();
    must(await supabase.from('profiles').update({ full_name: name }).eq('id', state.user.id)); state.profile.full_name = name; paintUser(); toast('Profile saved');
  }
};
function rangeBounds(key) {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth(), d = (yy, mm) => new Date(yy, mm, 1).toLocaleDateString('en-CA');
  return ({ month: [d(y, m), d(y, m + 1)], last: [d(y, m - 1), d(y, m)], year: [d(y, 0), d(y + 1, 0)], lastyear: [d(y - 1, 0), d(y, 0)] })[key] || [null, null];
}
const between = (col, ts, key) => r => {
  const [a, b] = rangeBounds(key); if (!a) return r;
  return ts ? r.gte(col, new Date(`${a}T00:00:00`).toISOString()).lt(col, new Date(`${b}T00:00:00`).toISOString()) : r.gte(col, a).lt(col, b);
};
const localDay = d => d ? new Date(d).toLocaleDateString('en-CA') : '';
const EXPORTERS = {
  async clients(key) {
    const mine = new Set((await clientsOf('id')).map(c => c.id)), rows = (await qAll('clients', '*', between('created_at', true, key))).filter(c => mine.has(c.id));
    return ['clients', ['Name', 'Business', 'Email', 'Phone', 'Address', 'Status', 'Registered'], rows.map(c => [c.name, c.business_name, c.email, c.phone, c.address, c.archived_at ? 'Archived' : 'Active', localDay(c.created_at)])];
  },
  async invoices(key) {
    const [rows, pays] = await Promise.all([bqAll('invoices', '*,clients(name),projects(title)', between('issue_date', false, key)), bqAll('payments', 'id,invoice_id,amount,verified')]);
    const { paid } = balances(rows, pays), r2 = n => Math.round(n * 100) / 100;
    return ['invoices', ['Invoice', 'Business', 'Client', 'Project', 'Issue date', 'Due date', 'Status', 'Subtotal', 'Discount', 'Tax %', 'Tax amount', 'Total', 'Paid', 'Balance', 'Terms'],
      rows.map(i => [invNo(i), bizOf(i).business_name, i.clients?.name, i.projects?.title, i.issue_date, i.due_date, invStatus(i), Number(i.subtotal), Number(i.discount), Number(i.tax_rate), r2(i.total - (i.subtotal - i.discount)), Number(i.total), paid[i.id] || 0, i.status === 'Void' ? 0 : r2(Math.max(0, i.total - (paid[i.id] || 0))), i.payment_terms])];
  },
  async payments(key) {
    const rows = await bqAll('payments', `*,${INV()}`, between('paid_at', true, key));
    return ['payments', ['Date', 'Business', 'Invoice', 'Client', 'Method', 'Reference', 'Amount', 'Verified'], rows.map(p => [localDay(p.paid_at), bizOf(p.invoices).business_name, p.invoices ? invNo(p.invoices) : '', p.invoices?.clients?.name, p.method, p.reference, Number(p.amount), p.verified ? 'Yes' : 'No'])];
  },
  async expenses(key) {
    const rows = await bqAll('expenses', '*,projects(title)', between('spent_on', false, key));
    return ['expenses', ['Date', 'Business', 'Category', 'Paid to', 'Project', 'Notes', 'Amount'], rows.map(e => [e.spent_on, bizOf(e).business_name, e.category, e.vendor, e.projects?.title, e.description, Number(e.amount)])];
  }
};
const safeLink = l => /^[a-z0-9-]+\.html(\?[\w=&.-]*)?$/i.test(l || '') ? l : '#';
Object.assign(ACTIONS, {
  nav() { const open = document.body.classList.toggle('nav-open'); $('.nav-toggle').setAttribute('aria-expanded', open); },
  switcher(el) { const hidden = $('#switch-pop').classList.toggle('hidden'); el.setAttribute('aria-expanded', !hidden); if (!hidden) $('#switch-pop .switch-item[aria-current]')?.focus(); },
  async 'switch-brand'(el) {
    const b = el.dataset.id === 'all' ? ALL : state.brands.find(x => x.id === el.dataset.id); if (!b) return;
    $('#switch-pop')?.classList.add('hidden'); document.body.classList.remove('nav-open');
    if (b.id === state.active.id) return;
    // A page about one record belongs to its own business: go to the list instead.
    if (['project-details', 'invoice-details', 'quotation-details'].includes(page) || (['businesses', 'documents'].includes(page) && location.search)) { saveActive(b); applyLook(b); location.href = ['businesses', 'documents'].includes(page) ? `${page}.html` : `${parentPage[page]}.html`; return; }
    const swap = () => { setActive(b); $('#content').classList.add('busy'); };
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) await document.startViewTransition(swap).updateCallbackDone; else swap();
    await refresh(); $('#content').classList.remove('busy');
  },
  async 'delete-payment'(el) {
    if (!await ask({ title: `Remove this payment of ${money(el.dataset.amount)}?`, text: 'Use this for a payment recorded by mistake. The balance goes back up. The audit log keeps a note of it.', yes: 'Remove payment', danger: true })) return;
    must(await supabase.from('payments').delete().eq('id', el.dataset.id)); toast('Payment removed'); await refresh();
  },
  async 'export-csv'(el) {
    const key = $('#export-range')?.value || 'all';
    if (!Object.hasOwn(EXPORTERS, el.dataset.kind)) return;
    toast('Preparing export…');
    const [name, headers, rows] = await EXPORTERS[el.dataset.kind](key);
    if (!rows.length) return toast('Nothing to export for that period.');
    downloadCSV(`${state.active.slug || 'studiodesk'}-${name}-${key}-${today()}.csv`, headers, rows); toast(`${rows.length} rows exported`);
  },
  async 'view-slip'(el) {
    const w = window.open('', '_blank');
    const { data, error } = await supabase.storage.from('payment-slips').createSignedUrl(el.dataset.path, 120);
    if (error) { w?.close(); throw error; }
    if (w) { w.opener = null; w.location.href = data.signedUrl; } else location.href = data.signedUrl;
  },
  async 'confirm-slip'(el) {
    if (!await ask({ title: `Record ${money(el.dataset.amount)} as received?`, text: 'Check first that the money is in your account.', yes: 'Record payment' })) return;
    const { error } = await supabase.rpc('confirm_payment_slip', { p_slip: el.dataset.id }); if (error) throw error;
    toast('Payment recorded'); await refresh();
  },
  async 'reject-slip'(el) {
    const note = await ask({ title: 'Reject this slip?', input: 'Reason (the client will see this)', value: 'The amount or reference does not match.', yes: 'Reject slip', danger: true }); if (note === null) return;
    const { error } = await supabase.rpc('reject_payment_slip', { p_slip: el.dataset.id, p_note: note }); if (error) throw error;
    toast('Slip rejected'); await refresh();
  },
  async review(el) {
    const approve = el.dataset.decision === 'Approved'; let comment = null;
    if (approve) { if (!await ask({ title: 'Approve this file?', text: 'Your studio will be notified.', yes: 'Approve' })) return; }
    else { comment = await ask({ title: 'Request changes', input: 'What would you like changed?', yes: 'Send request', required: true }); if (comment === null) return; }
    const { error } = await supabase.rpc('submit_review', { p_file: el.dataset.file, p_decision: el.dataset.decision, p_comment: comment }); if (error) throw error;
    toast(approve ? 'Approved. Thank you!' : 'Change request sent'); await refresh();
  },
  async 'set-included'(el) {
    const v = Math.round(Number($('#included-input').value)); if (!(v >= 0 && v <= 50)) return toast('Enter a number between 0 and 50.');
    must(await supabase.from('projects').update({ included_revisions: v }).eq('id', el.dataset.id)); toast('Updated'); await refresh();
  },
  'edit-expense'(el) { const e = expenseRows[el.dataset.id]; if (e) showModal('expense', { id: e.id, project_id: e.project_id, values: { spent_on: e.spent_on, category: e.category, amount: e.amount, vendor: e.vendor, description: e.description, brand_id: e.brand_id } }); },
  async 'delete-expense'(el) { if (!await ask({ title: 'Delete this expense?', yes: 'Delete', danger: true })) return; must(await supabase.from('expenses').delete().eq('id', el.dataset.id)); toast('Expense deleted'); await refresh(); },
  'edit-event'(el) { const e = calEvents[el.dataset.id]; if (e) showModal('event', { id: e.id, project_id: e.project_id, values: { title: e.title, kind: e.kind, starts_on: e.starts_on, start_time: e.start_time?.slice(0, 5), location: e.location, notes: e.notes, brand_id: e.brand_id } }); },
  async 'delete-event'(el) { if (!await ask({ title: 'Delete this event?', yes: 'Delete', danger: true })) return; must(await supabase.from('events').delete().eq('id', el.dataset.id)); toast('Event deleted'); await refresh(); },
  async bell() {
    const pop = $('#bell-pop');
    if (!pop.classList.contains('hidden')) { pop.classList.add('hidden'); return; }
    const rows = await q('notifications', '*', r => r.eq('user_id', state.user.id).order('created_at', { ascending: false }).limit(15));
    pop.innerHTML = `<div class="pop-head">Notifications</div>${rows.map(n => `<a class="pop-item ${n.read_at ? '' : 'unread'}" href="${h(safeLink(n.link))}"><b>${h(n.title)}</b><span>${h(n.body)}</span><time>${new Date(n.created_at).toLocaleString()}</time></a>`).join('') || '<div class="empty">Nothing new.</div>'}`;
    pop.classList.remove('hidden');
    if (rows.some(n => !n.read_at)) { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', state.user.id).is('read_at', null); refreshBell(); }
  },
  async 'mfa-enforce'(el) {
    const on = el.dataset.on === 'true';
    if (on && !await ask({ title: 'Require two-step verification for every admin?', text: 'An admin who has not set up an authenticator app is sent to do so at sign-in and cannot make changes until then. Make sure every admin has one first.', yes: 'Require it' })) return;
    must(await supabase.from('business_settings').update({ enforce_admin_mfa: on }).eq('id', true)); state.biz.enforce_admin_mfa = on;
    toast(on ? 'MFA is now required for all admins' : 'MFA is no longer required'); await refresh();
  },
  async 'remove-mfa'(el) {
    if (!await ask({ title: 'Remove your authenticator?', text: 'You will have to set it up again to turn two-step verification back on.', yes: 'Remove', danger: true })) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: el.dataset.factor }); if (error) throw error;
    toast('Authenticator removed'); await refresh();
  }
});
async function refreshBell() {
  const { count } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', state.user.id).is('read_at', null);
  const dot = $('#bell-count'); if (!dot) return;
  dot.textContent = count > 9 ? '9+' : String(count || ''); dot.classList.toggle('hidden', !count);
}
const closePops = except => { if (except !== 'bell') $('#bell-pop')?.classList.add('hidden'); if (except !== 'switch' && $('#switch-pop')) { $('#switch-pop').classList.add('hidden'); $('.switch-btn').setAttribute('aria-expanded', 'false'); } };
document.addEventListener('click', e => closePops(e.target.closest('.bell-wrap') ? 'bell' : e.target.closest('.switcher') ? 'switch' : ''));
document.addEventListener('keydown', e => { if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return; closePops(); if (document.body.classList.contains('nav-open')) ACTIONS.nav(); });

const CHANGES = {
  async 'pay-account'(el) { must(await supabase.from('invoices').update({ pay_account: el.value || null }).eq('id', el.dataset.id)); toast('Bank account saved on this invoice'); await refresh(); },
  async 'project-status'(el) { must(await supabase.from('projects').update({ status: el.value, ...(el.value === 'Completed' ? { progress: 100 } : {}) }).eq('id', el.dataset.id)); toast('Status updated'); await refresh(); }
};
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message || 'Something went wrong'); } };
document.addEventListener('click', guard(async e => {
  const create = e.target.closest('[data-create]');
  if (create) {
    const d = create.dataset, preset = { client_id: d.client, project_id: d.project, invoice_id: d.invoice, extra: d.extra, quote: d.quote, values: { ...(d.date ? { starts_on: d.date } : {}), ...(d.amount ? { amount: d.amount } : {}) } };
    return ['invoice', 'quote'].includes(d.create) ? await showBuilder(d.create, preset) : showModal(d.create, preset);
  }
  const el = e.target.closest('[data-action]');
  if (el && ACTIONS[el.dataset.action]) { el.disabled = true; try { await ACTIONS[el.dataset.action](el); } finally { el.disabled = false; } }
}));
document.addEventListener('change', guard(async e => {
  if (e.target.dataset.quick !== undefined) { const ta = e.target.closest('form').querySelector('[name=body]'); if (e.target.value) { ta.value = e.target.value; ta.focus(); } return; }
  if (e.target.id === 'table-filter') applyFilter();
  const el = e.target.closest('[data-change]'); if (el && CHANGES[el.dataset.change]) await CHANGES[el.dataset.change](el);
}));
document.addEventListener('input', e => { if (e.target.id === 'table-search') applyFilter(); });

/* ---------- services (price presets) ---------- */
async function servicesList() {
  const rows = (await q('services', '*', r => r.order('name'))).filter(sv => state.active.id === 'all' || !sv.brand_id || sv.brand_id === state.active.id);
  content(dataTable({ headers: ['SERVICE', 'DESCRIPTION', 'DEFAULT PRICE', 'STATUS', ''], rows, placeholder: 'Search services…', status: r => r.active ? 'Active' : 'Hidden', search: r => [r.name, r.description].join(' '), empty: 'No services yet. Add the things you sell so you can pick them when building quotations and invoices.',
    row: r => `<tr><td class="name-cell">${h(r.name)}<div class="sub-cell">${bizTag(r)}</div></td><td class="wrap">${h(r.description || '—')}</td><td>${money(r.unit_price)}</td><td><span class="badge ${r.active ? 'green' : ''}">${r.active ? 'Active' : 'Hidden'}</span></td><td class="row-actions"><button class="button" data-action="edit-service" data-id="${r.id}" data-name="${h(r.name)}" data-description="${h(r.description)}" data-price="${r.unit_price}" data-brand="${r.brand_id || ''}" data-active="${r.active}">Edit</button><button class="button" data-action="toggle-service" data-id="${r.id}" data-active="${r.active}">${r.active ? 'Hide' : 'Show'}</button></td></tr>` }));
}

/* ---------- invoice / quotation builder ---------- */
async function showBuilder(kind, preset = {}) {
  const isInv = kind === 'invoice';
  const [clients, projects, services, hasLineDiscounts] = await Promise.all([
    q('clients', 'id,name', r => r.is('archived_at', null).order('name')),
    q('projects', `id,title,client_id,agreed_price${state.multi ? ',brand_id' : ''}`, r => r.order('created_at', { ascending: false })),
    q('services', '*', r => r.eq('active', true).order('name')),
    supabase.from('invoice_items').select('discount').limit(1).then(({ error }) => !error)      // service-discounts.sql has been run
  ]);
  const editing = preset.edit ? await one(isInv ? 'invoices' : 'quotations', '*', preset.edit) : null;
  if (preset.edit && !editing) throw new Error('Document not found.');
  const editItems = editing ? await lineItems(isInv ? 'invoice' : 'quotation', preset.edit) : [];
  if (editing && !clients.some(c => c.id === editing.client_id)) { const c = await one('clients', 'id,name', editing.client_id); if (c) clients.unshift(c); }
  const startBrand = editing?.brand_id || projects.find(p => p.id === preset.project_id)?.brand_id || (state.active.id === 'all' ? mainBrand().id : state.active.id);
  let brandId = startBrand;
  const biz = () => bizOf({ brand_id: brandId }), defTax = Number(biz().tax_rate || 0);
  const projectOptions = clientId => projects.filter(p => (!clientId || p.client_id === clientId) && (!state.multi || p.brand_id === brandId)).map(p => `<option value="${p.id}">${h(p.title)}</option>`).join('');
  const lineRow = () => `<div class="line"><select class="field" data-service><option value="">Custom item</option>${services.filter(sv => !sv.brand_id || sv.brand_id === brandId).map(sv => `<option value="${sv.id}">${h(sv.name)} · ${money(sv.unit_price)}</option>`).join('')}</select><input class="field" data-desc placeholder="Description"><input class="field" data-qty type="number" min="0.01" step="any" value="1" aria-label="Quantity"><input class="field" data-price type="number" min="0" step=".01" placeholder="0.00" aria-label="Unit price">${hasLineDiscounts ? '<input class="field" data-off inputmode="text" autocomplete="off" placeholder="500 or 10%" aria-label="Discount on this service, as an amount or a percentage">' : ''}<span class="line-total">${money(0)}</span><button type="button" class="icon-btn" data-remove-line title="Remove line">✕</button></div>`;
  const presets = isInv ? DUE_PRESETS : VALID_PRESETS, defDays = isInv ? dueDaysFor(biz().payment_terms) : '14';
  const backdrop = openDialog(`<form class="modal wide"><h2>${editing ? (isInv ? 'Edit ' + invNo(editing) : 'Edit ' + qNo(editing)) : (isInv ? 'New invoice' : 'New quotation')}</h2>
    <div class="form-grid">
      ${several() ? `<label class="wide">${isInv ? 'Invoice' : 'Quotation'} from<select class="field" name="brand_id">${state.brands.filter(b => !b.archived_at || b.id === startBrand).map(b => `<option value="${b.id}" ${b.id === startBrand ? 'selected' : ''}>${h(b.name)}</option>`).join('')}</select></label>` : ''}
      <label>Client<span class="inline-row"><select class="field" name="client_id" required><option value="">Choose a client</option>${clients.map(c => `<option value="${c.id}">${h(c.name)}</option>`).join('')}</select><button type="button" class="button" data-new-client>New</button></span></label>
      <label>Project<select class="field" name="project_id"><option value="">No project linked</option>${projectOptions('')}</select></label>
      <label>${isInv ? 'Due' : 'Valid for'}<span class="inline-row"><select class="field" data-days>${presets.map(([v, l]) => `<option value="${v}" ${v === defDays ? 'selected' : ''}>${l}</option>`).join('')}</select><input class="field" name="${isInv ? 'due_date' : 'valid_until'}" type="date" ${isInv ? 'required' : ''} value="${addDays(defDays)}"></span></label>
      ${isInv ? `<label>Payment terms<input class="field" name="payment_terms" list="terms-list" value="${h(biz().payment_terms || '')}"></label>${termsDatalist()}` : '<div></div>'}
    </div>
    <div class="lines-head ${hasLineDiscounts ? 'with-off' : ''}"><span>Service</span><span>Description</span><span>Qty</span><span>Unit price</span>${hasLineDiscounts ? '<span>Discount</span>' : ''}<span class="amount">Amount</span><span></span></div>
    <div class="lines ${hasLineDiscounts ? 'with-off' : ''}">${lineRow()}</div>
    <button type="button" class="button add-line" data-add-line>＋ Add line</button>${hasLineDiscounts ? '' : '<p class="sub-cell">To give a discount on each service, run <code>supabase/service-discounts.sql</code> in the Supabase SQL Editor.</p>'}
    <div class="form-grid builder-foot">
      <label class="wide">Notes<textarea class="field" name="notes" placeholder="${isInv ? 'Thank-you note, delivery details…' : 'Scope, exclusions, timeline…'}"></textarea></label>
      <label>Extra discount on the total (amount)<input class="field" name="discount" type="number" min="0" step=".01" placeholder="0"></label>
      <label>Tax (%)<input class="field" name="tax_rate" type="number" min="0" step=".01" value="${defTax}"></label>
    </div>
    <div class="builder-totals" id="builder-totals"></div>
    <div class="form-error" role="alert"></div>
    <div class="modal-actions"><button type="button" class="button" data-close>Cancel</button><button type="submit" class="button primary">${editing ? 'Save changes' : (isInv ? 'Create invoice' : 'Create quotation')}</button></div></form>`);
  const form = backdrop.querySelector('form'), linesEl = form.querySelector('.lines'), err = form.querySelector('.form-error');
  const clientSel = form.elements.client_id, projectSel = form.elements.project_id, dateInput = form.elements[isInv ? 'due_date' : 'valid_until'], daysSel = form.querySelector('[data-days]');

  const lineGross = l => (Number(l.querySelector('[data-qty]').value) || 0) * (Number(l.querySelector('[data-price]').value) || 0);
  const lineDiscount = l => readDiscount(l.querySelector('[data-off]')?.value, lineGross(l));
  const recalc = () => {
    let sub = 0, gross = 0;
    linesEl.querySelectorAll('.line').forEach(l => { const d = lineDiscount(l), t = lineGross(l) - (d.error ? 0 : d.amount); sub += t; gross += lineGross(l); l.querySelector('.line-total').textContent = money(t); });
    const disc = Math.max(0, Number(form.elements.discount.value) || 0), tax = Math.max(0, Number(form.elements.tax_rate.value) || 0);
    const total = Math.round((sub - disc) * (1 + tax / 100) * 100) / 100;
    form.querySelector('#builder-totals').innerHTML = sumsHTML(totalRows(gross, gross - sub, disc), tax, total - (sub - disc), total);
    return { sub, disc, tax, total };
  };
  const setClient = id => { const keep = projectSel.value; clientSel.value = id || ''; projectSel.innerHTML = `<option value="">No project linked</option>${projectOptions(clientSel.value)}`; if ([...projectSel.options].some(o => o.value === keep)) projectSel.value = keep; };
  const onProject = () => {
    const pr = projects.find(x => x.id === projectSel.value); if (!pr) return;
    if (clientSel.value !== pr.client_id) { const keep = pr.id; setClient(pr.client_id); projectSel.value = keep; }
    const first = linesEl.querySelector('.line');
    if (linesEl.children.length === 1 && !first.querySelector('[data-desc]').value && !first.querySelector('[data-price]').value && Number(pr.agreed_price) > 0) {
      first.querySelector('[data-desc]').value = pr.title; first.querySelector('[data-price]').value = pr.agreed_price;
    }
    recalc();
  };

  wireNewClient(form, clientSel);
  form.elements.brand_id?.addEventListener('change', e => {
    const before = biz(); brandId = e.target.value; const now = biz();
    if (Number(form.elements.tax_rate.value || 0) === Number(before.tax_rate || 0)) form.elements.tax_rate.value = Number(now.tax_rate || 0);
    if (isInv && form.elements.payment_terms.value === (before.payment_terms || '')) { form.elements.payment_terms.value = now.payment_terms || ''; if (!editing) { daysSel.value = dueDaysFor(now.payment_terms); dateInput.value = addDays(daysSel.value); } }
    setClient(clientSel.value);                                    // only this business's projects
    linesEl.querySelectorAll('[data-service]').forEach(s => { const keep = s.value, tmp = document.createElement('div'); tmp.innerHTML = lineRow(); s.innerHTML = tmp.querySelector('[data-service]').innerHTML; s.value = keep; if (s.selectedIndex < 0) s.value = ''; });
    recalc();
  });
  form.addEventListener('input', e => { if (e.target === dateInput) daysSel.value = ''; recalc(); });
  form.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-service]')) { const sv = services.find(x => x.id === t.value), line = t.closest('.line'); if (sv) { line.querySelector('[data-desc]').value = sv.name; line.querySelector('[data-price]').value = sv.unit_price; } recalc(); }
    else if (t === clientSel) setClient(clientSel.value);
    else if (t === projectSel) onProject();
    else if (t === daysSel && daysSel.value !== '') { dateInput.value = addDays(daysSel.value); if (isInv) form.elements.payment_terms.value = termsForDays(daysSel.value, form.elements.payment_terms.value); }
    else if (t.name === 'payment_terms' && !editing && termDays(t.value) !== null) { const d = termDays(t.value); daysSel.value = presets.some(([v]) => v === d) ? d : ''; dateInput.value = addDays(d); }
  });
  form.addEventListener('click', e => {
    if (e.target.closest('[data-add-line]')) { linesEl.insertAdjacentHTML('beforeend', lineRow()); linesEl.lastElementChild.querySelector('[data-service]').focus(); recalc(); }
    const rm = e.target.closest('[data-remove-line]');
    if (rm) { if (linesEl.children.length > 1) rm.closest('.line').remove(); else rm.closest('.line').querySelectorAll('input').forEach(i => { i.value = i.matches('[data-qty]') ? 1 : ''; }); rm.closest('.line').querySelector('[data-service]').value = ''; recalc(); }
  });
  if (editing) {
    setClient(editing.client_id); projectSel.value = editing.project_id || '';
    linesEl.innerHTML = '';
    (editItems.length ? editItems : [{}]).forEach(it => {
      linesEl.insertAdjacentHTML('beforeend', lineRow()); const l = linesEl.lastElementChild;
      l.querySelector('[data-desc]').value = it.description || ''; l.querySelector('[data-qty]').value = it.quantity ?? 1; l.querySelector('[data-price]').value = it.unit_price ?? '';
      if (hasLineDiscounts) l.querySelector('[data-off]').value = percentOf(it) || lineOff(it) || '';
    });
    dateInput.value = (isInv ? editing.due_date : editing.valid_until) || ''; daysSel.value = '';
    if (isInv) form.elements.payment_terms.value = editing.payment_terms || '';
    form.elements.notes.value = editing.notes || ''; form.elements.discount.value = Number(editing.discount) || ''; form.elements.tax_rate.value = Number(editing.tax_rate) || 0;
  } else if (preset.client_id) setClient(preset.client_id);
  if (!editing && preset.project_id) { projectSel.value = preset.project_id; onProject(); }
  if (preset.extra && isInv) {
    const sv = services.find(x => x.name === 'Additional revision round'), first = linesEl.querySelector('.line');
    first.querySelector('[data-desc]').value = 'Additional revision round'; first.querySelector('[data-qty]').value = preset.extra;
    first.querySelector('[data-price]').value = sv ? sv.unit_price : ''; if (sv) first.querySelector('[data-service]').value = sv.id;
  }
  recalc();

  form.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = '';
    const save = form.querySelector('[type=submit]'), label = save.textContent;
    try {
      const items = [...linesEl.querySelectorAll('.line')].map(l => ({ description: l.querySelector('[data-desc]').value.trim(), quantity: Number(l.querySelector('[data-qty]').value), unit_price: Number(l.querySelector('[data-price]').value || 0), off: lineDiscount(l) })).filter(x => x.description || x.unit_price);
      if (!clientSel.value) throw new Error('Choose a client.');
      if (!items.length) throw new Error('Add at least one line item.');
      if (items.some(x => !x.description)) throw new Error('Every line needs a description.');
      if (items.some(x => !(x.quantity > 0))) throw new Error('Quantities must be above zero.');
      const badOff = items.find(x => x.off.error); if (badOff) throw new Error(`${badOff.description}: ${badOff.off.error}`);
      const { sub, disc, total } = recalc(); if (disc > sub) throw new Error('The extra discount is larger than what is left after the service discounts.');
      if (!(total > 0)) throw new Error('The total must be above zero.');
      save.disabled = true; save.textContent = 'Saving…';
      const base = { p_client: clientSel.value, p_project: projectSel.value || null, p_items: items.map(({ off, ...x }) => ({ ...x, discount: off.amount, discount_percent: off.percent })), p_discount: Number(form.elements.discount.value || 0), p_tax_rate: Number(form.elements.tax_rate.value || 0), p_notes: form.elements.notes.value.trim() || null };
      const edit = editing ? { p_id: editing.id } : {};
      const multi = state.multi ? { p_brand: brandId } : {}, rpc = name => supabase.rpc.bind(supabase, state.multi ? `${name}_for` : name);
      const { data, error } = editing
        ? (isInv ? await rpc('update_invoice')({ ...multi, ...edit, ...base, p_due: dateInput.value, p_terms: form.elements.payment_terms.value.trim() || null })
                 : await rpc('update_quotation')({ ...multi, ...edit, ...base, p_valid_until: dateInput.value || null }))
        : isInv
        ? await rpc('create_invoice')({ ...multi, ...base, p_due: dateInput.value, p_terms: form.elements.payment_terms.value.trim() || null })
        : await rpc('create_quotation')({ ...multi, ...base, p_valid_until: dateInput.value || null });
      if (error) throw error;
      location.href = `${isInv ? 'invoice' : 'quotation'}-details.html?id=${data.id}`;
    } catch (error) { err.textContent = error.message; save.disabled = false; save.textContent = label; }
  });
  clientSel.focus();
}

/* ---------- quotation details ---------- */
async function quotationDetails() {
  const id = params.get('id');
  const x = id && await one('quotations', '*,clients(name,email,address,business_name),projects(title)', id);
  const listPage = clientMode ? 'client-quotations.html' : 'quotations.html';
  if (!x) { content(`<div class="panel empty">Quotation not found. ${back(listPage, 'Back to quotations')}</div>`); return; }
  const [items, invoices] = await Promise.all([lineItems('quotation', id), q('invoices', `id,invoice_number,status${state.multi ? ',brand_id' : ''}`, r => r.eq('quotation_id', id))]);
  const expired = x.status === 'Sent' && x.valid_until && x.valid_until < today();
  const status = expired ? 'Expired' : x.status;
  const live = invoices.find(i => i.status !== 'Void');
  const btn = (action, label, extra = '', cls = '') => `<button class="button ${cls}" data-action="${action}" data-id="${x.id}" ${extra}>${label}</button>`;
  let actions = back(listPage, 'Quotations') + btn('pdf-quote', 'Download PDF', '', 'primary');
  if (clientMode) {
    if (x.status === 'Sent' && !expired) actions += btn('respond-quote', 'Decline', 'data-accept="false"', 'danger') + btn('respond-quote', 'Accept quotation', 'data-accept="true"', 'primary');
  } else {
    if (!live) actions += btn('edit-quote', 'Edit quotation', `data-status="${h(x.status)}"`);
    if (['Declined', 'Expired'].includes(x.status) || (x.status === 'Accepted' && !live)) actions += btn('quote-status', 'Back to draft', 'data-status="Draft"');
    if (x.status === 'Draft') actions += btn('quote-status', 'Mark as sent', 'data-status="Sent"') + btn('delete-quote', 'Delete', '', 'danger');
    if (x.status === 'Sent' && !expired) actions += btn('quote-status', 'Mark declined', 'data-status="Declined"') + btn('quote-status', 'Mark accepted', 'data-status="Accepted"');
    if (live) actions += `<a class="button" href="invoice-details.html?id=${live.id}">View ${invNo(live)}</a>`;
    else if (!['Declined', 'Expired'].includes(status)) actions += btn('convert-quote', 'Convert to invoice', '', x.status === 'Accepted' ? 'primary' : '');
  }
  follow(x); setHead(qNo(x), x.clients?.name || '');
  setAction(actions);
  content(`<div class="panel invoice-sheet"><div class="inv-head">${letterhead(bizOf(x))}<div class="inv-meta"><b>${qNo(x)}</b><div>${badge(status)}</div><div class="sub-cell">Created ${date(x.created_at)} · Valid until ${date(x.valid_until)}</div></div></div><div class="kvs kv-wide">${kv('Prepared for', h(x.clients?.name))}${kv('Email', h(x.clients?.email))}${kv('Project', h(x.projects?.title))}${live ? kv('Invoice', `<a href="${clientMode ? 'client-' : ''}invoice-details.html?id=${live.id}">${invNo(live)}</a>`) : ''}</div>${linesTable(items)}<div class="totals">${sumsHTML(savedRows(x, items), Number(x.tax_rate), x.total - (x.subtotal - x.discount), x.total)}</div>${x.notes ? `<p class="desc notes">${h(x.notes)}</p>` : ''}</div>`);
}

/* ---------- expenses ---------- */
let expenseRows = {};
async function expensesList() {
  const rows = await bq('expenses', '*,projects(title)', r => r.order('spent_on', { ascending: false }).limit(2000));
  expenseRows = Object.fromEntries(rows.map(e => [e.id, e]));
  const now = new Date(), cm = monthKey(now), pm = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)), yr = String(now.getFullYear());
  const inMonth = k => sum(rows.filter(e => monthOf(e.spent_on) === k), e => e.amount);
  const byCat = {}; rows.filter(e => monthOf(e.spent_on) === cm).forEach(e => { byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount); });
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  const stats = `<div class="stats-grid">${stat('This month', money(inMonth(cm)), 'Expenses logged', '−')}${stat('Last month', money(inMonth(pm)), 'For comparison', '◷')}${stat('This year', money(sum(rows.filter(e => String(e.spent_on).startsWith(yr)), e => e.amount)), 'Year to date', '▤')}${stat('Biggest category', top ? h(top[0]) : '—', top ? `${money(top[1])} this month` : 'Nothing logged yet', '▥')}</div>`;
  content(stats + dataTable({ headers: ['DATE', 'CATEGORY', 'PAID TO', 'PROJECT', 'NOTES', 'AMOUNT', ''], rows, placeholder: 'Search expenses…', filterLabel: 'All categories', status: e => e.category, search: e => [e.vendor, e.description, e.category, e.projects?.title].join(' '),
    empty: 'No expenses yet. Add equipment, freelancers, software… to see real profit on the dashboard and in Reports.',
    row: e => `<tr><td>${date(e.spent_on)}<div class="sub-cell">${bizTag(e)}</div></td><td>${h(e.category)}</td><td>${h(e.vendor || '—')}</td><td>${h(e.projects?.title || '—')}</td><td class="wrap">${h(e.description || '')}</td><td>${money(e.amount)}</td><td class="row-actions"><button class="button" data-action="edit-expense" data-id="${e.id}">Edit</button><button class="button danger" data-action="delete-expense" data-id="${e.id}">Delete</button></td></tr>` }));
}

/* ---------- portfolio website ---------- */
let workRows = [], siteRow = {};
const WORK_SITES = { 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'vimeo.com': 'Vimeo', 'facebook.com': 'Facebook', 'fb.watch': 'Facebook', 'soundcloud.com': 'SoundCloud' };
const linkName = v => { try { const host = new URL(v).hostname.replace(/^(www|m|music)\./, ''); return WORK_SITES[host] || host; } catch (_) { return ''; } };
const splitList = v => (v || '').split(',').map(x => x.trim()).filter(Boolean);
const reqNo = r => `R-${String(r.request_number).padStart(4, '0')}`;
const digits = v => { const d = (v || '').replace(/\D/g, ''); return d.startsWith('0') ? `94${d.slice(1)}` : d; };
const webAddress = (v, what) => { if (!v) return null; const url = /^[a-z][a-z\d+.-]*:/i.test(v) ? v : `https://${v}`; if (!isHttps(url)) throw new Error(`The ${what} must be a full web address that starts with https://`); return url; };

FORMS.work = { title: 'Work', fields: () => field('title', 'Title', 'text', true, 'maxlength="140"') + field('category', 'Category (use a comma for two)', 'text', true, 'maxlength="200" list="work-categories"') + `<datalist id="work-categories">${[...new Set([...splitList(siteRow.category_order), ...workRows.flatMap(w => splitList(w.category))])].map(c => `<option value="${h(c)}">`).join('')}</datalist><label class="wide">Link (YouTube, Vimeo, Facebook video, SoundCloud or website)<input class="field" name="link" maxlength="500" inputmode="url" autocapitalize="off" spellcheck="false"></label><label class="wide">Cover picture (JPG, PNG or WebP, up to 5 MB). Not needed for YouTube.<input class="field" name="file" type="file" accept="image/jpeg,image/png,image/webp"></label><label class="wide">Or a link to a picture<input class="field" name="picture" maxlength="500" inputmode="url" autocapitalize="off" spellcheck="false"></label>` + textarea('description', 'Description (optional)', false, 'maxlength="600" rows="3"') + field('year', 'Year (optional)', 'text', false, 'maxlength="20"') + '<label class="check"><input type="checkbox" name="visible" checked> Show on the website</label>' };
SUBMIT.work = async (d, form, preset) => {
  const row = clean(d), file = form.querySelector('[name=file]').files[0];
  row.visible = d.visible === 'on'; row.category = splitList(d.category).join(', ') || 'Other';
  if (!row.title) throw new Error('Enter a title.');
  row.link = webAddress(row.link, 'link');
  if (row.picture && !file && row.picture !== preset.values?.picture && !row.picture.startsWith('/work/')) row.picture = webAddress(row.picture, 'picture link');
  if (!row.link && !row.picture && !file) throw new Error('Add a link or a picture, so there is something to show.');
  let path;
  if (file) {
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
    if (!ext) throw new Error('Choose a JPG, PNG or WebP picture.');
    if (file.size > 5 * 1024 * 1024) throw new Error('That picture is larger than 5 MB. Choose a smaller one.');
    path = `${crypto.randomUUID()}.${ext}`;
    must(await supabase.storage.from('portfolio').upload(path, file, { contentType: file.type, cacheControl: '31536000' }));
    row.picture = supabase.storage.from('portfolio').getPublicUrl(path).data.publicUrl;
  }
  if (!preset.id) row.position = Math.min(1, ...workRows.map(w => w.position)) - 1;   // new work comes first in its category
  const { error } = await (preset.id ? supabase.from('portfolio_works').update(row).eq('id', preset.id) : supabase.from('portfolio_works').insert(row));
  if (error) { if (path) await supabase.storage.from('portfolio').remove([path]); throw error; }
  if (preset.id && preset.values.picture !== row.picture) await removeCover(preset.values.picture);
};
// Uploaded covers live in our own storage; pictures linked from elsewhere are left alone.
async function removeCover(url) {
  const path = /\/storage\/v1\/object\/public\/portfolio\/([\w-]+\.\w+)$/.exec(url || '')?.[1];
  if (path && workRows.filter(w => w.picture === url).length < 2) await supabase.storage.from('portfolio').remove([path]);
}
const SITE_LINKS = [['youtube', 'YouTube'], ['vimeo', 'Vimeo'], ['soundcloud', 'SoundCloud'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['linkedin', 'LinkedIn'], ['behance', 'Behance']];
FORMS.site = { title: 'Website details', fields: () => field('site_name', 'Name', 'text', true, 'maxlength="80"') + field('intro', 'Slogan', 'text', false, 'maxlength="120"') + textarea('about', 'About', false, 'maxlength="1200" rows="3"') + textarea('services', 'Services, one on each line. Add details after a colon.', false, 'rows="6"') + field('email', 'Public email', 'email', false) + field('phone', 'Public phone', 'tel', false) + field('whatsapp', 'WhatsApp number (empty hides the button)', 'tel', false) + field('location', 'Town', 'text', false, 'maxlength="120"') + `<label class="wide">Category order, with commas<input class="field" name="category_order" maxlength="400"></label>` + SITE_LINKS.map(([k, l]) => field(k, `${l} link`, 'text', false, 'inputmode="url" autocapitalize="off" spellcheck="false"')).join('') + textarea('top_pictures', 'Pictures at the top, up to 3 links. Leave empty to keep the moving video.', false, 'rows="2"') };
SUBMIT.site = async (d) => {
  const row = clean(d);
  for (const [k, l] of SITE_LINKS) row[k] = webAddress(row[k], `${l} link`);
  row.updated_at = new Date().toISOString();
  must(await supabase.from('portfolio_settings').upsert({ id: true, ...row }));
};

// The same order as the website: categories first, then the order inside each one.
function sortWorks(rows) {
  const order = splitList(siteRow.category_order).map(c => c.toLowerCase());
  const first = w => (splitList(w.category)[0] || 'Other').toLowerCase();
  rows.forEach(w => { if (!order.includes(first(w))) order.push(first(w)); });
  return rows.map(w => ({ ...w, group: first(w) })).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.position - b.position);
}
function requestRow(r) {
  const what = r.service || (r.kind === 'Booking' ? 'a booking' : 'a quotation');
  const hello = `Hello ${r.name}, this is ${state.biz.business_name || siteRow.site_name || 'our studio'}. Thank you for your request ${reqNo(r)} (${what}).`;
  const otherPhone = r.clients?.phone && digits(r.clients.phone) !== digits(r.phone);
  const next = r.kind === 'Quotation' ? `<button class="button" data-create="quote" data-client="${r.client_id}" data-project="${r.project_id || ''}">＋ Quotation</button>`
    : r.event_id ? `<a class="button" href="calendar.html?m=${r.wanted_on.slice(0, 7)}">Open calendar</a>` : `<button class="button" data-action="confirm-booking" data-id="${r.id}">Add to calendar</button>`;
  return `<tr><td>${date(r.created_at)}<div class="sub-cell">${reqNo(r)}</div></td><td class="name-cell"><a href="client-details.html?id=${r.client_id}">${h(r.name)}</a><div class="sub-cell">${h(r.phone)}${otherPhone ? ' (not the number we have saved)' : ''}</div><div class="sub-cell">${h(r.email)}</div></td><td class="wrap"><b>${h(r.kind)}${r.service ? `: ${h(r.service)}` : ''}</b>${r.message ? `<div>${h(r.message)}</div>` : ''}</td><td>${date(r.wanted_on)}${r.wanted_time ? `<div class="sub-cell">${h(r.wanted_time.slice(0, 5))}</div>` : ''}${r.location ? `<div class="sub-cell">${h(r.location)}</div>` : ''}</td><td><select class="field inline-select" data-change="request-status" data-id="${r.id}" aria-label="Status of ${reqNo(r)}">${options(['New', 'Replied', 'Confirmed', 'Closed'], r.status)}</select></td><td class="row-actions"><a class="button" href="https://wa.me/${digits(r.phone)}?text=${encodeURIComponent(hello)}" target="_blank" rel="noopener noreferrer">WhatsApp</a><a class="button" href="mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(`Your request ${reqNo(r)}`)}&body=${encodeURIComponent(hello)}">Email</a>${next}<button class="button danger" data-action="delete-request" data-id="${r.id}">Delete</button></td></tr>`;
}
async function portfolioPage() {
  const [site, works, requests] = await Promise.all([q('portfolio_settings'), q('portfolio_works', '*', r => r.order('position').order('created_at')), q('website_requests', '*,clients(phone)', r => newest(r).limit(200))]);
  siteRow = site[0] || {}; workRows = sortWorks(works);
  setAction('<button class="button" data-action="edit-site">Website details</button><button class="button primary" data-create="work">＋ Add work</button>');
  const open = requests.filter(r => r.status !== 'Closed'), closed = requests.filter(r => r.status === 'Closed');
  const stats = `<div class="stats-grid">${stat('New requests', requests.filter(r => r.status === 'New').length, 'Waiting for your answer', 'messages')}${stat('Bookings ahead', requests.filter(r => r.event_id && r.wanted_on >= today()).length, 'In your calendar', 'calendar')}${stat('On the website', works.filter(w => w.visible).length, 'Work people can see', 'portfolio')}${stat('Hidden', works.filter(w => !w.visible).length, 'Only you can see these', 'close')}</div>`;
  const requestPanel = panel('Requests', 'Quotations and bookings sent from the website. Each person is saved in Clients.', tableHTML(['RECEIVED', 'CLIENT', 'WANTS', 'DATE', 'STATUS', ''], [...open, ...closed].map(requestRow).join(''), 'No requests yet. They appear here when someone fills in the form on your website.'));
  const table = dataTable({ headers: ['WORK', 'CATEGORY', 'LINK', 'STATUS', ''], rows: workRows, placeholder: 'Search work…', status: w => w.visible ? 'Shown' : 'Hidden', search: w => [w.title, w.category, w.description, w.year].join(' '), empty: 'No work yet. Use “Add work” above and paste a YouTube link.',
    row: w => { const k = workRows.indexOf(w); return `<tr><td class="name-cell">${h(w.title)}${w.year ? `<div class="sub-cell">${h(w.year)}</div>` : ''}</td><td>${h(w.category)}</td><td>${isHttps(w.link) ? `<a href="${h(w.link)}" target="_blank" rel="noopener noreferrer">${h(linkName(w.link))}</a>` : 'Picture'}</td><td><span class="badge ${w.visible ? 'green' : ''}">${w.visible ? 'Shown' : 'Hidden'}</span></td><td class="row-actions"><button class="button" data-action="move-work" data-id="${w.id}" data-way="-1" aria-label="Move ${h(w.title)} up" title="Move up" ${workRows[k - 1]?.group === w.group ? '' : 'disabled'}>↑</button><button class="button" data-action="move-work" data-id="${w.id}" data-way="1" aria-label="Move ${h(w.title)} down" title="Move down" ${workRows[k + 1]?.group === w.group ? '' : 'disabled'}>↓</button><button class="button" data-action="edit-work" data-id="${w.id}">Edit</button><button class="button" data-action="toggle-work" data-id="${w.id}">${w.visible ? 'Hide' : 'Show'}</button><button class="button danger" data-action="delete-work" data-id="${w.id}">Delete</button></td></tr>`; } });
  const term = $('#table-search')?.value, filter = $('#table-filter')?.value;
  content(stats + requestPanel + table);
  if (term) $('#table-search').value = term;
  if (filter && [...$('#table-filter').options].some(o => o.value === filter)) $('#table-filter').value = filter;
  if (term || filter) applyFilter();
}
const findWork = el => workRows.find(w => w.id === el.dataset.id);
Object.assign(ACTIONS, {
  'edit-site'() { showModal('site', { values: siteRow }); },
  'edit-work'(el) { const w = findWork(el); if (w) showModal('work', { id: w.id, values: { title: w.title, category: w.category, link: w.link, picture: w.picture, description: w.description, year: w.year, visible: w.visible } }); },
  async 'toggle-work'(el) { const w = findWork(el); must(await supabase.from('portfolio_works').update({ visible: !w.visible }).eq('id', w.id)); toast(w.visible ? 'Hidden from the website' : 'Shown on the website'); await refresh(); },
  async 'delete-work'(el) { const w = findWork(el); if (!confirm(`Delete “${w.title}”? This cannot be undone. Use Hide to keep it for later.`)) return; must(await supabase.from('portfolio_works').delete().eq('id', w.id)); await removeCover(w.picture); toast('Work deleted'); await refresh(); },
  async 'move-work'(el) {
    const w = findWork(el), way = Number(el.dataset.way), k = workRows.indexOf(w), near = workRows[k + way], far = workRows[k + 2 * way];
    if (near?.group !== w.group) return;
    const position = far?.group === w.group ? (near.position + far.position) / 2 : near.position + way;
    must(await supabase.from('portfolio_works').update({ position }).eq('id', w.id)); await refresh();
    const again = [...document.querySelectorAll('[data-action="move-work"]')].filter(b => b.dataset.id === w.id && !b.disabled);
    (again.find(b => b.dataset.way === el.dataset.way) || again[0])?.focus();
  },
  async 'confirm-booking'(el) { const { error } = await supabase.rpc('confirm_booking', { p_request: el.dataset.id }); if (error) throw error; toast('Added to your calendar'); await refresh(); },
  async 'delete-request'(el) { if (!confirm('Delete this request? The client and project stay in StudioDesk.')) return; must(await supabase.from('website_requests').delete().eq('id', el.dataset.id)); toast('Request deleted'); await refresh(); }
});
CHANGES['request-status'] = async el => { must(await supabase.from('website_requests').update({ status: el.value }).eq('id', el.dataset.id)); toast('Status updated'); await refresh(); };

/* ---------- calendar ---------- */
let calEvents = {};
const CAL_TYPES = { deadline: ['Deadline', 'red'], task: ['Task', 'orange'], event: ['Event', 'blue'], invoice: ['Invoice due', 'green'] };
async function calendarView() {
  const ym = /^\d{4}-\d{2}$/.test(params.get('m') || '') ? params.get('m') : today().slice(0, 7);
  const [Y, M] = ym.split('-').map(Number);
  const iso = d => d.toLocaleDateString('en-CA'), ymOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const offset = (new Date(Y, M - 1, 1).getDay() + 6) % 7;                         // weeks start on Monday
  const weeks = Math.ceil((offset + new Date(Y, M, 0).getDate()) / 7), gridStart = new Date(Y, M - 1, 1 - offset), gridEnd = new Date(Y, M - 1, 1 - offset + weeks * 7);
  const from = iso(gridStart), to = iso(gridEnd);
  const label = new Date(Y, M - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  setHead('Calendar', label);
  setAction(`<a class="button" href="calendar.html?m=${ymOf(new Date(Y, M - 2, 1))}" aria-label="Previous month">←</a><a class="button" href="calendar.html">Today</a><a class="button" href="calendar.html?m=${ymOf(new Date(Y, M, 1))}" aria-label="Next month">→</a><button class="button primary" data-create="event">＋ Add event</button>`);
  const [projects, tasks, events, invoices] = await Promise.all([
    bq('projects', 'id,title,deadline', r => r.gte('deadline', from).lt('deadline', to).not('status', 'in', '("Completed","Cancelled")')),
    bq('project_tasks', 'id,title,due_date,project_id,projects(title)', r => r.eq('completed', false).gte('due_date', from).lt('due_date', to)),
    safeBq('events', '*,projects(title)', r => r.gte('starts_on', from).lt('starts_on', to)),
    bq('invoices', `id,invoice_number,due_date${state.multi ? ',brand_id' : ''},clients(name)`, r => r.in('status', ['Pending', 'Partially Paid', 'Overdue']).gte('due_date', from).lt('due_date', to))
  ]);
  calEvents = Object.fromEntries(events.map(e => [e.id, e]));
  const items = [
    ...projects.map(p => ({ day: p.deadline, type: 'deadline', title: p.title, sub: 'Project deadline', href: `project-details.html?id=${p.id}` })),
    ...tasks.map(t => ({ day: t.due_date, type: 'task', title: t.title, sub: t.projects?.title, href: `project-details.html?id=${t.project_id}` })),
    ...invoices.map(i => ({ day: i.due_date, type: 'invoice', title: `${invNo(i)} due`, sub: i.clients?.name, href: `invoice-details.html?id=${i.id}` })),
    ...events.map(e => ({ day: e.starts_on, type: 'event', title: e.title, sub: [e.kind, e.start_time?.slice(0, 5), e.location, e.projects?.title].filter(Boolean).join(' · '), event: e.id }))
  ].sort((a, b) => a.day.localeCompare(b.day) || (a.type === 'event' ? -1 : 1));
  const byDay = {}; items.forEach(x => { (byDay[x.day] ||= []).push(x); });
  const chip = x => x.event
    ? `<button class="cal-chip ${CAL_TYPES[x.type][1]}" data-action="edit-event" data-id="${x.event}" title="${h(x.title)}">${h(x.title)}</button>`
    : `<a class="cal-chip ${CAL_TYPES[x.type][1]}" href="${x.href}" title="${h(x.title)}">${h(x.title)}</a>`;
  let cells = '';
  for (let k = 0; k < weeks * 7; k++) {
    const d = new Date(gridStart); d.setDate(gridStart.getDate() + k);
    const key = iso(d), list = byDay[key] || [];
    cells += `<div class="cal-cell ${d.getMonth() !== M - 1 ? 'other' : ''} ${key === today() ? 'today' : ''}"><div class="cal-day"><span>${d.getDate()}</span><button class="cal-add" data-create="event" data-date="${key}" title="Add event on ${key}" aria-label="Add event on ${key}">＋</button></div>${list.slice(0, 3).map(chip).join('')}${list.length > 3 ? `<span class="cal-more">+${list.length - 3} more</span>` : ''}</div>`;
  }
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const agenda = items.filter(x => x.day.startsWith(ym));
  content(`${panel(label, 'Red deadlines · orange tasks · blue events · green invoices due', `<div class="cal"><div class="cal-head">${names.map(n => `<span>${n}</span>`).join('')}</div><div class="cal-grid">${cells}</div></div>`)}${panel('Agenda', `Everything in ${label}`, tableHTML(['DATE', 'TYPE', 'WHAT', 'DETAILS', ''], agenda.map(x => `<tr><td>${date(x.day)}</td><td><span class="badge ${CAL_TYPES[x.type][1]}">${CAL_TYPES[x.type][0]}</span></td><td class="name-cell">${x.href ? `<a href="${x.href}">${h(x.title)}</a>` : h(x.title)}</td><td class="wrap">${h(x.sub || '')}</td><td class="row-actions">${x.event ? `<button class="button" data-action="edit-event" data-id="${x.event}">Edit</button><button class="button danger" data-action="delete-event" data-id="${x.event}">Delete</button>` : ''}</td></tr>`).join(''), 'Nothing scheduled this month.'))}`);
}

/* ---------- audit log ---------- */
const AUDIT_PAGE = 50;
const humanAction = a => { const m = /^db\.([a-z_]+)\.(insert|update|delete)$/.exec(a || ''); return m ? `${{ insert: 'Added', update: 'Changed', delete: 'Deleted' }[m[2]]} · ${m[1].replace(/_/g, ' ')}` : a; };
const fmtVal = v => v === null || v === undefined ? '∅' : typeof v === 'object' ? JSON.stringify(v) : String(v);
function describeLog(l) {
  const d = l.detail || {}, bits = [];
  if (d.label) bits.push(d.label);
  if (d.changed) for (const [k, v] of Object.entries(d.changed)) bits.push(v && typeof v === 'object' ? `${k}: ${fmtVal(v.from)} → ${fmtVal(v.to)}` : `${k} changed`);
  if (!bits.length && !String(l.action).startsWith('db.')) { const t = JSON.stringify(d); if (t !== '{}') bits.push(t.length > 160 ? t.slice(0, 160) + '…' : t); }
  return bits.join(' · ');
}
const uaLabel = ua => { ua = ua || ''; const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser', o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : ''; return o ? `${b} on ${o}` : b; };
async function auditView() {
  const tab = params.get('tab') === 'signins' ? 'signins' : 'activity';
  const pg = Math.max(0, Math.floor(Number(params.get('p')) || 0));
  const dayRe = /^\d{4}-\d{2}-\d{2}$/, from = dayRe.test(params.get('from') || '') ? params.get('from') : '', to = dayRe.test(params.get('to') || '') ? params.get('to') : '', term = (params.get('q') || '').trim().slice(0, 60);
  const href = extra => { const u = new URLSearchParams(); u.set('tab', tab); if (from) u.set('from', from); if (to) u.set('to', to); if (term) u.set('q', term); Object.entries(extra).forEach(([k, v]) => v ? u.set(k, v) : u.delete(k)); return `audit.html?${u}`; };
  const tabs = `<div class="head-actions tabs"><a class="button ${tab === 'activity' ? 'primary' : ''}" href="audit.html">Activity</a><a class="button ${tab === 'signins' ? 'primary' : ''}" href="audit.html?tab=signins">Sign-ins</a></div>`;
  let r, body, headers, filter = '';
  if (tab === 'activity') {
    r = supabase.from('activity_logs').select('*,profiles(full_name,email),clients(name),projects(title)', { count: 'exact' }).order('created_at', { ascending: false });
    if (from) r = r.gte('created_at', new Date(`${from}T00:00:00`).toISOString());
    if (to) r = r.lt('created_at', new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString());
    if (term) r = r.ilike('action', `%${term.replace(/[\\%_]/g, '\\$&')}%`);
    filter = `<form class="toolbar wrap-tools" method="get" action="audit.html"><input type="hidden" name="tab" value="activity"><label>From<input class="field" type="date" name="from" value="${h(from)}"></label><label>To<input class="field" type="date" name="to" value="${h(to)}"></label><label>Action contains<input class="search" name="q" value="${h(term)}" maxlength="60" placeholder="e.g. invoices, payments, delete"></label><button class="button primary" type="submit">Filter</button><a class="button" href="audit.html">Reset</a></form>`;
    headers = ['WHEN', 'WHO', 'WHAT', 'DETAILS', 'CLIENT / PROJECT'];
  } else {
    r = supabase.from('login_events').select('*,profiles(full_name,email)', { count: 'exact' }).order('created_at', { ascending: false });
    headers = ['WHEN', 'WHO', 'DEVICE', 'IP ADDRESS', 'FLAGS'];
  }
  const { data, error, count } = await r.range(pg * AUDIT_PAGE, pg * AUDIT_PAGE + AUDIT_PAGE - 1);
  if (error) throw error;
  const who = pr => h(pr?.full_name || pr?.email || 'System / public form');
  body = tab === 'activity'
    ? data.map(l => `<tr><td>${new Date(l.created_at).toLocaleString()}</td><td>${who(l.profiles)}</td><td>${h(humanAction(l.action))}</td><td class="wrap">${h(describeLog(l))}</td><td class="wrap">${h([l.clients?.name, l.projects?.title].filter(Boolean).join(' · ') || '—')}</td></tr>`).join('')
    : data.map(l => `<tr><td>${new Date(l.created_at).toLocaleString()}</td><td>${who(l.profiles)}</td><td>${h(uaLabel(l.user_agent))}</td><td>${h(l.ip || '—')}</td><td>${l.new_device ? '<span class="badge red">New device</span> ' : ''}${l.new_ip ? '<span class="badge orange">New IP</span>' : ''}${l.new_device || l.new_ip ? '' : '—'}</td></tr>`).join('');
  const total = count || 0, first = total ? pg * AUDIT_PAGE + 1 : 0, last = Math.min(total, (pg + 1) * AUDIT_PAGE);
  const pager = `<div class="pager"><span class="sub-cell">${first}–${last} of ${total}</span>${pg > 0 ? `<a class="button" href="${href({ p: pg - 1 })}">← Newer</a>` : ''}${last < total ? `<a class="button" href="${href({ p: pg + 1 })}">Older →</a>` : ''}</div>`;
  content(tabs + panel(tab === 'activity' ? 'Activity' : 'Sign-ins', tab === 'activity' ? 'Every change made to business records, newest first. Entries cannot be edited or deleted.' : 'Admin and client sign-ins. “New device” means this browser had never signed in to the account before.', filter + tableHTML(headers, body, tab === 'activity' ? 'No matching activity.' : 'No sign-ins recorded yet. They appear after the next login (run supabase/features.sql first).') + pager));
}

/* ---------- client documents ---------- */
const docsMissing = e => /schema cache|does not exist|could not find/i.test(e.message || '');
const docNo = r => r.doc_number ? `${prefixOf(r)}-${DOCS[r.kind]?.code || 'DOC'}-${String(r.doc_number).padStart(4, '0')}` : '';
const DOCS_SETUP = 'Saving is off until you run <code>supabase/documents.sql</code> in the Supabase SQL Editor. You can still fill in a document and download it.';
async function documentsView() {
  if (params.has('id') || Object.hasOwn(DOCS, params.get('new') || '')) return documentForm();
  const clientId = params.get('client'), projectId = params.get('project');
  const [rows, forClient, forProject] = await Promise.all([bq('documents', 'id,doc_number,brand_id,kind,title,status,created_at,updated_at,client_id,project_id,clients(name)', r => { if (projectId) r = r.eq('project_id', projectId); else if (clientId) r = r.eq('client_id', clientId); return newest(r); }).catch(e => { if (docsMissing(e)) return null; throw e; }),
    clientId && one('clients', 'id,name', clientId), projectId && one('projects', 'id,title', projectId)]);
  const target = `${forClient ? `&client=${forClient.id}` : ''}${forProject ? `&project=${forProject.id}` : ''}`, name = [forClient?.name, forProject?.title].filter(Boolean).join(' · ');
  setAction(forProject ? back(`project-details.html?id=${forProject.id}`, 'Project') : forClient ? back(`client-details.html?id=${forClient.id}`, 'Client') : '');
  const picks = Object.entries(DOCS).map(([k, t]) => `<a class="doc-pick" href="documents.html?new=${k}${target}"><span class="stat-icon">${icon(t.icon)}</span><span><b>${h(t.name)}</b><small>${h(t.about)}</small></span></a>`).join('');
  content(`${rows ? '' : `<div class="banner">${DOCS_SETUP}</div>`}${panel('Create a document', name ? `For ${h(name)}` : 'Pick one. It opens filled in with your details, ready to change.', `<div class="doc-picks">${picks}</div><p class="sub-cell">For a price the client can accept online, use <a href="quotations.html">Quotations</a>. For bills you track until they are paid, use <a href="invoices.html">Invoices</a>.</p>`)}` + (rows ? dataTable({ headers: ['DOCUMENT', 'CLIENT', 'TYPE', 'CHANGED', 'STATUS', ''], rows, placeholder: 'Search documents…', status: r => r.status, search: r => [docNo(r), r.title, r.clients?.name, DOCS[r.kind]?.name].join(' '), empty: 'No saved documents yet. Pick one above to start.',
    row: r => `<tr><td><a class="name-cell" href="documents.html?id=${r.id}">${h(r.title)}</a><div class="sub-cell">${docNo(r)} ${bizTag(r)}</div></td><td>${h(r.clients?.name || '—')}</td><td>${h(DOCS[r.kind]?.name || r.kind)}</td><td>${date(r.updated_at)}</td><td>${badge(r.status)}</td><td class="row-actions">${DOCS[r.kind] ? `<a class="button" href="documents.html?new=${r.kind}&from=${r.id}">Copy</a>` : ''}<button class="button danger" data-action="delete-document" data-id="${r.id}">Delete</button></td></tr>` }) : ''));
}
/** What a document can be filled with: the client, the project, the newest quotation and invoice, and earlier documents. */
async function documentContext(clientId, projectId, brandId, selfId) {
  const own = r => { r = r.eq('client_id', clientId); if (projectId) r = r.eq('project_id', projectId); else if (state.multi) r = r.eq('brand_id', brandId); return newest(r).limit(1); };
  const [client, project, quotes, invoices, docs] = await Promise.all([
    clientId ? one('clients', '*', clientId) : null, projectId ? one('projects', '*', projectId) : null,
    clientId ? q('quotations', '*', r => own(r.neq('status', 'Declined'))) : [], clientId ? q('invoices', '*', r => own(r.neq('status', 'Void'))) : [],
    safeQ('documents', 'id,doc_number,brand_id,client_id,project_id,kind,data', r => newest(r.eq('brand_id', brandId)).limit(200))]);
  const quote = quotes[0] ? { ...quotes[0], items: await lineItems('quotation', quotes[0].id) } : null;
  const others = docs.filter(d => d.id !== selfId), mine = others.filter(d => clientId && d.client_id === clientId);
  const find = (list, k) => list.find(d => d.data?.[k])?.data[k] || '';
  return { client, project, quote, quoteNo: quote ? qNo(quote) : '', invoiceNo: invoices[0] ? invNo(invoices[0]) : '', biz: bizOf({ brand_id: brandId }),
    ref: kind => docNo(mine.find(d => d.kind === kind && (!projectId || !d.project_id || d.project_id === projectId)) || {}),       // number of the client's newest document of that kind
    recall: (k, ofClient) => find(ofClient ? mine : others, k), info: k => find(mine.filter(d => d.kind === 'info'), k) };
}
async function documentForm() {
  const id = params.get('id'), from = params.get('from');
  const saved = id || from ? await one('documents', '*', id || from) : null;
  if ((id || from) && (!saved || !DOCS[saved.kind])) { content(`<div class="panel empty">Document not found. ${back('documents.html', 'Back to documents')}</div>`); return; }
  const kind = saved ? saved.kind : params.get('new'), T = DOCS[kind];
  if (id) follow(saved);
  const [clients, projects] = await Promise.all([q('clients', 'id,name,archived_at', r => r.order('name')), q('projects', `id,title,client_id,status${state.multi ? ',brand_id' : ''}`, newest)]);
  const doc = { id: id || null, client_id: saved?.client_id || params.get('client') || '', project_id: saved?.project_id || params.get('project') || '', brand_id: saved?.brand_id || (state.active.id === 'all' ? mainBrand().id : state.active.id), status: id ? saved.status : 'Draft', title: saved ? saved.title : T.name, kind, doc_number: id ? saved.doc_number : null };
  const startProject = projects.find(p => p.id === doc.project_id);
  if (startProject) { doc.client_id = startProject.client_id; if (state.multi) doc.brand_id = startProject.brand_id; } else doc.project_id = '';
  if (!clients.some(c => c.id === doc.client_id)) doc.client_id = '';
  // What the person typed is never replaced. A saved or copied document keeps its text too, but choosing another client
  // or business refreshes the names, addresses and prices, so one client's details never end up on another's document.
  const touched = new Set(saved && kind !== 'info' ? fieldsOf(kind).filter(f => typeof f.value !== 'function' || f.type === 'clause').map(f => f.k) : []);
  let ctx = await documentContext(doc.client_id, doc.project_id, doc.brand_id, id), data = saved ? { ...prefill(kind, ctx), ...saved.data } : prefill(kind, ctx);
  if (from) doc.title = `${saved.title} (copy)`.slice(0, 160);

  setHead(id ? doc.title : `New ${T.name.toLowerCase()}`, id ? `${docNo(saved)} · ${T.name}` : T.about);
  setAction(back('documents.html', 'Documents') + (id ? `<a class="button" href="documents.html?new=${kind}&from=${id}">Copy</a><button class="button danger" data-action="delete-document" data-id="${id}">Delete</button>` : ''));
  const lab = l => h(l.replace('{cur}', cur())), calcText = f => { const n = f.calc(data); return n === null ? '—' : money(n); };
  const control = f => {
    const v = data[f.k], at = `data-k="${f.k}"`, wide = f.w === 6 ? 'class="wide"' : '';
    if (f.type === 'sign') return '';
    if (f.type === 'table') return `<div class="wide doc-table" data-table="${f.k}"></div>`;
    if (f.type === 'calc') return `<div class="kv"><span>${lab(f.label)}</span><b data-calc="${f.k}">${calcText(f)}</b></div>`;
    if (f.type === 'choice') return `<fieldset class="wide doc-choice"><legend>${lab(f.label)}</legend>${f.options.map(o => `<label class="check"><input type="checkbox" data-choice="${f.k}" value="${h(o)}" ${(v || []).includes(o) ? 'checked' : ''}> ${h(o)}</label>`).join('')}</fieldset>`;
    if (['box', 'clause'].includes(f.type)) return `<label ${f.type === 'clause' ? 'class="wide"' : wide}>${lab(f.label || f.screen)}<textarea class="field" ${at} rows="${Math.min(12, Math.max(2, String(v || '').split('\n').reduce((n, l) => n + Math.ceil((l.length || 1) / (f.w === 6 ? 120 : 55)), 0)))}" maxlength="6000">${h(v)}</textarea></label>`;
    return `<label ${wide}>${lab(f.label)}<input class="field" ${at} type="${{ money: 'number', number: 'number', date: 'date' }[f.type] || 'text'}" ${['money', 'number'].includes(f.type) ? 'step="any" min="0"' : ''} value="${h(v)}" maxlength="300"></label>`;
  };
  const cell = (f, c, r, i) => {
    const at = `class="field" data-table-k="${f.k}" data-row="${i}" data-col="${c.k}" aria-label="${lab(c.label)}, row ${i + 1}"`, v = r[c.k] ?? '';
    if (c.type === 'text' && c.w >= 3) return `<textarea ${at} rows="1" maxlength="4000">${h(v)}</textarea>`;
    return `<input ${at} type="${c.type === 'money' ? 'number' : 'text'}" ${c.type === 'money' ? 'step="any"' : ''} value="${h(v)}" maxlength="400">`;
  };
  const paintTable = f => {
    const box = $(`[data-table="${f.k}"]`), rows = data[f.k] ||= [], grid = `style="--cols:${f.cols.map(c => `minmax(0,${c.w}fr)`).join(' ')} 38px"`;
    box.innerHTML = `<div class="doc-row doc-head" ${grid} aria-hidden="true">${f.cols.map(c => `<span>${lab(c.label)}</span>`).join('')}<span></span></div>${rows.map((r, i) => `<div class="doc-row" ${grid}>${f.cols.map(c => `<div class="doc-cell"><span aria-hidden="true">${lab(c.label)}</span>${cell(f, c, r, i)}</div>`).join('')}<button type="button" class="icon-btn" data-remove-row="${f.k}" data-row="${i}" title="Remove row" aria-label="Remove row ${i + 1}">✕</button></div>`).join('')}<button type="button" class="button add-line" data-add-row="${f.k}">＋ Add row</button>${f.hint ? `<small class="hint">${h(f.hint)}</small>` : ''}`;
  };
  const paintCalc = () => fieldsOf(kind).filter(f => f.calc).forEach(f => { form.querySelector(`[data-calc="${f.k}"]`).textContent = calcText(f); });
  const projectOptions = () => `<option value="">No project linked</option>${projects.filter(p => p.client_id === doc.client_id && (p.status !== 'Cancelled' || p.id === doc.project_id)).map(p => `<option value="${p.id}" ${p.id === doc.project_id ? 'selected' : ''}>${h(p.title)}</option>`).join('')}`;
  const body = () => T.sections.map(s => panel(h(s.h), s.h === 'Signatures' ? 'The PDF has empty lines for signing by hand.' : '', `<div class="form-grid">${s.fields.map(control).join('')}</div>`)).join('');
  content(`<form id="doc-form" class="doc-form" novalidate>${T.note ? `<div class="banner">${h(T.note)}</div>` : ''}${panel('Who it is for', '', `<div class="form-grid"><label class="wide">Document name<input class="field" name="title" maxlength="160" required value="${h(doc.title)}"></label><label>Client<span class="inline-row"><select class="field" name="client_id"><option value="">No client (blank copy)</option>${clients.filter(c => !c.archived_at || c.id === doc.client_id).map(c => `<option value="${c.id}" ${c.id === doc.client_id ? 'selected' : ''}>${h(c.name)}</option>`).join('')}</select><button type="button" class="button" data-new-client>New</button></span></label><label>Project<select class="field" name="project_id">${projectOptions()}</select></label>${several() ? `<label>From<select class="field" name="brand_id">${state.brands.filter(b => !b.archived_at || b.id === doc.brand_id).map(b => `<option value="${b.id}" ${b.id === doc.brand_id ? 'selected' : ''}>${h(b.name)}</option>`).join('')}</select><small class="hint">A project decides the business by itself.</small></label>` : ''}<label>Status<select class="field" name="status">${options(DOC_STATUSES, doc.status)}</select></label></div>`)}<div id="doc-body">${body()}</div><p class="sub-cell">Anything you leave empty is printed as a line to write on.</p><div class="form-error" role="alert"></div><div class="modal-actions sticky"><button type="button" class="button" data-doc-pdf>Download PDF</button><button type="submit" class="button primary">Save</button></div></form>`);
  const form = $('#doc-form'), err = form.querySelector('.form-error'), tables = fieldsOf(kind).filter(f => f.type === 'table');
  const paintBody = () => { $('#doc-body').innerHTML = body(); tables.forEach(paintTable); };
  tables.forEach(paintTable); wireNewClient(form, form.elements.client_id);
  const lockBrand = () => { if (form.elements.brand_id) { form.elements.brand_id.value = doc.brand_id; form.elements.brand_id.disabled = !!doc.project_id; } };
  lockBrand();
  const dirty = () => { form.dataset.dirty = '1'; };
  const refill = () => { data = prefill(kind, ctx, data, touched); paintBody(); };
  let turn = 0;
  const reload = async (fill = true) => {
    const mine = ++turn, next = await documentContext(doc.client_id, doc.project_id, doc.brand_id, id); if (mine !== turn) return;
    ctx = next; if (fill) { refill(); if (saved) toast('Details updated. Please check the document.'); }
  };
  form.addEventListener('input', e => {
    const t = e.target, d = t.dataset; dirty(); err.textContent = '';
    if (t.name === 'title') doc.title = t.value;
    if (d.k) { data[d.k] = t.value; touched.add(d.k); }
    if (d.choice) { data[d.choice] = [...form.querySelectorAll(`[data-choice="${d.choice}"]:checked`)].map(x => x.value); touched.add(d.choice); }
    if (d.tableK) { data[d.tableK][d.row][d.col] = t.value; touched.add(d.tableK); }
    paintCalc();
  });
  form.addEventListener('change', guard(async e => {
    const t = e.target;
    if (t.name === 'status') doc.status = t.value;
    if (t.name === 'client_id') {
      doc.client_id = t.value;
      if (t.value && !clients.some(c => c.id === t.value)) clients.push({ id: t.value, name: t.selectedOptions[0].textContent });
      doc.project_id = ''; form.elements.project_id.innerHTML = projectOptions(); lockBrand(); await reload();
    }
    if (t.name === 'project_id') { const was = doc.brand_id; doc.project_id = t.value; const p = projects.find(x => x.id === t.value); if (p && state.multi) doc.brand_id = p.brand_id; lockBrand(); await reload(!saved || doc.brand_id !== was); }
    if (t.name === 'brand_id') { doc.brand_id = t.value; await reload(); }
  }));
  form.addEventListener('click', e => {
    const add = e.target.closest('[data-add-row]'), rm = e.target.closest('[data-remove-row]'); if (!add && !rm) return;
    const k = add ? add.dataset.addRow : rm.dataset.removeRow, f = tables.find(x => x.k === k), blank = Object.fromEntries(f.cols.map(c => [c.k, '']));
    if (add) data[k].push(blank); else data[k].splice(Number(rm.dataset.row), 1);
    touched.add(k); dirty(); paintTable(f); paintCalc();
    (add ? [...form.querySelectorAll(`[data-table-k="${k}"][data-row="${data[k].length - 1}"]`)][0] : form.querySelector(`[data-add-row="${k}"]`))?.focus();
  });
  form.querySelector('[data-doc-pdf]').addEventListener('click', async e => {
    const btn = e.currentTarget; err.textContent = ''; btn.disabled = true; toast('Preparing PDF…');
    try {
      const out = { doc: printable(kind, data, cur()), heading: doc.title.trim() || T.name, number: docNo(doc), biz: bizOf(doc), client: ctx.client };
      if (unprintable(out)) throw new Error('The PDF can only print Latin letters. Please write the Sinhala, Tamil or other special characters in English letters, then try again.');
      await downloadDocument(out);
    } catch (ex) { err.textContent = ex.message; err.scrollIntoView({ block: 'center' }); } finally { btn.disabled = false; }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = ''; const save = form.querySelector('[type=submit]');
    try {
      if (!doc.title.trim()) { form.elements.title.focus(); throw new Error('Give the document a name.'); }
      save.disabled = true; save.textContent = 'Saving…';
      const row = { client_id: doc.client_id || null, project_id: doc.project_id || null, brand_id: doc.brand_id, title: doc.title.trim(), status: doc.status, data, ...(doc.id ? {} : { kind, created_by: state.user.id }) }, t = supabase.from('documents');
      const { data: out, error } = await (doc.id ? t.update(row).eq('id', doc.id) : t.insert(row)).select('id').single();
      if (error) throw docsMissing(error) ? new Error('Run supabase/documents.sql in the Supabase SQL Editor to save documents. You can still download the PDF.') : error;
      delete form.dataset.dirty; toast('Saved');
      if (doc.id) setHead(row.title);
      else { ['new', 'from', 'client', 'project'].forEach(k => params.delete(k)); params.set('id', out.id); history.replaceState(null, '', `documents.html?id=${out.id}`); await refresh(); }
    } catch (ex) { err.textContent = ex.message; err.scrollIntoView({ block: 'center' }); }
    finally { save.disabled = false; save.textContent = 'Save'; }
  });
}
ACTIONS['delete-document'] = async el => {
  if (!await ask({ title: 'Delete this document?', text: 'This cannot be undone. PDFs you already downloaded are not affected.', yes: 'Delete', danger: true })) return;
  must(await supabase.from('documents').delete().eq('id', el.dataset.id));
  const form = $('#doc-form'); if (form) { delete form.dataset.dirty; location.href = 'documents.html'; return; }
  toast('Document deleted'); await refresh();
};

/* ---------- businesses ---------- */
const PDF_FONT_NOTE = 'Manrope and DM Sans are screen only; PDFs use Helvetica for them.';
const missingOf = b => [!b.logo && 'logo', !b.phone && !b.email && 'phone or email', !b.address && 'address', !b.bank_details && 'bank details'].filter(Boolean);
const lookPreview = b => `<div class="look" style="${h(cssVars({ ...tokens(b), ...fontVars(b) }))}"><div class="look-side">${logoHTML(b, isDark(palette(b).sidebar))}<i class="on"></i><i></i><i></i></div><div class="look-main"><b>${h(b.name || 'Business name')}</b><em>${h(b.tagline || '')}</em><p>Quiet text looks like this.</p><span class="look-btn">Main button</span><div class="look-doc" style="background:${palette(b).document};color:${onColor(palette(b).document)}">INVOICE<span>${h(b.invoice_prefix || 'INV')}-0001</span></div></div></div>`;
async function businessesView() {
  if (!state.multi) { setAction(''); content('<div class="panel empty">Run <code>supabase/brands.sql</code> in the Supabase SQL Editor to add and edit businesses.</div>'); return; }
  if (params.has('id') || params.has('new')) return businessForm();
  setAction('<a class="button primary" href="businesses.html?new=1">＋ New business</a>');
  const card = b => {
    const miss = missingOf(b), site = new URL('../', location.href).href;
    return `<section class="panel biz-card">${lookPreview(b)}<div class="biz-info"><h2>${h(b.name)} ${b.is_default ? '<span class="badge blue">Main</span>' : ''}${b.archived_at ? '<span class="badge">Archived</span>' : ''}${b.id === state.active.id ? '<span class="badge green">In use now</span>' : ''}</h2><p class="desc">${h([b.tagline, b.descriptor].filter(Boolean).join(' · ') || 'No tagline yet')}</p>${!b.archived_at && miss.length ? `<p class="missing">${icon('alert')} Missing on documents: ${miss.join(', ')}</p>` : ''}<div class="head-actions"><a class="button" href="businesses.html?id=${b.id}">Edit</a>${b.archived_at ? `<button class="button" data-action="archive-brand" data-id="${b.id}" data-on="false">Restore</button>` : `${b.id === state.active.id ? '' : `<button class="button primary" data-action="switch-brand" data-id="${b.id}">Switch to this</button>`}<button class="button" data-action="copy" data-text="${h(`${site}client-login.html?brand=${b.slug}`)}">Copy client sign-in link</button><button class="button" data-action="copy" data-text="${h(`${site}enquiry.html?brand=${b.slug}`)}">Copy enquiry form link</button>${b.is_default ? '' : `<button class="button" data-action="default-brand" data-id="${b.id}">Make main</button><button class="button danger" data-action="archive-brand" data-id="${b.id}" data-on="true">Archive</button>`}`}</div></div></section>`;
  };
  content(state.brands.slice().sort((a, b) => !!a.archived_at - !!b.archived_at).map(card).join('') + '<p class="sub-cell">The main business is used when nothing else is chosen, for example for records made in the phone app.</p>');
}
let draft = null;
function businessForm() {
  const found = state.brands.find(b => b.id === params.get('id'));
  if (params.has('id') && !found) { content(`<div class="panel empty">Business not found. ${back('businesses.html', 'Back to businesses')}</div>`); return; }
  const b = draft = found ? structuredClone(found) : { name: '', invoice_prefix: '', payment_terms: 'Due within 14 days', thanks: 'Thank you for your business.', colors: {}, fonts: {} };
  setHead(found ? b.name : 'New business', found ? 'Changes apply everywhere this business is used, including older documents.' : 'You can change all of this later.');
  setAction(back('businesses.html', 'Businesses'));
  const f = (name, label, extra = '', type = 'text') => `<label>${label}<input class="field" name="${name}" type="${type}" value="${h(b[name])}" ${extra}></label>`;
  const area = (name, label, ph = '') => `<label class="wide">${label}<textarea class="field" name="${name}" placeholder="${h(ph)}">${h(b[name])}</textarea></label>`;
  const pic = (name, label, note) => `<div class="pic"><b>${label}</b><div class="pic-row" data-pic="${name}"></div><div class="head-actions"><label class="button">Choose image<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-image="${name}"></label><button type="button" class="button" data-clear-image="${name}">Remove</button></div><small class="hint">${note}</small></div>`;
  const c = palette(b), fo = fontsOf(b);
  content(`<form id="biz-form" class="biz-form" novalidate><div>${panel('Identity', '', `<div class="form-grid">${f('name', 'Business name', 'required maxlength="80"')}${f('invoice_prefix', 'Invoice prefix', 'required maxlength="6" placeholder="TAN" style="text-transform:uppercase"')}${f('tagline', 'Tagline (optional)', 'maxlength="120"')}${f('descriptor', 'Descriptor (optional)', 'maxlength="120"')}</div><small class="hint">Invoices are numbered like <b data-prefix></b>. Numbers are shared by all your businesses, so no two invoices ever have the same one.</small>`)}
    ${panel('Logo', '', `<div class="pics">${pic('logo', 'Logo', 'Empty edges are trimmed. An all-white or all-black logo gets a matching version for light and dark backgrounds.')}${pic('mark', 'Symbol', 'Small square mark for the business menu and browser tab.')}</div>`)}
    ${panel('Colours', '', `<div class="colors">${COLOR_FIELDS.map(([k, l, note]) => `<label>${l}<span class="inline-row"><input type="color" data-color="${k}" value="${c[k]}" aria-label="${l} picker"><input class="field" data-hex="${k}" value="${c[k].toUpperCase()}" maxlength="7" aria-label="${l} code"></span><small class="hint">${note}</small></label>`).join('')}</div><p class="missing hidden" id="contrast-note"></p>`)}
    ${panel('Fonts', '', `<div class="form-grid three">${[['heading', 'Headings'], ['body', 'Text'], ['accent', 'Tagline']].map(([k, l]) => `<label>${l}<select class="field" data-font="${k}">${options(Object.keys(FONTS), fo[k])}</select></label>`).join('')}</div><small class="hint">${PDF_FONT_NOTE}</small>`)}
    ${panel('Contact and payment', 'Printed on this business’s quotations and invoices.', `<div class="form-grid">${f('phone', 'Phone', '', 'tel')}${f('email', 'Email', '', 'email')}${area('address', 'Address')}${area('bank_details', 'Bank details', 'Account name: …\nBank: …\nBranch: …\nAccount no.: …')}${f('tax_rate', 'Default tax (%)', 'min="0" step=".01"', 'number')}<label>Default payment terms<input class="field" name="payment_terms" list="terms-list" value="${h(b.payment_terms)}"></label>${termsDatalist()}<label class="wide">Online payment link (optional)<input class="field" name="payment_link" type="url" placeholder="https://" maxlength="500" value="${h(b.payment_link)}"></label></div>`)}
    ${panel('Signature and closing line', 'At the bottom of the PDF. Leave the signature empty to sign by hand.', `<div class="form-grid">${f('signatory_name', 'Signed by', 'maxlength="80"')}${f('signatory_title', 'Job title', 'maxlength="160"')}<label class="wide">Closing line<input class="field" name="thanks" maxlength="160" value="${h(b.thanks)}"></label></div>${pic('signature', 'Signature', 'A photo or scan on white paper works.')}`)}
    <div class="form-error" role="alert"></div><div class="modal-actions sticky"><a class="button" href="businesses.html">Cancel</a><button class="button primary" type="submit">${found ? 'Save changes' : 'Create business'}</button></div></div><aside class="biz-preview">${panel('Preview', '', '<div id="look"></div>')}</aside></form>`);
  const form = $('#biz-form'), err = form.querySelector('.form-error');
  let fontLink = null;
  const paint = () => {
    ['name', 'tagline', 'descriptor', 'invoice_prefix'].forEach(k => { b[k] = form.elements[k].value; });
    $('#look').innerHTML = lookPreview({ ...b, invoice_prefix: b.invoice_prefix.toUpperCase() });
    form.querySelector('[data-prefix]').textContent = `${(b.invoice_prefix || 'INV').toUpperCase()}-0012`;
    const onDark = p => `<span class="pic-dark">${p}</span>`, img = p => p ? `<img src="${h(asset(p))}" alt="">` : '<i>None</i>';
    form.querySelector('[data-pic=logo]').innerHTML = `<span>${img(b.logo)}</span>${onDark(img(b.logo_dark || b.logo))}`;
    form.querySelector('[data-pic=mark]').innerHTML = `<span>${img(b.mark)}</span>${onDark(img(b.mark_dark || b.mark))}`;
    form.querySelector('[data-pic=signature]').innerHTML = `<span>${img(b.signature)}</span>`;
    const p = palette(b), weak = [['Text', p.text, 7], ['Quiet text', p.muted, 4.5]].filter(([, col, min]) => contrast(col, p.background) < min).map(x => x[0]), note = $('#contrast-note');
    note.classList.toggle('hidden', !weak.length); note.textContent = weak.length ? `${weak.join(' and ')} is hard to read on this page background, so the site darkens it a little.` : '';
  };
  const loadFonts = () => { fontLink?.remove(); fontLink = document.createElement('link'); fontLink.rel = 'stylesheet'; fontLink.href = fontsHref(b); document.head.append(fontLink); };
  form.addEventListener('input', e => {
    const d = e.target.dataset; form.dataset.dirty = '1';
    if (d.color) { b.colors = { ...palette(b), [d.color]: e.target.value }; form.querySelector(`[data-hex=${d.color}]`).value = e.target.value.toUpperCase(); }
    if (d.hex) { let v = e.target.value.trim(); if (v && v[0] !== '#') v = `#${v}`; e.target.setCustomValidity(isHex(v) ? '' : 'Use a code like #0B0B0B'); if (!isHex(v)) return; b.colors = { ...palette(b), [d.hex]: v }; form.querySelector(`[data-color=${d.hex}]`).value = v.toLowerCase(); }
    if (d.font) { b.fonts = { ...fontsOf(b), [d.font]: e.target.value }; loadFonts(); }
    if (!d.image) paint();
  });
  form.addEventListener('change', guard(async e => {
    const k = e.target.dataset.image, file = e.target.files?.[0]; if (!k || !file) return; e.target.value = '';
    const pics = await prepareImage(file, { ink: palette(b).text, square: k === 'mark', max: k === 'mark' ? 256 : 900, whiteOut: k === 'signature' });
    b[k] = pics.light; if (k !== 'signature') b[`${k}_dark`] = pics.dark; paint();
  }));
  form.addEventListener('click', e => { const k = e.target.dataset.clearImage; if (!k) return; b[k] = null; if (k !== 'signature') b[`${k}_dark`] = null; form.dataset.dirty = '1'; paint(); });
  form.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = ''; const save = form.querySelector('[type=submit]'), label = save.textContent;
    try {
      const v = Object.fromEntries(['name', 'tagline', 'descriptor', 'phone', 'email', 'address', 'bank_details', 'payment_terms', 'payment_link', 'signatory_name', 'signatory_title', 'thanks'].map(k => [k, form.elements[k].value.trim() || null]));
      v.invoice_prefix = form.elements.invoice_prefix.value.trim().toUpperCase(); v.tax_rate = Number(form.elements.tax_rate.value || 0);
      if (!v.name) throw new Error('Enter the business name.');
      if (!/^[A-Z0-9]{2,6}$/.test(v.invoice_prefix)) throw new Error('The invoice prefix needs 2 to 6 letters or numbers, for example TAN.');
      if (state.brands.some(x => x.id !== b.id && x.invoice_prefix === v.invoice_prefix)) throw new Error('Another business already uses that invoice prefix.');
      if (v.email && !form.elements.email.checkValidity()) throw new Error('Check the email address.');
      if (v.payment_link && !isHttps(v.payment_link)) throw new Error('The payment link must start with https://');
      const badHex = [...form.querySelectorAll('[data-hex]')].find(x => !x.checkValidity()); if (badHex) { badHex.focus(); throw new Error('Colour codes look like #0B0B0B.'); }
      Object.assign(v, { colors: palette(b), fonts: fontsOf(b) }, Object.fromEntries(['logo', 'logo_dark', 'mark', 'mark_dark', 'signature'].map(k => [k, b[k] || null])));
      save.disabled = true; save.textContent = 'Saving…';
      if (!found) { const base = v.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'business'; let slug = base; for (let n = 2; state.brands.some(x => x.slug === slug); n++) slug = `${base}-${n}`; v.slug = slug; }
      must(found ? await supabase.from('brands').update(v).eq('id', b.id) : await supabase.from('brands').insert(v));
      forgetBrands(); delete form.dataset.dirty; location.href = 'businesses.html';
    } catch (ex) { err.textContent = ex.message; err.scrollIntoView({ block: 'center' }); save.disabled = false; save.textContent = label; }
  });
  paint(); loadFonts();
}
addEventListener('beforeunload', e => { if (document.querySelector('form[data-dirty]')) e.preventDefault(); });
/** Trims, shrinks and, for one-colour artwork, makes a version for light and one for dark backgrounds. Always PNG, so PDFs can use it. */
async function prepareImage(file, { ink, square, max, whiteOut }) {
  if (file.size > 8 * 1024 * 1024) throw new Error('That image is larger than 8 MB.');
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); } catch (_) { throw new Error('That file could not be read as an image. Try a PNG or JPG.'); } finally { URL.revokeObjectURL(url); }
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth || 800, img.naturalHeight || 800)), w = Math.max(1, Math.round((img.naturalWidth || 800) * k)), hh = Math.max(1, Math.round((img.naturalHeight || 800) * k));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, hh);
  const px = g.getImageData(0, 0, w, hh), d = px.data; let x0 = w, y0 = hh, x1 = -1, y1 = -1, solid = 0, clear = 0, light = 0, dark = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (whiteOut) { const lo = Math.min(d[i], d[i + 1], d[i + 2]); if (lo > 225) d[i + 3] = 0; }
    if (d[i + 3] < 28) { d[i + 3] = 0; clear++; continue; }
    const p = i / 4, x = p % w, y = (p / w) | 0, hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]);
    solid++; if (lo > 215) light++; else if (hi < 60) dark++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error('That image is empty.');
  g.putImageData(px, 0, 0);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, one = clear > (solid + clear) * .05 && !whiteOut ? (light > solid * .9 ? 'light' : dark > solid * .9 ? 'dark' : '') : '';
  const render = tint => {
    let limit = max, out;
    do {
      const s = Math.min(1, limit / Math.max(cw, ch)), dw = Math.max(1, Math.round(cw * s)), dh = Math.max(1, Math.round(ch * s)), side = Math.round(Math.max(dw, dh) * 1.24);
      const c2 = document.createElement('canvas'); c2.width = square ? side : dw; c2.height = square ? side : dh; const g2 = c2.getContext('2d'); g2.imageSmoothingQuality = 'high';
      g2.drawImage(cv, x0, y0, cw, ch, (c2.width - dw) / 2, (c2.height - dh) / 2, dw, dh);
      if (tint) { g2.globalCompositeOperation = 'source-in'; g2.fillStyle = tint; g2.fillRect(0, 0, c2.width, c2.height); }
      out = c2.toDataURL('image/png'); limit = Math.round(limit * .7);
    } while (out.length > 300000 && limit > 80);
    return out;
  };
  const same = render(null);
  return one === 'light' ? { light: render(isDark(ink) ? ink : '#0B0B0B'), dark: same } : one === 'dark' ? { light: same, dark: render('#FFFFFF') } : { light: same, dark: same };
}
const reloadBrands = async () => { state.brands = await q('brands', '*', r => r.order('is_default', { ascending: false }).order('created_at')); cacheBrands(state.brands); setActive(state.active.id === 'all' ? ALL : liveBrands().find(b => b.id === state.active.id) || mainBrand()); await refresh(); };
Object.assign(ACTIONS, {
  async copy(el) { try { await navigator.clipboard.writeText(el.dataset.text); toast('Link copied'); } catch (_) { await ask({ title: 'Copy this link', input: 'Link', value: el.dataset.text, yes: 'Done' }); } },
  async 'default-brand'(el) { const { error } = await supabase.rpc('set_default_brand', { p_brand: el.dataset.id }); if (error) throw error; toast('Main business changed'); await reloadBrands(); },
  async 'archive-brand'(el) {
    const on = el.dataset.on === 'true';
    if (on && !await ask({ title: 'Archive this business?', text: 'It leaves the menu and pickers. Its projects, invoices and history are kept, and you can restore it.', yes: 'Archive' })) return;
    must(await supabase.from('brands').update({ archived_at: on ? new Date().toISOString() : null }).eq('id', el.dataset.id)); toast(on ? 'Business archived' : 'Business restored'); await reloadBrands();
  }
});

/* ---------- boot ---------- */
function paintUser() {
  const name = state.profile.full_name || state.user.email;
  $('[data-user-name]').textContent = name;
  $('[data-avatar]').textContent = name.slice(0, 2).toUpperCase();
}
let drawing = null;
async function refresh() {
  const keep = { search: $('#table-search')?.value, filter: $('#table-filter')?.value }, y = scrollY, mine = drawing = {};
  try { await view.render(); }
  catch (error) {
    if (mine !== drawing) return;
    const setup = /schema cache|does not exist|could not find/i.test(error.message || '');
    content(`<div class="panel"><p class="form-error">${h(error.message)}</p><p class="desc">${setup ? 'The database is missing an update. Run the files in the supabase folder in the order listed in README.md.' : 'Check your connection and try again.'}</p><button class="button primary" data-action="retry">Try again</button></div>`);
  }
  // Keep the search, filter and scroll position after saving something.
  if (keep.search && $('#table-search')) $('#table-search').value = keep.search;
  if (keep.filter && $('#table-filter')) $('#table-filter').value = keep.filter;
  applyFilter(); if (y) scrollTo(0, y);
}
ACTIONS.retry = () => state.user ? refresh() : location.reload();
async function run() {
  // First paint: the look and menu this browser used last. The database answer follows.
  const cached = cachedBrands();
  if (cached.length) { state.brands = cached; state.active = clientMode ? cached.find(b => b.slug === savedSlug()) || cached[0] : savedActive() === 'all' ? ALL : cached.find(b => b.id === savedActive()) || cached[0]; }
  layout();
  let auth;
  try { auth = await requireUser(clientMode ? 'client' : 'admin'); }
  catch (e) { content(`<div class="panel empty"><p>${h(e.message)}</p><button class="button primary" data-action="retry">Try again</button></div>`); return; }
  if (!auth) return;
  state.user = auth.user; state.profile = auth.profile; state.settings = auth.settings; setCurrency(auth.settings.currency);
  state.multi = !!auth.brands;
  state.brands = auth.brands?.length ? auth.brands : BUILT_IN;
  if (state.multi) cacheBrands(state.brands); else forgetBrands();
  if (clientMode) setActive(state.brands.find(b => b.slug === savedSlug()) || state.brands[0]);
  else {
    const live = liveBrands(), saved = savedActive();
    if (state.multi) setActive(saved === 'all' && live.length > 1 ? ALL : live.find(b => b.id === saved) || mainBrand());
    else { setActive({ ...BUILT_IN[0], name: auth.settings.business_name || BUILT_IN[0].name }); $('#notice').innerHTML = '<div class="banner">One step left to use several businesses: run <code>supabase/brands.sql</code> in the Supabase SQL Editor, then reload this page.</div>'; }
  }
  paintUser(); startIdleTimer();
  await refresh();
  refreshBell().catch(() => {}); setInterval(() => { if (!document.hidden) refreshBell().catch(() => {}); }, 60000);
  if (/messages$/.test(page)) setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) refresh(); }, 30000);
  if (!clientMode) housekeeping();
  mfaBanner();
}
const savedSlug = () => { try { return localStorage.getItem('sd-brand-slug'); } catch (_) { return null; } };
// Overdue statuses and reminders: at most every 10 minutes, and never while you wait for a page.
async function housekeeping() {
  try { if (Date.now() - Number(sessionStorage.getItem('sd-chores') || 0) < 600000) return; sessionStorage.setItem('sd-chores', Date.now()); } catch (_) { /* ignore */ }
  await Promise.allSettled([supabase.rpc('sync_invoice_statuses'), supabase.rpc('generate_reminders')]); refreshBell().catch(() => {});
}
async function mfaBanner() {
  if (clientMode || !['dashboard', 'settings'].includes(page)) return;
  try { const { data } = await supabase.auth.mfa.listFactors(); if (data?.totp?.length) return; } catch (_) { return; }
  $('#notice').insertAdjacentHTML('beforeend', '<div class="banner">Your admin account has no second sign-in step. <a href="../mfa.html">Set up two-step verification</a></div>');
}
// Sign out after 30 minutes without interaction (shared computers, forgotten tabs).
// The clock is shared between tabs, so working in one tab keeps the others signed in.
function startIdleTimer(limit = 30 * 60 * 1000) {
  const KEY = 'sd-last-active'; let last = 0;
  const seen = () => { const n = Date.now(); if (n - last < 5000) return; last = n; try { localStorage.setItem(KEY, n); } catch (_) { /* ignore */ } };
  const idleFor = () => { let shared = 0; try { shared = Number(localStorage.getItem(KEY) || 0); } catch (_) { /* ignore */ } return Date.now() - Math.max(last, shared); };
  const check = async () => { if (idleFor() < limit) return false; await signOut(); location.href = `${clientMode ? '../client-login.html' : '../login.html'}?msg=idle`; return true; };
  seen();
  ['click', 'keydown', 'pointerdown', 'scroll'].forEach(ev => addEventListener(ev, async () => { if (idleFor() < limit) seen(); else await check(); }, { passive: true }));
  addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(check, 30000);
}
run();
