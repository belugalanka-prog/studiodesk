import { supabase } from './supabase.js';

let currency = 'LKR';
export function setCurrency(c) { if (c && /^[A-Z]{3}$/.test(c)) currency = c; }
export const money = n => {
  const v = Math.round(Number(n || 0) * 100) / 100, cents = Number.isInteger(v) ? 0 : 2;      // show cents only when there are some
  try { return new Intl.NumberFormat('en-LK', { style: 'currency', currency, minimumFractionDigits: cents, maximumFractionDigits: cents }).format(v); }
  catch (_) { return `${currency} ${Number(n || 0).toLocaleString()}`; }
};

export const date = d => {
  if (!d) return '—';
  const x = typeof d === 'string' && d.length === 10 ? new Date(`${d}T00:00:00`) : new Date(d);
  return isNaN(x) ? '—' : x.toLocaleDateString('en-LK', { day: 'numeric', month: 'short', year: 'numeric' });
};

let toastTimer;
export function toast(message) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast hidden'; document.body.append(el); }
  el.setAttribute('role', 'status');
  el.textContent = message;
  el.classList.remove('hidden');
  try { el.popover = 'manual'; el.hidePopover(); el.showPopover(); } catch (_) { /* older browser: shown behind open dialogs */ }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

export function escapeHTML(v = '') {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const signOut = () => supabase.auth.signOut({ scope: 'local' });   // this browser only: the phone app and other devices stay signed in

const offline = e => !!e && (e.name === 'AuthRetryableFetchError' || e.status === 0 || /fetch|network|load failed/i.test(e.message || ''));
/**
 * Checks who is signed in and loads what every page needs, all in one round trip.
 * Throws when the server cannot be reached, so a bad connection never signs anyone out.
 */
export async function requireUser(role) {
  const login = role === 'client' ? '../client-login.html' : '../login.html';
  const go = to => { location.replace(to); return null; };
  const { data: { session }, error: se } = await supabase.auth.getSession();
  if (offline(se)) throw new Error('No connection. Check your internet and try again.');
  if (!session) return go(login);
  const [u, p, s, b, aal] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
    supabase.from('business_settings').select('*').eq('id', true).maybeSingle(),
    supabase.from('brands').select('*').order('is_default', { ascending: false }).order('created_at'),
    role === 'admin' ? supabase.auth.mfa.getAuthenticatorAssuranceLevel().catch(() => ({ data: null })) : { data: null }
  ]);
  if (offline(u.error) || (p.error && u.data?.user)) throw new Error(offline(u.error) || offline(p.error) ? 'No connection. Check your internet and try again.' : p.error.message);
  if (!u.data?.user) { await signOut(); return go(login); }
  if (!p.data) { await signOut(); return go(`${login}?msg=noprofile`); }
  if (p.data.role !== role) { await signOut(); return go(`${login}?msg=wrongrole`); }
  // Admins with an authenticator must enter a code at every sign-in; with "Require MFA" on, one without it sets it up first.
  if (role === 'admin' && aal.data && aal.data.currentLevel !== 'aal2' && (aal.data.nextLevel === 'aal2' || s.data?.enforce_admin_mfa)) return go('../mfa.html');
  return { user: u.data.user, profile: p.data, settings: s.data || {}, brands: b.error ? null : b.data };
}

// A random id kept in this browser. A sign-in from an id the account has never used raises an alert for the admins.
export function deviceId() {
  try {
    let d = localStorage.getItem('sd-device');
    if (!d) { d = crypto.randomUUID(); localStorage.setItem('sd-device', d); }
    return d;
  } catch (_) { return 'unknown'; }
}
export async function recordLogin() {
  try { await Promise.race([supabase.rpc('record_login', { p_device: deviceId() }), new Promise(r => setTimeout(r, 2500))]); } catch (_) { /* optional until features.sql is applied */ }
}

export async function logActivity(action, detail = {}) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) await supabase.from('activity_logs').insert({ actor_id: user.id, action, detail });
  } catch (_) { /* logging must never break the app */ }
}
