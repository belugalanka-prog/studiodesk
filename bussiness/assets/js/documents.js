// Client documents: what each one contains, what it is filled with, and how it becomes a PDF.
// The page that edits and saves them is documentsView() in app.js; the drawing is downloadDocument() in pdf.js.
// To change the starting text, edit the templates below. Saved documents keep the text they were saved with.

import { lineOff } from './line-discount.js';

export const DOC_STATUSES = ['Draft', 'Sent', 'Approved'];

/* ---------- small helpers ---------- */
const iso = d => d.toLocaleDateString('en-CA');
const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const longDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? new Date(`${v}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : v || '';
const amount = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round = n => Math.round(n * 100) / 100;
const num = v => Number(v) || 0;
const has = v => String(v ?? '').trim() !== '';
const split = s => { const [first, ...rest] = String(s || '').split(/\r?\n/).map(l => l.replace(/^[•\-*]\s+/, '').trim()).filter(Boolean); return [first || '', rest.join(', ')]; };

/* field(key, label, type, width, starting value or c => value, extras)
   width: 2 = a third of the line, 3 = half, 6 = full. "{cur}" in a label becomes the currency.
   types: text, date, number, money → a labelled line, filled in or empty to write on
          box    → the same with several lines        calc → worked out from the other fields, never typed
          sign   → always an empty line, for a pen    choice → tick boxes
          clause → a heading with a paragraph         table → rows; "bare" names the column that comes filled in  */
const field = (k, label, type, w, value = '', extra = {}) => ({ k, label, type, w, value, ...extra });
const col = (k, label, w, type = 'text', extra = {}) => ({ k, label, w, type, ...extra });
const clause = (k, label, value, screen = 'Note') => field(k, label, 'clause', 6, value, { screen });   // screen = its name in the form when it has no printed heading

// The same details appear on several documents, so they are written once here.
const myName = field('my_name', 'Our business name', 'text', 3, c => c.biz.business_name || '');
const myAddress = field('my_address', 'Our address', 'box', 3, c => c.biz.address || '');
const myEmail = field('my_email', 'Our email', 'text', 3, c => c.biz.email || '');
const myReg = field('my_reg', 'Our business registration no.', 'text', 3, c => c.recall('my_reg'));
const myTax = field('my_tax', 'Our VAT no. (if registered)', 'text', 3, c => c.recall('my_tax'));
const clientName = field('cl_name', 'Client name', 'text', 3, c => c.info('cl_name') || c.client?.business_name || c.client?.name || '');
const clientAddress = field('cl_address', 'Client address', 'box', 3, c => c.info('cl_address') || c.client?.address || '');
const clientEmail = field('cl_email', 'Client email', 'text', 3, c => c.client?.email || '');
const clientTax = field('cl_tax', 'Client VAT no. (if registered)', 'text', 3, c => c.recall('cl_tax', true));
const signatures = (extra = []) => ({ h: 'Signatures', fields: [
  field('my_signer', 'For us: name', 'text', 3, c => c.biz.signatory_name || ''), field('cl_signer', 'For the client: name', 'text', 3, c => c.client?.name || ''),
  field('my_sign', 'Signature and date', 'sign', 3), field('cl_sign', 'Signature and date', 'sign', 3), ...extra] });

const advanceShare = c => (/(\d{1,3})\s*%\s*(?:advance|upfront|deposit)/i.exec(c.biz.payment_terms || '') || [, '50'])[1];
const law = c => c.biz.currency === 'LKR' ? 'The law of Sri Lanka applies.' : 'The law of the country where we are registered applies.';
/** Work and prices from the newest quotation, else the project's agreed price. */
const quoteRows = c => c.quote?.items?.length ? c.quote.items.map(i => ({ item: split(i.description)[0], notes: split(i.description)[1], qty: String(num(i.quantity)), amount: String(round(i.quantity * i.unit_price)) }))
  : num(c.project?.agreed_price) > 0 ? [{ item: c.project.title, notes: '', qty: '1', amount: String(num(c.project.agreed_price)) }] : [];
const agreedTotal = c => c.quote ? num(c.quote.total) : num(c.project?.agreed_price);
const revisions = c => String(c.project?.included_revisions ?? 2);

// Totals under a price table. They stay empty on a blank copy.
const sub = d => (d.items || []).some(r => has(r.amount)) ? round(d.items.reduce((n, r) => n + num(r.amount), 0)) : null;
const net = d => { const s = sub(d); return s === null ? null : round(s - num(d.discount)); };
const total = d => { const s = sub(d); return s === null ? null : round((s - num(d.discount)) * (1 + num(d.tax) / 100)); };
// Prices are listed before discounts; the service discounts and the extra discount are taken off together.
const quoteDiscount = c => c.quote ? round((c.quote.items || []).reduce((n, i) => n + lineOff(i), num(c.quote.discount))) : 0;
const advance = d => { const t = total(d); return t === null || !has(d.advance) ? null : round(t * num(d.advance) / 100); };
const totals = [
  field('sub', 'Gross total ({cur})', 'calc', 2, '', { calc: sub }), field('discount', 'Total discount ({cur})', 'money', 2, c => quoteDiscount(c) ? String(quoteDiscount(c)) : ''), field('net', 'Net total ({cur})', 'calc', 2, '', { calc: net }),
  field('tax', 'Tax (%)', 'number', 2, c => String(num(c.quote ? c.quote.tax_rate : c.biz.tax_rate) || '')), field('total', 'Total ({cur})', 'calc', 2, '', { calc: total, strong: true }), field('advance', 'Advance (%)', 'number', 2, advanceShare),
  field('advance_sum', 'Advance ({cur})', 'calc', 2, '', { calc: advance, strong: true }), field('balance', 'Balance after the advance ({cur})', 'calc', 2, '', { calc: d => { const a = advance(d); return a === null ? null : round(total(d) - a); } })
];
const priceTable = (rows, hint) => field('items', 'Prices', 'table', 6, c => { const r = quoteRows(c); return r.length ? r : rows.map(item => ({ item })); }, { bare: 'item', hint, cols: [col('item', 'Service', 5), col('qty', 'Quantity or how often', 2.4), col('amount', 'Amount ({cur})', 2, 'money')] });

const LEGAL = 'This is starting text, not legal advice. Read every part and have a lawyer check it before you rely on it.';

/* ---------- the documents, in the order you normally use them ---------- */
export const DOCS = {
  info: {
    name: 'Client information form', code: 'CI', icon: 'clients', about: 'The client’s details, brand and goals. Print it empty or type the answers in.', sub: 'About your business, your brand and your goals',
    sections: [
      { h: 'Business details', fields: [
        { ...clientName, label: 'Registered business name' }, field('brand', 'Brand name', 'text', 3, c => c.client?.business_name || ''),
        field('industry', 'Type of business', 'text', 3), field('website', 'Website', 'text', 3),
        { ...clientAddress, label: 'Business or billing address' }, field('other', 'Other platforms / Google listing', 'box', 3),
        field('cl_reg', 'Business registration no.', 'text', 3), { ...clientTax, label: 'VAT no. (if registered)', value: '' },
        field('contact', 'Contact person and job title', 'text', 3, c => c.client?.name || ''), field('cl_phone', 'Phone / WhatsApp', 'text', 3, c => c.client?.phone || ''),
        { ...clientEmail, label: 'Email' }, field('handles', 'Instagram and Facebook names', 'text', 3)] },
      { h: 'Brand and audience', fields: [
        field('offer', 'What do you sell, and what makes it different?', 'box', 6), field('customers', 'Your customers: age, interests and places', 'box', 6), field('rivals', 'Competitors, or pages you like', 'text', 6),
        field('style', 'Brand colours and style', 'text', 3), field('language', 'Languages and tone (Sinhala, Tamil, English)', 'text', 3)] },
      { h: 'Goals', fields: [
        field('goals', 'What matters most', 'choice', 6, [], { options: ['More people know us', 'Enquiries', 'Sales', 'Followers', 'Shop visits'] }),
        field('budget', 'Monthly advertising budget ({cur})', 'text', 3), field('target', 'Main target', 'text', 3), field('avoid', 'Offers, limits and topics to avoid', 'text', 6)] },
      { h: 'Approval', fields: [field('approver', 'Who approves the work', 'text', 3), field('cl_sign', 'Signature and date', 'sign', 3)] }
    ]
  },
  proposal: {
    name: 'Quotation / proposal', code: 'PR', icon: 'quote', about: 'The full offer with advance, balance and space to sign.', sub: 'Our offer for creative, media and production services',
    sections: [
      { h: 'Offer details', fields: [
        field('quote_no', 'Quotation no.', 'text', 2, c => c.quoteNo), field('issued', 'Date', 'date', 2, inDays(0)), field('valid', 'Valid until', 'date', 2, c => c.quote?.valid_until && c.quote.valid_until >= inDays(0) ? c.quote.valid_until : inDays(14)),
        { ...clientName, label: 'Prepared for' }, { ...myName, label: 'Prepared by' },
        field('cl_contact', 'Client email / phone', 'text', 3, c => [c.client?.email, c.client?.phone].filter(Boolean).join(' / ')), field('period', 'Project or service period', 'text', 3, c => c.project?.title || '')] },
      { h: 'Package and price', fields: [priceTable(['Social media management', 'Reels and video editing', 'Graphic design', 'Photo and video shoots', 'Meta ads management', 'Other'], 'Filled from the newest quotation for this client or project. Rows without a price or quantity are not printed.'), ...totals] },
      { h: 'Notes', fields: [
        clause('note', '', 'Advertising budgets, travel outside the agreed area, outside costs and extra work are not included unless this offer lists them.'),
        field('pay', 'Payment terms', 'text', 3, c => c.biz.payment_terms || ''), field('start', 'Expected start date', 'date', 3, inDays(7)),
        field('sow', 'Scope of work no.', 'text', 3, c => c.ref('scope')), field('accepted', 'Accepted on', 'sign', 3)] },
      signatures()
    ]
  },
  scope: {
    name: 'Scope of work', code: 'SW', icon: 'tasks', about: 'Exactly what is included each month and what is not.', sub: 'What is included in the package',
    sections: [
      { h: 'Details', fields: [
        { ...clientName, label: 'Client / brand' }, field('agree_ref', 'Agreement or quotation no.', 'text', 3, c => c.ref('agreement') || c.ref('proposal') || c.quoteNo),
        field('from', 'From', 'date', 2, inDays(7)), field('to', 'To', 'date', 2), field('fee', 'Fee ({cur})', 'money', 2, c => agreedTotal(c) ? String(agreedTotal(c)) : '')] },
      { h: 'What we deliver', fields: [field('items', 'What we deliver', 'table', 6, c => { const r = quoteRows(c).map(({ item, qty, notes }) => ({ item, qty, notes })); return r.length ? r : ['Reels / short videos', 'Posts and carousels', 'Stories and holiday posts', 'Photo or video shoots (hours, place)', 'Editing footage you send us', 'Content planning and scripts', 'Posting and replying to comments', 'Meta ads management', 'Monthly report', 'Google Business Profile / LinkedIn'].map(item => ({ item })); },
        { bare: 'item', hint: 'Rows without a quantity or note are not printed, unless you leave them all empty to fill in by hand.', cols: [col('item', 'Work', 4), col('qty', 'Quantity', 2), col('notes', 'Notes / format', 3)] })] },
      { h: 'Platforms and limits', fields: [
        field('platforms', 'Platforms', 'choice', 6, [], { options: ['Instagram', 'Facebook', 'TikTok', 'YouTube', 'LinkedIn', 'Google Business Profile'] }),
        field('revisions', 'Revision rounds per item', 'text', 3, revisions), field('approve', 'Client replies to drafts within', 'text', 3, '3 working days'),
        field('travel', 'Shoot hours and travel', 'text', 3), field('raw', 'Raw footage and source files', 'text', 3, 'Not included unless agreed in writing'),
        field('excluded', 'Not included, extra charges and special conditions', 'box', 6, 'Advertising budget paid to the platforms')] },
      signatures()
    ]
  },
  agreement: {
    name: 'Service agreement', code: 'SA', icon: 'check', about: 'The contract that ties the quotation, scope and terms together.', sub: 'Creative, media and production services', note: LEGAL,
    sections: [
      { h: 'Who is agreeing', fields: [myName, clientName, myAddress, clientAddress, myEmail, clientEmail, myReg, field('cl_reg', 'Client registration / ID no.', 'text', 3, c => c.recall('cl_reg', true)), field('signed_on', 'Signed on', 'sign', 3), field('effective', 'Takes effect on', 'date', 3, inDays(7))] },
      { h: 'Main terms', fields: [
        field('from', 'Service starts', 'date', 2, inDays(7)), field('to', 'Service ends / renews', 'date', 2), field('notice', 'Notice to end (days)', 'text', 2, '30'),
        field('fee', 'Fee ({cur})', 'money', 2, c => agreedTotal(c) ? String(agreedTotal(c)) : ''), field('advance', 'Advance', 'text', 2, c => `${advanceShare(c)}%`), field('pay', 'Payment terms', 'text', 2, c => c.biz.payment_terms || ''),
        field('sow', 'Quotation / scope of work no.', 'text', 3, c => [c.quoteNo || c.ref('proposal'), c.ref('scope')].filter(Boolean).join(' / ')), field('terms_ref', 'Terms and conditions no.', 'text', 3, c => c.ref('terms'))] },
      { h: 'Agreement', fields: [
        clause('what', '', 'We provide the services described in the scope of work, and the client pays the fee shown above. The scope of work and the terms and conditions listed above are part of this agreement. If they say different things, this agreement comes first. A change counts only when both sides accept it in writing.', 'What is agreed'),
        clause('end', '', 'Either side can end this agreement by giving the notice shown above in writing. The client then pays for the work already done and for costs already approved. Money paid in advance for work not yet done is settled under the terms and conditions.', 'Ending it early'),
        clause('law', '', c => `${law(c)} Both sides first try to solve a disagreement by talking. If that does not work, either side can go to a court that has authority. We do not promise a certain result unless we have agreed to it in writing.`, 'Law and disagreements')] },
      signatures([field('witness', 'Witness: name and signature (optional)', 'sign', 3), field('place', 'Place of signing', 'text', 3)])
    ]
  },
  terms: {
    name: 'Terms and conditions', code: 'TC', icon: 'audit', about: 'Your rules on payment, changes, cancelling and ownership.', sub: 'Payment, cancelling, approvals and delivery', note: LEGAL,
    sections: [
      { h: 'Agreed numbers', fields: [
        { ...clientName, label: 'Client / brand' }, field('agree_ref', 'Agreement no.', 'text', 3, c => c.ref('agreement')),
        field('effective', 'Takes effect on', 'date', 2, inDays(7)), field('advance', 'Advance', 'text', 2, c => `${advanceShare(c)}%`), field('pay', 'Payment due', 'text', 2, c => c.biz.payment_terms || ''),
        field('notice', 'Notice to end (days)', 'text', 2, '30'), field('cure', 'Time to fix a serious breach (days)', 'text', 2, '14'), field('revisions', 'Revision rounds per item', 'text', 2, revisions)] },
      { h: 'Terms', fields: [
        clause('t1', '1. Payment and starting work', 'We start when the agreement is signed and the advance has arrived. If a payment is late, we may pause the work after telling the client in writing. Advertising budgets, taxes and approved extras are charged on top unless the quotation includes them.'),
        clause('t2', '2. Cancelling', 'Either side can cancel with the written notice shown above. Either side can also cancel if the other breaks an important term and does not put it right within the time shown above. The client pays for work delivered and for costs already approved. There is no automatic penalty.'),
        clause('t3', '3. Refunds', 'We first use the advance to cover work done and approved costs we cannot get back. We return what is left, or credit it if both sides prefer that, and send a final statement.'),
        clause('t4', '4. Changes and approvals', 'The revision rounds shown above cover changes within the agreed brief. More rounds, new shoots or a bigger scope need a price the client accepts in writing first. Late feedback can move the delivery date.'),
        clause('t5', '5. Results and responsibilities', 'We cannot promise a number of followers, enquiries or sales. The client makes sure that the facts, prices and permissions they give us are correct, and answers in good time. Both sides follow the law and the rules of each platform.'),
        clause('t6', '6. Ownership and privacy', 'After full payment, the client may use the approved final work as described in the scope of work. Raw footage, editable files and licences from others are not included unless we agreed that in writing. Both sides keep private information private.'),
        clause('t7', '7. Accounts and handover', 'The client always owns their accounts. We only use the access the work needs. When we finish, we hand over the agreed files and our access is removed. Neither side may lock the other out of their own accounts.'),
        clause('t8', '8. Disagreements', c => `${law(c)} Both sides first try to settle a disagreement in writing. After that, either side can go to a court that has authority.`)] },
      signatures()
    ]
  },
  nda: {
    name: 'Non-disclosure agreement', code: 'ND', icon: 'clock', about: 'Both sides promise to keep private information private.', sub: 'Keeping each other’s information private', note: LEGAL,
    sections: [
      { h: 'Who and why', fields: [
        myName, clientName, field('effective', 'Takes effect on', 'date', 3, inDays(0)), field('term', 'Lasts for', 'text', 3, '2 years'),
        field('purpose', 'Project or reason for sharing', 'text', 6, c => c.project?.title || ''), field('my_contact', 'Our contact person', 'text', 3, c => c.biz.signatory_name || ''), field('cl_contact', 'Client contact person', 'text', 3, c => c.client?.name || '')] },
      { h: 'What both sides agree', fields: [
        clause('n1', '1. What is private', 'Business plans, customer details, prices, campaign results, logins, unreleased ideas and anything else a sensible person would treat as private, when it is shared for the project above.'),
        clause('n2', '2. How it may be used', 'Only for the project above. It may be shared only with staff and freelancers who need it for the work and who have also promised to keep it private.'),
        clause('n3', '3. What is not covered', 'Information that was already public, already known, worked out independently or properly received from someone else. If the law requires a side to share something, it tells the other side first where that is allowed.'),
        clause('n4', '4. Keeping it safe', 'Each side protects the information with reasonable care and limits who can open it. If it may have leaked, that side tells the other quickly and helps to limit the damage.'),
        clause('n5', '5. Returning it', 'When the project ends, or when asked, each side returns or deletes the information, except copies the law requires and normal backups. The promise lasts for the time shown above, and trade secrets stay protected for as long as they are secret.'),
        clause('n6', '6. Rights', c => `Sharing information does not give the other side ownership or a licence beyond the project. ${law(c)} A side that breaks this agreement can be taken to a court that has authority.`)] },
      signatures()
    ]
  },
  advance: {
    name: 'Advance payment invoice', code: 'AP', icon: 'payments', about: 'Ask for the advance and note when it arrived.', sub: 'Request for an advance and record of payment',
    sections: [
      { h: 'Billing details', fields: [
        field('issued', 'Date', 'date', 2, inDays(0)), field('due', 'Pay by', 'date', 2, inDays(7)), field('period', 'Service period', 'text', 2),
        myName, { ...clientName, label: 'Bill to' }, myAddress, { ...clientAddress, label: 'Billing address' }, myTax, clientTax,
        field('inv_ref', 'Invoice no.', 'text', 3, c => c.invoiceNo), field('quote_ref', 'Quotation or agreement no.', 'text', 3, c => c.quoteNo || c.ref('proposal') || c.ref('agreement'))] },
      { h: 'Amount to pay', fields: [priceTable(['Service package', 'Other agreed charges'], 'This page only prints the request. Keep the real invoice on the Invoices page and record the payment there, so your totals stay right.'), ...totals] },
      { h: 'Payment', fields: [
        field('bank', 'Pay to', 'box', 6, c => c.biz.bank_details || ''),
        field('got', 'Amount received ({cur})', 'money', 3), field('got_on', 'Received on', 'date', 3),
        field('method', 'Paid by', 'choice', 6, [], { options: ['Bank transfer', 'Cash', 'Card', 'Other', 'Not paid yet'] }),
        field('slip', 'Bank reference', 'text', 3), field('balance_due', 'Balance due on', 'date', 3), field('my_sign', 'Issued by: signature', 'sign', 3), field('cl_sign', 'Client signature (optional)', 'sign', 3)] }
    ]
  },
  access: {
    name: 'Social media access form', code: 'AC', icon: 'settings', about: 'Which accounts you can use, and with which role.', sub: 'Safe access to your accounts, without sharing passwords',
    sections: [
      { h: 'Account owner', fields: [
        { ...clientName, label: 'Client / brand' }, field('owner', 'Account owner / admin', 'text', 3, c => c.client?.name || ''),
        field('owner_contact', 'Owner email / phone', 'text', 3, c => [c.client?.email, c.client?.phone].filter(Boolean).join(' / ')), { ...myEmail, label: 'Give access to this email / business ID' }] },
      { h: 'Accounts', fields: [field('accounts', 'Accounts', 'table', 6, ['Instagram professional account', 'Facebook page', 'Meta business portfolio', 'Meta ad account', 'Meta pixel / dataset', 'TikTok', 'YouTube', 'LinkedIn page', 'Google Business Profile'].map(platform => ({ platform })),
        { hint: 'Remove the rows you do not need. Empty cells are printed so the client can write in them.', cols: [col('platform', 'Account', 3), col('handle', 'Name or ID', 3), col('role', 'Role and status', 3)] })] },
      { h: 'Safety and advertising', fields: [
        field('safe', 'Checked', 'choice', 6, [], { options: ['Access by role, not password', 'Two-step login is on', 'Client owns the accounts'] }),
        field('billing', 'Who pays for the ads', 'text', 3), field('ad_budget', 'Approved monthly ad budget ({cur})', 'text', 3), field('granted', 'Access given on', 'date', 3), field('remove', 'Remove access on', 'date', 3),
        clause('rule', '', 'Never write passwords, one-time codes, recovery codes or card numbers on this form. The client stays the owner and main admin of every account. We use only the access agreed here and it ends when our work ends. A change to the ad budget needs the client’s written approval.'),
        field('limits', 'Limits, or access still missing', 'text', 6)] },
      signatures()
    ]
  }
};
export const fieldsOf = kind => DOCS[kind].sections.flatMap(s => s.fields);

/** Starting values. Keys in `touched` were typed by the person and are never replaced. */
export const prefill = (kind, c, keep = {}, touched = new Set()) => Object.fromEntries(fieldsOf(kind).filter(f => !['calc', 'sign'].includes(f.type)).map(f =>
  [f.k, touched.has(f.k) ? keep[f.k] : structuredClone(typeof f.value === 'function' ? f.value(c) : f.value)]));

/* ---------- turning it into something to print ---------- */
// The PDF fonts have no emoji, so they are left out.
const plain = v => String(v ?? '').replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F\u20E3]/gu, '').replace(/→/g, '->').replace(/[ \t]{2,}/g, ' ').trim();
export function printable(kind, data, cur) {
  const T = DOCS[kind], name = l => l.replace('{cur}', cur);
  const show = (type, v) => !has(v) ? '' : type === 'date' ? longDate(v) : type === 'money' && isFinite(v) ? amount(v) : plain(v);
  const sections = T.sections.map(s => ({ h: s.h, blocks: s.fields.flatMap(f => {
    const v = data[f.k], label = name(f.label);
    if (f.type === 'clause') return plain(v) ? [{ t: 'clause', label, text: plain(v) }] : [];
    if (f.type === 'choice') return [{ t: 'choice', label, options: f.options.map(o => [o, (v || []).includes(o)]) }];
    if (f.type === 'table') {
      const rows = (v || []).filter(r => f.cols.some(c => has(r[c.k]))), filled = f.bare ? rows.filter(r => f.cols.some(c => c.k !== f.bare && has(r[c.k]))) : [], print = filled.length ? filled : rows;
      return print.length ? [{ t: 'table', cols: f.cols.map(c => ({ label: name(c.label), w: c.w, right: c.type === 'money' })), body: print.map(r => f.cols.map(c => show(c.type, r[c.k]))) }] : [];
    }
    if (f.type === 'calc') { const n = f.calc(data); return [{ t: 'line', w: f.w, label, strong: f.strong, text: n === null ? '' : amount(n) }]; }
    return [{ t: 'line', w: f.w, label, tall: f.type === 'sign', lines: f.type === 'box' && f.w === 6 ? 2 : 1, text: f.type === 'sign' ? '' : show(f.type, v) }];
  }) }));
  return { title: T.name, sub: T.sub, sections };
}
