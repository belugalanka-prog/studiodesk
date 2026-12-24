import { supabase } from './supabase.js';
import { recordLogin, signOut } from './common.js';
import { brandPublicPage, forgetBrands } from './brands.js';

// An invitation or "forgot password" e-mail lands here already signed in: choose a password first.
let linkType = null;
try { linkType = sessionStorage.getItem('sd-auth-type'); } catch (_) { /* ignore */ }
const linkError = /[#&]error_code=/.test(location.hash);
const branded = brandPublicPage(supabase, { title: location.pathname.endsWith('client-login.html') ? 'Client portal' : 'Sign in' });

const isClient = location.pathname.endsWith('client-login.html');
const role = isClient ? 'client' : 'admin';
const home = isClient ? 'pages/client-dashboard.html' : 'pages/dashboard.html';
const form = document.querySelector('#login-form');
const error = form.querySelector('.form-error');
const button = form.querySelector('button[type=submit]');

// Only these fixed strings can ever be shown from the ?msg= parameter (no reflected text).
const messages = {
  wrongrole: isClient ? 'That account is an admin account. Use the admin sign in.' : 'That account is a client account. Use the client portal sign in.',
  noprofile: 'Your account is not set up yet. Please contact your studio.',
  idle: 'You were signed out after a period of inactivity.'
};
const m = new URLSearchParams(location.search).get('msg');
if (Object.hasOwn(messages, m)) error.textContent = messages[m];

/* ---------- brute-force slow-down (browser side) ----------
   This protects the form and honest users. The real server-side limits are Supabase Auth's
   rate limits + CAPTCHA (see SECURITY.md); an attacker can bypass anything that lives in the browser. */
const LOCK_KEY = `sd-login-guard-${role}`;
const readGuard = () => { try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || { fails: 0, until: 0 }; } catch (_) { return { fails: 0, until: 0 }; } };
const writeGuard = g => { try { localStorage.setItem(LOCK_KEY, JSON.stringify(g)); } catch (_) { /* private mode */ } };
let timer;
function showLock() {
  clearInterval(timer);
  const tick = () => {
    const left = Math.ceil((readGuard().until - Date.now()) / 1000);
    if (left > 0) { button.disabled = true; button.textContent = `Try again in ${left}s`; }
    else { clearInterval(timer); button.disabled = false; button.textContent = 'Sign in'; if (/^Too many/.test(error.textContent)) error.textContent = ''; }
  };
  tick(); if (readGuard().until > Date.now()) timer = setInterval(tick, 1000);
}
function registerFailure() {
  const g = readGuard(); g.fails += 1;
  if (g.fails >= 5) g.until = Date.now() + Math.min(15 * 60, 30 * 2 ** (g.fails - 5)) * 1000;   // 30s, 1m, 2m, … max 15m
  writeGuard(g); showLock();
}
showLock();

/* ---------- optional Cloudflare Turnstile (enable CAPTCHA in Supabase Auth, then set TURNSTILE_SITE_KEY in config.js) ---------- */
let captchaToken = null, widgetId = null;
const cfg = await import('./config.js');
if (cfg.TURNSTILE_SITE_KEY) {
  await new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload = resolve; s.onerror = reject; document.head.append(s); }).catch(() => { error.textContent = 'Could not load the security check. Reload the page.'; });
  const box = document.createElement('div'); form.insertBefore(box, button);
  if (window.turnstile) widgetId = window.turnstile.render(box, { sitekey: cfg.TURNSTILE_SITE_KEY, callback: t => { captchaToken = t; }, 'expired-callback': () => { captchaToken = null; } });
}

async function roleOf(user) {
  const { data } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return data?.role;
}

const { data: { session } } = await supabase.auth.getSession();
if (session && linkType) location.replace(`set-password.html?for=${role}`);
else if (linkError) error.textContent = 'That link has expired or was already used. Use “Forgot your password?” to get a new one.';
else if (session && !m && (await roleOf(session.user)) === role) location.replace(home);

document.querySelector('#forgot').addEventListener('click', async e => {
  const btn = e.target, email = String(form.elements.email.value || '').trim().toLowerCase();
  error.textContent = '';
  if (!form.elements.email.checkValidity() || !email) { error.textContent = 'Type your email above first, then press “Forgot your password?” again.'; form.elements.email.focus(); return; }
  if (cfg.TURNSTILE_SITE_KEY && !captchaToken) { error.textContent = 'Please complete the security check.'; return; }
  btn.disabled = true;
  const { error: sendError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname, ...(captchaToken ? { captchaToken } : {}) });
  // The same answer whether or not the account exists.
  if (sendError?.status === 429) error.textContent = 'Too many requests. Please wait a few minutes.';
  else btn.parentElement.textContent = 'If that email has an account, a link to choose a new password is on its way. Check your spam folder too.';
  btn.disabled = false;
  if (widgetId !== null && window.turnstile) { window.turnstile.reset(widgetId); captchaToken = null; }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  error.textContent = '';
  if (readGuard().until > Date.now()) { showLock(); return; }
  const data = Object.fromEntries(new FormData(form));
  if (data.website) return;                                    // honeypot: bots fill the hidden field
  const email = String(data.email || '').trim().toLowerCase(), password = String(data.password || '');
  if (!email || !password || email.length > 254 || password.length > 128) { error.textContent = 'Enter your email and password.'; return; }
  if (cfg.TURNSTILE_SITE_KEY && !captchaToken) { error.textContent = 'Please complete the security check.'; return; }
  button.disabled = true; button.textContent = 'Signing in…';
  try {
    const { data: res, error: authError } = await supabase.auth.signInWithPassword({ email, password, options: captchaToken ? { captchaToken } : undefined });
    if (authError) {
      if (!authError.status || authError.name === 'AuthRetryableFetchError') throw new Error('No connection. Check your internet and try again.');
      registerFailure();
      // One generic message for every credential problem, so the form can't be used to discover which emails exist.
      throw new Error(authError.status === 429 ? 'Too many attempts. Please wait a few minutes.' : 'Incorrect email or password.');
    }
    const r = await roleOf(res.user);
    if (!r) { await signOut(); throw new Error(messages.noprofile); }
    if (r !== role) { await signOut(); throw new Error(messages.wrongrole); }
    writeGuard({ fails: 0, until: 0 });
    await recordLogin();                                          // new-device alert for admins
    forgetBrands(); await branded;
    location.href = home;
  } catch (e) {
    error.textContent = e.message;
    if (!/^No connection/.test(e.message)) form.elements.password.value = '';
    if (widgetId !== null && window.turnstile) { window.turnstile.reset(widgetId); captchaToken = null; }
    if (readGuard().until > Date.now()) showLock(); else { button.disabled = false; button.textContent = 'Sign in'; }
  }
});
