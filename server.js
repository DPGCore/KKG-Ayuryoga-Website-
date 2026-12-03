require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const SqliteStore = require('better-sqlite3-session-store')(session);
const helmet = require('helmet');

const db = require('./src/db');
const { profile } = require('./src/content');
const { rupees, statusLabel, categoryLabels } = require('./src/lib/format');
const { csrf, loadUser, flash } = require('./src/middleware/security');
const bcrypt = require('bcryptjs');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.SESSION_SECRET) {
  console.error('SESSION_SECRET must be set in production.');
  process.exit(1);
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
        styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
        connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
        formAction: ["'self'"],
        upgradeInsecureRequests: isProd ? [] : null,
      },
    },
  })
);

// Razorpay webhook needs the raw body for signature checks: mount before body parsers.
app.use('/webhooks', require('./src/routes/webhooks'));

app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: isProd ? '7d' : 0 }));

app.use(
  session({
    store: new SqliteStore({ client: db, expired: { clear: true, intervalMs: 15 * 60 * 1000 } }),
    secret: process.env.SESSION_SECRET || 'dev-only-secret-change-me',
    name: 'kkg.sid',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 1000 * 60 * 60 * 24 * 14 },
  })
);

app.use(flash);
app.use((req, res, next) => {
  res.locals.profile = profile;
  res.locals.rupees = rupees;
  res.locals.statusLabel = statusLabel;
  res.locals.categoryLabels = categoryLabels;
  res.locals.path = req.path;
  res.locals.title = '';
  next();
});
app.use(loadUser);
app.use(csrf);

app.use('/', require('./src/routes/pages'));
app.use('/', require('./src/routes/auth'));
app.use('/', require('./src/routes/commerce'));
app.use('/account', require('./src/routes/account'));
app.use('/admin', require('./src/routes/admin'));

app.use((req, res) => {
  res.status(404).render('pages/error', { title: 'Page not found', message: 'This page does not exist. Check the address or go back to the home page.' });
});

app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).render('pages/error', { title: 'Something went wrong', message: 'The server hit an error. Try again in a moment; if it keeps happening, contact us by phone.' });
});

// Make the ADMIN_EMAIL account an admin (on signup or at startup if it exists).
function ensureAdmin() {
  const email = process.env.ADMIN_EMAIL;
  if (!email) return;
  const u = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (u) db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(u.id);
  else if (process.env.ADMIN_PASSWORD) {
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')")
      .run(profile.name, email, bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12));
    console.log(`Admin account created for ${email}`);
  }
}
ensureAdmin();

const port = Number(process.env.PORT || 3000);
if (require.main === module) {
  app.listen(port, () => console.log(`KKG AyurYoga running on http://localhost:${port}`));
}

module.exports = app;
