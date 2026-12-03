const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { sendMail, mailConfigured } = require('../lib/mailer');
const { profile } = require('../content');

const router = express.Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const passwordProblem = (p) =>
  p.length < 8 ? 'Use at least 8 characters for your password.' : !/[0-9]/.test(p) || !/[a-zA-Z]/.test(p) ? 'Use both letters and numbers in your password.' : null;

function logIn(req, userId, done) {
  const returnTo = req.session.returnTo;
  req.session.regenerate((err) => {
    if (err) return done(err);
    req.session.userId = userId;
    done(null, returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/account');
  });
}

const baseUrl = (req) => process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;

router.get('/signup', (req, res) => {
  if (req.user) return res.redirect('/account');
  res.render('auth/signup', { title: 'Create account', form: {} });
});

router.post('/signup', authLimiter, async (req, res, next) => {
  const form = {
    name: String(req.body.name || '').trim().slice(0, 100),
    email: String(req.body.email || '').trim().toLowerCase().slice(0, 200),
    phone: String(req.body.phone || '').trim().slice(0, 20),
  };
  const password = String(req.body.password || '');
  let error = null;
  if (!form.name) error = 'Enter your name.';
  else if (!emailOk(form.email)) error = 'Enter a valid email address.';
  else if (form.phone && !/^[+0-9 \-]{8,20}$/.test(form.phone)) error = 'Enter a valid phone number.';
  else error = passwordProblem(password) || (password !== req.body.confirm ? 'The two passwords do not match.' : null);
  if (!error && (await db.get('SELECT 1 FROM users WHERE email = ?', form.email))) {
    error = 'An account with this email already exists. Log in or reset your password.';
  }
  if (error) return res.status(400).render('auth/signup', { title: 'Create account', form, error });

  const hash = await bcrypt.hash(password, 12);
  const role = process.env.ADMIN_EMAIL && process.env.ADMIN_EMAIL.toLowerCase() === form.email ? 'admin' : 'user';
  const info = await db.run('INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?) RETURNING id',
    form.name, form.email, form.phone || null, hash, role);

  sendMail({
    to: form.email,
    subject: `Welcome to ${profile.brand}`,
    text: `Namaste ${form.name},\n\nYour account is ready. You can now book consultations and classes, and buy books at ${baseUrl(req)}.\n\n${profile.name}`,
  }).catch(() => {});

  logIn(req, info.id, (err, to) => {
    if (err) return next(err);
    req.session.flash = { type: 'success', text: `Welcome, ${form.name}. Your account is ready.` };
    res.redirect(to);
  });
});

router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/account');
  res.render('auth/login', { title: 'Log in', form: {} });
});

router.post('/login', authLimiter, async (req, res, next) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = await db.get('SELECT * FROM users WHERE email = ?', email);
  const ok = user ? await bcrypt.compare(password, user.password_hash) : await bcrypt.compare(password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva');
  if (!user || !ok) {
    return res.status(401).render('auth/login', { title: 'Log in', form: { email }, error: 'Email or password is incorrect.' });
  }
  logIn(req, user.id, (err, to) => {
    if (err) return next(err);
    res.redirect(to);
  });
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('kkg.sid');
    res.redirect('/');
  });
});

router.get('/forgot-password', (req, res) => res.render('auth/forgot', { title: 'Reset your password' }));

router.post('/forgot-password', authLimiter, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = emailOk(email) ? await db.get('SELECT * FROM users WHERE email = ?', email) : null;
  let devLink = null;
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    await db.run('UPDATE password_resets SET used = true WHERE user_id = ? AND NOT used', user.id);
    await db.run('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
      user.id, hash, Date.now() + 60 * 60 * 1000);
    const link = `${baseUrl(req)}/reset-password/${token}`;
    await sendMail({
      to: user.email,
      subject: 'Reset your password',
      text: `Namaste ${user.name},\n\nUse this link to set a new password. It works for 1 hour and only once:\n${link}\n\nIf you did not ask for this, ignore this email; your password stays the same.\n\n${profile.brand}`,
    });
    // Without email configured, show the link on screen during local development only.
    if (!mailConfigured && process.env.NODE_ENV !== 'production') devLink = link;
  }
  res.render('auth/forgot-sent', { title: 'Check your email', email, devLink });
});

async function findReset(token) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const r = await db.get('SELECT * FROM password_resets WHERE token_hash = ?', hash);
  if (!r || r.used || Number(r.expires_at) < Date.now()) return null;
  return r;
}

router.get('/reset-password/:token', async (req, res) => {
  const r = await findReset(req.params.token);
  res.render('auth/reset', { title: 'Set a new password', token: req.params.token, valid: Boolean(r) });
});

router.post('/reset-password/:token', authLimiter, async (req, res, next) => {
  const r = await findReset(req.params.token);
  if (!r) return res.render('auth/reset', { title: 'Set a new password', token: req.params.token, valid: false });
  const password = String(req.body.password || '');
  const error = passwordProblem(password) || (password !== req.body.confirm ? 'The two passwords do not match.' : null);
  if (error) return res.status(400).render('auth/reset', { title: 'Set a new password', token: req.params.token, valid: true, error });
  const hash = await bcrypt.hash(password, 12);
  await db.tx(async (t) => {
    await t.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, r.user_id);
    await t.run('UPDATE password_resets SET used = true WHERE user_id = ?', r.user_id);
    // Sign out every other session of this user.
    await t.run(`DELETE FROM sessions WHERE sess->>'userId' = ?`, String(r.user_id));
  });
  logIn(req, r.user_id, (err) => {
    if (err) return next(err);
    req.session.flash = { type: 'success', text: 'Password changed. You are now logged in.' };
    res.redirect('/account');
  });
});

module.exports = router;
module.exports.passwordProblem = passwordProblem;
