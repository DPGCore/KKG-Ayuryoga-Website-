const crypto = require('crypto');
const db = require('../db');

// Per-session CSRF token, checked on every non-GET form post.
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const token = (req.body && req.body._csrf) || req.get('x-csrf-token');
  const a = Buffer.from(String(token || ''));
  const b = Buffer.from(req.session.csrf);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).render('pages/error', {
      title: 'Form expired',
      message: 'This form expired. Go back, reload the page and submit it again.',
    });
  }
  next();
}

async function loadUser(req, res, next) {
  res.locals.user = null;
  if (req.session.userId) {
    const user = await db.get('SELECT id, name, email, phone, role FROM users WHERE id = ?', req.session.userId);
    if (user) {
      req.user = user;
      res.locals.user = user;
    } else {
      delete req.session.userId;
    }
  }
  next();
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  req.session.returnTo = req.originalUrl;
  req.session.flash = { type: 'info', text: 'Log in or create an account to continue.' };
  res.redirect('/login');
}

function requireAdmin(req, res, next) {
  if (req.user && req.user.role === 'admin') return next();
  res.status(404).render('pages/error', { title: 'Page not found', message: 'This page does not exist.' });
}

function flash(req, res, next) {
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  req.flash = (type, text) => {
    req.session.flash = { type, text };
  };
  next();
}

module.exports = { csrf, loadUser, requireAuth, requireAdmin, flash };
