// Choose a password: after an invitation or reset e-mail, or from Settings / My profile.
import { supabase } from './supabase.js';
import { brandPublicPage } from './brands.js';
brandPublicPage(supabase, { title: 'New password' });

const $ = s => document.querySelector(s), form = $('#pw-form'), error = form.querySelector('.form-error'), button = form.querySelector('button');
const { data: { session } } = await supabase.auth.getSession();
const { data: prof } = session ? await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle() : { data: null };
const client = (prof?.role || new URLSearchParams(location.search).get('for')) === 'client';
const home = client ? 'pages/client-dashboard.html' : 'pages/dashboard.html', login = client ? 'client-login.html' : 'login.html';
if (!session) { $('#pw-title').textContent = 'This link has expired'; $('#pw-sub').textContent = 'Go to the sign-in page and press “Forgot your password?” to get a new one.'; $('#pw-back').href = login; $('#pw-back').textContent = 'Open the sign-in page'; }
else {
  $('#pw-back').href = home; form.elements.email.value = session.user.email;
  // With an authenticator set up, the server only accepts a new password after the 6-digit code.
  const { data: aal } = client ? { data: null } : await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') location.replace('mfa.html?next=password');
  else { form.classList.remove('hidden'); form.elements.password.focus(); }
}
form.addEventListener('submit', async e => {
  e.preventDefault(); error.textContent = '';
  const pw = form.elements.password.value;
  if (pw.length < 10) { error.textContent = 'Use at least 10 characters.'; return; }
  if (pw !== form.elements.again.value) { error.textContent = 'The two passwords are not the same.'; return; }
  button.disabled = true;
  const { error: failed } = await supabase.auth.updateUser({ password: pw });
  if (failed) { button.disabled = false; error.textContent = failed.code === 'same_password' ? 'Choose a password you have not used here before.' : failed.code === 'reauthentication_needed' ? 'For safety, sign out, press “Forgot your password?” on the sign-in page, and use the link in the email.' : failed.message; return; }
  try { sessionStorage.removeItem('sd-auth-type'); } catch (_) { /* ignore */ }
  location.replace(home);
});
