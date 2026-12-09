// Builds the static version of the site (for GitHub Pages) into ./docs.
// Usage: node scripts/build-static.js
// Pages, services and books come from the same templates and src/content.js as the Node server.
// Booking and book orders are sent on WhatsApp. If static.config.json has a backendUrl
// (the live Node server, e.g. on Vercel), log in / sign up and "pay online" link to it.
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const { profile, services: rawServices, books: rawBooks } = require('../src/content');
const { rupees, statusLabel, categoryLabels, categoryIntros, fmtDate } = require('../src/lib/format');

const root = path.join(__dirname, '..');
const out = path.join(root, 'docs');
const config = JSON.parse(fs.readFileSync(path.join(root, 'static.config.json'), 'utf8'));
const backendUrl = String(process.env.BACKEND_URL || config.backendUrl || '').replace(/\/+$/, '');
// Accounts (sign-up, log in, forgot password) via Supabase: project URL and publishable key.
// Both are public values meant to be used in the browser; access is limited by row-level security (supabase/setup.sql).
const sbUrl = String(process.env.SUPABASE_URL || config.supabaseUrl || '').replace(/\/+$/, '');
const sbKey = String(process.env.SUPABASE_KEY || config.supabaseKey || '');
// SMS OTP needs a paid SMS provider (Twilio) set up in Supabase; off = free WhatsApp verification.
const smsOtp = String(process.env.SMS_OTP || config.smsOtp || '') === 'true';
const supabase = sbUrl && sbKey ? { url: sbUrl, key: sbKey, smsOtp } : null;
// false = e-book sales "under maintenance": book pages show a notice instead of the order form.
const booksOnSale = config.booksOnSale !== false;

const services = rawServices.map((s, i) => ({ id: i + 1, active: true, fee_paise: s.fee * 100, ...s }));
const books = rawBooks.map((b, i) => ({ id: i + 1, active: true, price_paise: (b.price || 0) * 100, year: b.year || null, ...b }));

const pages = [
  ['/', 'home', '', { services, books }],
  ['/about', 'about', 'About Dr. Anup Lata', { books }],
  ['/services', 'services', 'Services & fees', { services }],
  ['/dinacharya', 'dinacharya', 'Dinacharya – daily routine', { plans: services.filter((s) => s.category === 'dinacharya') }],
  ['/books', 'books', 'Books', { books }],
  ['/contact', 'contact', 'Contact', { form: {} }],
  ['/terms', 'terms', 'Terms & conditions', {}],
  ['/privacy', 'privacy', 'Privacy policy', {}],
  ['/refund-policy', 'refund', 'Cancellation & refund policy', {}],
  ['/licence', 'licence', 'Licence & copyright', {}],
  ...(supabase ? [
    ['/login', '../static/login', 'Log in', {}],
    ['/signup', '../static/signup', 'Create your account', {}],
    ['/forgot-password', '../static/forgot', 'Forgot password', {}],
    ['/reset-password', '../static/reset', 'Set a new password', {}],
    ...(smsOtp ? [['/verify-phone', '../static/verify-phone', 'Verify your mobile', {}]] : []),
    ['/account', '../static/account', 'My account', {}],
    ['/admin', '../static/admin', 'Admin', {}],
  ] : []),
  ...services.map((s) => [`/services/${s.slug}`, 'service', s.title, { service: s }]),
  ...books.map((b) => [`/books/${b.slug}`, 'book', b.title, { book: b, allBooks: books }]),
];
const staticRoutes = new Set(pages.map((p) => p[0]));

// Content fingerprint for CSS/JS, so browsers fetch a new file whenever it changes.
const fingerprints = {};
function fingerprint(p) {
  if (!fingerprints[p]) {
    const file = path.join(root, 'public', p);
    fingerprints[p] = fs.existsSync(file)
      ? require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10)
      : '0';
  }
  return fingerprints[p];
}

// Turn the server's absolute links into relative links that work under any base path.
function relink(html, route) {
  const depth = route === '/' ? 0 : route.split('/').length - 1;
  const up = depth ? '../'.repeat(depth) : './';
  return html.replace(/(href|src|action)="(\/(?!\/)[^"]*)"/g, (m, attr, url) => {
    const [p, rest = ''] = url.split(/(?=[?#])/);
    const clean = p.replace(/\/+$/, '') || '/';
    if (/^\/(css|js|img)\//.test(p)) return `${attr}="${up}${p.slice(1)}${/\.(css|js)$/.test(p) ? `?v=${fingerprint(p)}` : rest}"`;
    if (staticRoutes.has(clean)) return `${attr}="${up}${clean === '/' ? '' : clean.slice(1) + '/'}${rest}"`;
    // Anything else (login, account, admin, …) lives on the Node backend.
    return `${attr}="${backendUrl ? backendUrl + url : up}"`;
  });
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true });
const photo = fs.existsSync(path.join(root, 'public', 'img', 'dr-anup-lata.jpg'));

for (const [route, view, title, data] of pages) {
  const html = ejs.render(
    fs.readFileSync(path.join(root, 'views', 'pages', `${view}.ejs`), 'utf8'),
    {
      profile, rupees, statusLabel, categoryLabels, categoryIntros, fmtDate, photo,
      path: route, title, user: null, flash: null, csrf: '',
      staticSite: true, backendUrl, supabase, smsOtp, booksOnSale, ...data,
    },
    { filename: path.join(root, 'views', 'pages', `${view}.ejs`) },
  );
  const dir = path.join(out, route);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), relink(html, route));
}

// 404 page for GitHub Pages (absolute base path, since it can be served at any depth).
const base = process.env.PAGES_BASE || '/KKG-Ayuryoga-Website-/';
const notFound = ejs.render(
  fs.readFileSync(path.join(root, 'views', 'pages', 'error.ejs'), 'utf8'),
  { profile, rupees, statusLabel, categoryLabels, categoryIntros, fmtDate, photo, path: '/404', title: 'Page not found',
    user: null, flash: null, csrf: '', staticSite: true, backendUrl, supabase, status: 404, message: 'This page does not exist.' },
  { filename: path.join(root, 'views', 'pages', 'error.ejs') },
);
fs.writeFileSync(path.join(out, '404.html'), relink(notFound, '/').replace(/(href|src)="\.\/([^"]*)"/g, `$1="${base}$2"`));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`Built ${pages.length} pages into docs/ (accounts: ${supabase ? sbUrl : 'off, set supabaseUrl/supabaseKey in static.config.json'})`);
