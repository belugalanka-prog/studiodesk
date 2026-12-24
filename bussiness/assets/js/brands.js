// Businesses (brands): their look, and which one is active in this browser.
// Details live in the database (public.brands, see supabase/brands.sql). The two below are the built-in copies used
// before that file has been run, and by the Invoice Maker, which works without a login.
const ROOT = new URL('../../', import.meta.url).href;

export const FONTS = {
  Sora: { file: 'sora' }, Montserrat: { file: 'montserrat' }, 'Playfair Display': { file: 'playfair-display', serif: true, italic: true },
  Inter: { file: 'inter' }, Poppins: { file: 'poppins' }, Lora: { file: 'lora', serif: true, italic: true },
  Manrope: {}, 'DM Sans': {}                                     // no "file": PDFs use Helvetica for these
};
export const COLOR_FIELDS = [
  ['primary', 'Main colour', 'Buttons and highlights'], ['sidebar', 'Menu', 'Background of the side menu'], ['background', 'Page background', 'Behind the panels'],
  ['text', 'Text', 'Headings and body text'], ['muted', 'Quiet text', 'Labels and notes'], ['accent', 'Accent', 'Small details and lines'], ['document', 'Documents', 'Top bar and table header on PDFs']
];
const STUDIO_COLORS = { primary: '#315FE8', sidebar: '#FFFFFF', background: '#F5F7FF', text: '#17234B', muted: '#5F6B8A', accent: '#8FA6E8', document: '#14285A' };
const STUDIO_FONTS = { heading: 'Manrope', body: 'DM Sans', accent: 'DM Sans' };

export const BUILT_IN = [
  { id: 'beluga', slug: 'beluga', name: 'Beluga Lanka', tagline: 'CREATIVE • MEDIA • PRODUCTION', logo: 'assets/img/beluga-logo.png', logo_dark: 'assets/img/beluga-logo.png', mark: 'assets/img/beluga-mark.png', mark_dark: 'assets/img/beluga-mark.png',
    colors: { ...STUDIO_COLORS, accent: '#BE1E1E' }, fonts: STUDIO_FONTS, invoice_prefix: 'INV', signature: 'assets/img/signature.png', signatory_name: 'Priyantha Heenpella',
    signatory_title: 'Former News Manager / News Presenter - Rhythem FM & TNL Radio Networks (Pvt) Ltd', thanks: 'Thank you for your business.', is_default: true },
  { id: 'tangent', slug: 'tangent', name: 'Tangent Studios', tagline: 'See beyond the obvious.', descriptor: 'Independent Visual Journal', logo: 'assets/img/tangent-logo.png', logo_dark: 'assets/img/tangent-logo-light.png', mark: 'assets/img/tangent-mark.png', mark_dark: 'assets/img/tangent-mark-light.png',
    colors: { primary: '#0B0B0B', sidebar: '#0B0B0B', background: '#EDE8DF', text: '#0B0B0B', muted: '#555554', accent: '#A8A39A', document: '#0B0B0B' },
    fonts: { heading: 'Sora', body: 'Montserrat', accent: 'Playfair Display' }, invoice_prefix: 'TAN', thanks: 'Thank you for your business.' }
];
/** The combined view. It keeps StudioDesk's own look so it is never mistaken for one of the businesses. */
export const ALL = { id: 'all', slug: '', name: 'All businesses', tagline: 'Combined view', colors: STUDIO_COLORS, fonts: STUDIO_FONTS };

/* ---------- colour maths ---------- */
const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = v => HEX.test(v || '');
export const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
/** mix('#000000', '#ffffff', .1) = black with 10% white */
export const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * k)); };
const lum = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
export const isDark = c => lum(c) < .3;
export const onColor = c => contrast(c, '#ffffff') >= 4.5 || contrast(c, '#ffffff') > contrast(c, '#0b0b0b') ? '#ffffff' : '#0b0b0b';
/** Moves a colour towards `to` until it can be read on `on`. */
const readable = (c, on, to, min = 4.5) => { let out = c; for (let k = 0; k <= 1.001 && contrast(out, on) < min; k += .1) out = mix(c, to, Math.min(1, k)); return out; };

export const palette = b => Object.fromEntries(Object.entries(STUDIO_COLORS).map(([k, v]) => [k, isHex(b?.colors?.[k]) ? b.colors[k] : v]));
export const fontsOf = b => Object.fromEntries(Object.entries(STUDIO_FONTS).map(([k, v]) => [k, Object.hasOwn(FONTS, b?.fonts?.[k] || '') ? b.fonts[k] : v]));

function sideTokens(side, primary, text, paper) {
  const dark = isDark(side), ink = dark ? mix('#ffffff', paper, .5) : readable(text, side, '#000000');
  return { sidebar: side, 'side-ink': ink, 'side-muted': readable(mix(ink, side, .4), side, ink), 'side-active': dark ? mix(side, ink, .17) : mix(side, primary, .1), 'side-active-ink': dark ? '#ffffff' : readable(primary, mix(side, primary, .1), text), 'side-line': mix(side, ink, dark ? .22 : .12) };
}
export function tokens(b, dark = false) {
  const c = palette(b);
  if (!dark) {
    const bg = c.background, surface = mix(bg, '#ffffff', .75), ink = readable(c.text, bg, '#000000', 7);
    return { bg, surface, ink, muted: readable(c.muted, bg, ink), line: mix(surface, ink, .12), pale: mix(surface, c.primary, .08), primary: c.primary, 'on-primary': onColor(c.primary), 'primary-hover': mix(c.primary, isDark(c.primary) && lum(c.primary) < .02 ? '#ffffff' : '#000000', .18), link: readable(c.primary, bg, ink), accent: c.accent, ...sideTokens(c.sidebar, c.primary, c.text, bg) };
  }
  const bg = mix(isDark(c.text) ? c.text : '#111111', '#000000', .35), surface = mix(bg, '#ffffff', .07), ink = mix(c.background, '#ffffff', .35);
  const primary = lum(c.primary) < .02 ? ink : readable(c.primary, surface, '#ffffff', 3);
  return { bg, surface, ink, muted: readable(mix(ink, bg, .35), surface, ink), line: mix(surface, ink, .15), pale: mix(surface, primary, .14), primary, 'on-primary': onColor(primary), 'primary-hover': mix(primary, '#ffffff', .12), link: readable(primary, surface, '#ffffff'), accent: c.accent, ...sideTokens(mix(bg, '#000000', .2), primary, ink, c.background) };
}
export const fontVars = b => { const f = fontsOf(b), css = n => `'${n}',${FONTS[n].serif ? 'Georgia,serif' : 'system-ui,sans-serif'}`; return { 'font-head': css(f.heading), 'font-body': css(f.body), 'font-accent': css(f.accent) }; };
export const cssVars = o => Object.entries(o).map(([k, v]) => `--${k}:${v}`).join(';');
export function fontsHref(b) {
  const fams = [...new Set(Object.values(fontsOf(b)))].map(n => `family=${n.replace(/ /g, '+')}:${FONTS[n].italic ? 'ital,wght@0,400;0,500;0,600;0,700;1,400;1,500' : 'wght@400;500;600;700'}`);
  return `https://fonts.googleapis.com/css2?${fams.join('&')}&display=swap`;
}

/* ---------- applying a look ---------- */
export const asset = p => !p ? '' : p.startsWith('data:') ? p : ROOT + p;
export function applyLook(b) {
  const css = `:root{${cssVars({ ...tokens(b), ...fontVars(b) })}}:root.dark{${cssVars(tokens(b, true))}}`, fonts = fontsHref(b);
  let style = document.getElementById('brand-theme');
  if (!style) { style = document.createElement('style'); style.id = 'brand-theme'; document.head.append(style); }
  if (style.textContent !== css) style.textContent = css;
  let link = document.getElementById('brand-fonts');
  if (link?.getAttribute('href') !== fonts) { const next = document.createElement('link'); next.id = 'brand-fonts'; next.rel = 'stylesheet'; next.href = fonts; if (link) { link.id = ''; const old = link; next.onload = next.onerror = () => old.remove(); } document.head.append(next); }
  const icon = document.querySelector('link[rel=icon]'); if (icon) icon.href = asset(b.mark) || 'data:,';
  try { localStorage.setItem('sd-look', JSON.stringify({ css, fonts })); } catch (_) { /* private mode or full */ }
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Logo as HTML for a light or dark background; falls back to the first letter and the name. */
export function logoHTML(b, onDark) {
  const src = onDark ? b.logo_dark || b.logo : b.logo || b.logo_dark;
  if (!src) return `<span class="brand-mark">${esc((b.id === 'all' ? 'S' : b.name || 'S')[0].toUpperCase())}</span><span class="brand-name">${esc(b.name)}</span>`;
  const boxed = onDark && b.logo_dark === b.logo;                 // no version for dark backgrounds: keep it on white
  return `<img class="brand-logo ${boxed ? 'boxed' : ''}" src="${esc(asset(src))}" alt="${esc(b.name)}">`;
}
export const markHTML = b => { const c = palette(b), src = isDark(c.sidebar) ? b.mark_dark || b.mark : b.mark || b.mark_dark; return `<span class="mark" style="background:${c.sidebar};color:${onColor(c.sidebar)}">${src ? `<img src="${esc(asset(src))}" alt="">` : esc((b.id === 'all' ? 'S' : b.name || 'S')[0].toUpperCase())}</span>`; };

/* ---------- which one is active here ---------- */
const get = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* ignore */ } };
export const savedActive = () => get('sd-brand') || '';
export const saveActive = b => { set('sd-brand', b.id); if (b.slug) set('sd-brand-slug', b.slug); };
export const saveSlug = b => { if (b?.slug) set('sd-brand-slug', b.slug); };
/** Last lists seen, so the menu can be drawn correctly before the database answers. */
export const cachedBrands = () => { try { return JSON.parse(sessionStorage.getItem('sd-brands')) || []; } catch (_) { return []; } };
export const cacheBrands = list => { try { sessionStorage.setItem('sd-brands', JSON.stringify(list.map(({ id, slug, name, tagline, logo, logo_dark, mark, mark_dark, colors, fonts, is_default, archived_at }) => ({ id, slug, name, tagline, logo, logo_dark, mark, mark_dark, colors, fonts, is_default, archived_at })))); } catch (_) { sessionStorage.removeItem('sd-brands'); } };
export const forgetBrands = () => { try { sessionStorage.removeItem('sd-brands'); } catch (_) { /* ignore */ } };

/** Sign-in, enquiry and security pages: ?brand=tangent, else the one last used here, else the main business. */
export async function brandPublicPage(supabase, { remember = true, title } = {}) {
  const asked = new URLSearchParams(location.search).get('brand') || '', slug = /^[a-z0-9-]{1,60}$/.test(asked) ? asked : remember ? get('sd-brand-slug') : null;
  let b = null;
  try { const { data } = await supabase.rpc('public_brand', { p_slug: slug }); b = data?.slug ? data : null; } catch (_) { /* offline, or brands.sql has not been run */ }
  b ||= BUILT_IN.find(x => x.slug === slug) || BUILT_IN[0];
  applyLook(b); if (remember) saveSlug(b);
  const paint = () => { const el = document.querySelector('[data-brand-slot]'); if (el) el.innerHTML = logoHTML(b, document.documentElement.classList.contains('dark')); };
  paint();
  const tag = document.querySelector('[data-brand-tagline]'); if (tag) tag.textContent = b.descriptor || b.tagline || '';
  document.title = `${title || document.title.split(' · ')[0]} · ${b.name}`;
  document.querySelectorAll('a[data-keep-brand]').forEach(a => { const u = new URL(a.href); u.searchParams.set('brand', b.slug); a.href = u.href; });
  return b;
}
