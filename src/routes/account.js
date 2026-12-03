const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { requireAuth } = require('../middleware/security');
const { passwordProblem } = require('./auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const bookings = await db.all(`SELECT b.*, s.title, s.slug, p.id AS payment_id FROM bookings b
    JOIN services s ON s.id = b.service_id
    LEFT JOIN payments p ON p.kind = 'booking' AND p.ref_id = b.id
    WHERE b.user_id = ? ORDER BY b.date DESC, b.id DESC`, req.user.id);
  const orders = await db.all(`SELECT o.*, bk.title, bk.format, bk.file_name, p.id AS payment_id FROM orders o
    JOIN books bk ON bk.id = o.book_id
    LEFT JOIN payments p ON p.kind = 'order' AND p.ref_id = o.id
    WHERE o.user_id = ? ORDER BY o.id DESC`, req.user.id);
  res.render('account/index', { title: 'My account', bookings, orders });
});

router.get('/settings', (req, res) => res.render('account/settings', { title: 'Account settings' }));

router.post('/settings', async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 100);
  const phone = String(req.body.phone || '').trim().slice(0, 20);
  if (!name || (phone && !/^[+0-9 \-]{8,20}$/.test(phone))) {
    return res.status(400).render('account/settings', { title: 'Account settings', error: 'Enter your name and a valid phone number.' });
  }
  await db.run('UPDATE users SET name = ?, phone = ? WHERE id = ?', name, phone || null, req.user.id);
  req.flash('success', 'Details saved.');
  res.redirect('/account/settings');
});

router.post('/password', async (req, res) => {
  const user = await db.get('SELECT password_hash FROM users WHERE id = ?', req.user.id);
  const current = String(req.body.current || '');
  const next = String(req.body.password || '');
  let error = null;
  if (!(await bcrypt.compare(current, user.password_hash))) error = 'Your current password is incorrect.';
  else error = passwordProblem(next) || (next !== req.body.confirm ? 'The two new passwords do not match.' : null);
  if (error) return res.status(400).render('account/settings', { title: 'Account settings', pwError: error });
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', await bcrypt.hash(next, 12), req.user.id);
  req.flash('success', 'Password changed.');
  res.redirect('/account/settings');
});

// E-book download for paid orders.
router.get('/download/:orderId', async (req, res, next) => {
  const o = await db.get(`SELECT o.*, bk.file_name, bk.slug FROM orders o JOIN books bk ON bk.id = o.book_id
    WHERE o.id = ? AND o.user_id = ? AND o.status IN ('paid','delivered')`, parseInt(req.params.orderId, 10) || 0, req.user.id);
  if (!o || !o.file_name) return next();
  const file = path.join(__dirname, '..', '..', 'storage', 'books', path.basename(o.file_name));
  if (!fs.existsSync(file)) return next();
  res.download(file, `${o.slug}${path.extname(file)}`);
});

module.exports = router;
