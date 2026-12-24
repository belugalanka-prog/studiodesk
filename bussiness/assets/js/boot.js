// Loaded in <head> before anything is drawn: applies the last used business's look and the dark/light choice,
// so pages never flash in the wrong colours. The real theme is worked out in brands.js.
(function () {
  var root = document.documentElement;
  // Invitation and password-reset e-mails come back with "#…&type=invite". Supabase clears the address, so note it first.
  var type = /[#&?]type=(invite|recovery)\b/.exec(location.hash + '&' + location.search);
  try {
    if (type) sessionStorage.setItem('sd-auth-type', type[1]);
    if (localStorage.getItem('sd-theme') === 'dark') root.classList.add('dark');
    var t = JSON.parse(localStorage.getItem('sd-look') || 'null');
    if (!t || !t.css) return;
    var style = document.createElement('style'); style.id = 'brand-theme'; style.textContent = t.css; document.head.appendChild(style);
    if (t.fonts) { var link = document.createElement('link'); link.id = 'brand-fonts'; link.rel = 'stylesheet'; link.href = t.fonts; document.head.appendChild(link); }
  } catch (_) { /* storage blocked: the default look is used */ }
})();
