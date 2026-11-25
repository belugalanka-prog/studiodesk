// Copy to config.js and fill in your Supabase project values.
export const SUPABASE_URL = "https://YOUR_PROJECT.supabase.co";
export const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY";

// Optional: Cloudflare Turnstile site key (public). Enable CAPTCHA protection in Supabase Auth first - see SECURITY.md.
// export const TURNSTILE_SITE_KEY = "0x4AAAA...";

// Account the app signs in with automatically (no login page). Must exist in Supabase Auth with profiles.role = 'admin'.
export const AUTO_LOGIN_EMAIL = "admin@example.com";
export const AUTO_LOGIN_PASSWORD = "your-password";
