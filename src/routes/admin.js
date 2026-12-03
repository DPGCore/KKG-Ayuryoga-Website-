const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/security');

const router = express.Router();
router.use(requireAdmin);

const toPaise = (v) => Math.round(parseFloat(String(v).replace(/,/g, '')) * 100);
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || `book-${Date.now()}`;

router.get('/', (req, res) => {
  const stats = {
    revenue: db.prepare(`SELECT COALESCE(SUM(amount_paise),0) v FROM payments WHERE status = 'paid'`).get().v,
    month: db.prepare(`SELECT COALESCE(SUM(amount_paise),0) v FROM payments WHERE status = 'paid' AND paid_at >= date('now','start of month')`).get().v,
    upcoming: db.prepare(`SELECT COUNT(*) v FROM bookings WHERE status = 'confirmed' AND date >= date('now')`).get().v,
    toShip: db.prepare(`SELECT COUNT(*) v FROM orders o JOIN books b ON b.id = o.book_id WHERE o.status = 'paid' AND b.format = 'print'`).get().v,
    users: db.prepare(`SELECT COUNT(*) v FROM users`).get().v,
    messages: db.prepare(`SELECT COUNT(*) v FROM messages WHERE created_at >= datetime('now','-7 days')`).get().v,
  };
  const next = db.prepare(`SELECT b.*, s.title, u.name, u.phone, u.email FROM bookings b JOIN services s ON s.id = b.service_id JOIN users u ON u.id = b.user_id
    WHERE b.status = 'confirmed' AND b.date >= date('now') ORDER BY b.date, b.slot LIMIT 8`).all();
  res.render('admin/index', { title: 'Admin', stats, next });
});

router.get('/bookings', (req, res) => {
  const status = req.query.status || '';
  const rows = db.prepare(`SELECT b.*, s.title, u.name, u.phone, u.email FROM bookings b JOIN services s ON s.id = b.service_id JOIN users u ON u.id = b.user_id
    ${status ? 'WHERE b.status = ?' : ''} ORDER BY b.date DESC, b.slot DESC LIMIT 300`).all(...(status ? [status] : []));
  res.render('admin/bookings', { title: 'Bookings', rows, status });
});

router.post('/bookings/:id', (req, res) => {
  const s = String(req.body.status);
  if (['confirmed', 'completed', 'cancelled', 'pending_payment'].includes(s)) {
    db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(s, req.params.id);
    req.flash('success', `Booking #${req.params.id} updated.`);
  }
  res.redirect(req.body.from === 'dash' ? '/admin' : '/admin/bookings');
});

router.get('/orders', (req, res) => {
  const rows = db.prepare(`SELECT o.*, b.title, b.format, u.name, u.email FROM orders o JOIN books b ON b.id = o.book_id JOIN users u ON u.id = o.user_id
    ORDER BY o.id DESC LIMIT 300`).all();
  res.render('admin/orders', { title: 'Book orders', rows });
});

router.post('/orders/:id', (req, res) => {
  const s = String(req.body.status);
  if (['paid', 'shipped', 'delivered', 'cancelled'].includes(s)) {
    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(s, req.params.id);
    req.flash('success', `Order #${req.params.id} updated.`);
  }
  res.redirect('/admin/orders');
});

router.get('/services', (req, res) => {
  res.render('admin/services', { title: 'Services & fees', rows: db.prepare('SELECT * FROM services ORDER BY sort, id').all() });
});

router.post('/services/:id', (req, res) => {
  const fee = toPaise(req.body.fee);
  if (!(fee > 0)) {
    req.flash('error', 'Enter a fee greater than zero.');
    return res.redirect('/admin/services');
  }
  db.prepare(`UPDATE services SET title = ?, summary = ?, details = ?, duration = ?, fee_paise = ?, active = ? WHERE id = ?`).run(
    String(req.body.title).trim(), String(req.body.summary).trim(), String(req.body.details).trim(),
    String(req.body.duration).trim(), fee, req.body.active ? 1 : 0, req.params.id
  );
  req.flash('success', 'Service saved.');
  res.redirect('/admin/services');
});

router.get('/books', (req, res) => {
  res.render('admin/books', { title: 'Books', rows: db.prepare('SELECT * FROM books ORDER BY id').all() });
});

function bookFields(body) {
  return {
    title: String(body.title || '').trim(),
    publisher: String(body.publisher || '').trim(),
    year: String(body.year || '').trim(),
    language: String(body.language || '').trim(),
    format: body.format === 'ebook' ? 'ebook' : 'print',
    description: String(body.description || '').trim(),
    price_paise: toPaise(body.price),
    stock: Math.max(0, parseInt(body.stock, 10) || 0),
    file_name: String(body.file_name || '').trim() || null,
    active: body.active ? 1 : 0,
  };
}

router.post('/books', (req, res) => {
  const f = bookFields(req.body);
  if (!f.title || !(f.price_paise > 0)) {
    req.flash('error', 'A book needs a title and a price.');
    return res.redirect('/admin/books');
  }
  let slug = slugify(f.title);
  if (db.prepare('SELECT 1 FROM books WHERE slug = ?').get(slug)) slug += `-${Date.now().toString(36)}`;
  db.prepare(`INSERT INTO books (slug, title, publisher, year, language, format, description, price_paise, stock, file_name, active)
    VALUES (@slug, @title, @publisher, @year, @language, @format, @description, @price_paise, @stock, @file_name, @active)`).run({ ...f, slug });
  req.flash('success', `Added “${f.title}”.`);
  res.redirect('/admin/books');
});

router.post('/books/:id', (req, res) => {
  const f = bookFields(req.body);
  if (!f.title || !(f.price_paise > 0)) {
    req.flash('error', 'A book needs a title and a price.');
    return res.redirect('/admin/books');
  }
  db.prepare(`UPDATE books SET title=@title, publisher=@publisher, year=@year, language=@language, format=@format,
    description=@description, price_paise=@price_paise, stock=@stock, file_name=@file_name, active=@active WHERE id=@id`).run({ ...f, id: req.params.id });
  req.flash('success', 'Book saved.');
  res.redirect('/admin/books');
});

router.get('/users', (req, res) => {
  res.render('admin/users', { title: 'Users', rows: db.prepare('SELECT id, name, email, phone, role, created_at FROM users ORDER BY id DESC').all() });
});

router.get('/payments', (req, res) => {
  const rows = db.prepare(`SELECT p.*, u.name, u.email FROM payments p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 300`).all();
  res.render('admin/payments', { title: 'Payments', rows });
});

router.get('/messages', (req, res) => {
  res.render('admin/messages', { title: 'Messages', rows: db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 300').all() });
});

module.exports = router;
