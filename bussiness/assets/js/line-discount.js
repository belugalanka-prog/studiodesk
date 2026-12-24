// The discount typed on one service line: "500" takes 500 off the line, "10%" takes 10% off it.
const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** gross = quantity × price. Returns { amount, percent, error }; percent is null for a fixed amount. */
export function readDiscount(typed, gross) {
  const t = String(typed ?? '').replace(/[,\s]/g, '');
  if (!t) return { amount: 0, percent: null, error: '' };
  const m = /^(\d+(?:\.\d*)?|\.\d+)(%?)$/.exec(t);
  if (!m) return { amount: 0, percent: null, error: 'Type a service discount as an amount (500) or a percentage (10%).' };
  const n = r2(m[1]), percent = m[2] ? n : null;
  if (percent > 100) return { amount: 0, percent: null, error: 'A service discount cannot be more than 100%.' };
  const amount = percent === null ? n : r2(gross * percent / 100);
  return { amount, percent, error: amount > r2(gross) ? 'A service discount is larger than the price of that service.' : '' };
}

/* Saved lines (quotation_items / invoice_items). Both columns are missing until supabase/service-discounts.sql has been run. */
export const lineOff = x => Number(x.discount || 0);
export const lineNet = x => x.quantity * x.unit_price - lineOff(x);
export const percentOf = x => x.discount_percent == null ? '' : `${Number(x.discount_percent)}%`;

/**
 * The rows above the tax and the final total: before discounts, what came off, after discounts.
 * gross = all lines before any discount, onLines = the service discounts together, onTotal = the discount on the total.
 * kind: '' | 'part' (one of the two discounts) | 'off' (all discounts together) | 'net'. Without a discount there is only a subtotal.
 */
export function totalRows(gross, onLines, onTotal) {
  const off = r2(Number(onLines) + Number(onTotal));
  if (!off) return [{ label: 'Subtotal', value: gross, kind: '' }];
  return [
    { label: 'Gross total', value: gross, kind: '' },
    ...(Number(onLines) && Number(onTotal) ? [{ label: 'Service discounts', value: onLines, kind: 'part' }, { label: 'Extra discount', value: onTotal, kind: 'part' }] : []),
    { label: 'Total discount', value: off, kind: 'off' },
    { label: 'Net total', value: r2(gross - off), kind: 'net' }
  ];
}
/** The same for a saved quotation or invoice. Its subtotal is what is left after the service discounts. */
export const savedRows = (doc, items) => { const onLines = r2(items.reduce((n, x) => n + lineOff(x), 0)); return totalRows(r2(Number(doc.subtotal) + onLines), onLines, Number(doc.discount)); };
