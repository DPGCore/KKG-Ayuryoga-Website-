const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../middleware/security');

const router = express.Router();
router.use(requireAdmin);

const toPaise = (v) => Math.round(parseFloat(String(v).replace(/,/g, '')) * 100);
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || `book-${Date.now()}`;
const idParam = (req) => parseInt(req.params.id, 10) || 0;
const IST_MONTH_START = `date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`;

router.get('/', async (req, res) => {
  const today = db.todayIST();
  const one = async (sql, ...p) => Number((await db.get(sql, ...p)).v);
  const stats = {
    revenue: await one(`SELECT COALESCE(SUM(amount_paise),0) v FROM payments WHERE status = 'paid'`),
    month: await one(`SELECT COALESCE(SUM(amount_paise),0) v FROM payments WHERE status = 'paid' AND paid_at >= ${IST_MONTH_START}`),
    upcoming: await one(`SELECT COUNT(*) v FROM bookings WHERE status = 'confirmed' AND date >= ?`, today),
    toShip: await one(`SELECT COUNT(*) v FROM orders o JOIN books b ON b.id = o.book_id WHERE o.status = 'paid' AND b.format = 'print'`),
    users: await one(`SELECT COUNT(*) v FROM users`),
    messages: await one(`SELECT COUNT(*) v FROM messages WHERE created_at >= now() - interval '7 days'`),
  };
  const next = await db.all(`SELECT b.*, s.title, u.name, u.phone, u.email FROM bookings b JOIN services s ON s.id = b.service_id JOIN users u ON u.id = b.user_id
    WHERE b.status = 'confirmed' AND b.date >= ? ORDER BY b.date, b.slot LIMIT 8`, today);
  res.render('admin/index', { title: 'Admin', stats, next });
});

router.get('/bookings', async (req, res) => {
  const status = String(req.query.status || '');
  const sql = `SELECT b.*, s.title, u.name, u.phone, u.email FROM bookings b JOIN services s ON s.id = b.service_id JOIN users u ON u.id = b.user_id
    ${status ? 'WHERE b.status = ?' : ''} ORDER BY b.date DESC, b.slot DESC LIMIT 300`;
  const rows = status ? await db.all(sql, status) : await db.all(sql);
  res.render('admin/bookings', { title: 'Bookings', rows, status });
});

router.post('/bookings/:id', async (req, res) => {
  const s = String(req.body.status);
  if (['confirmed', 'completed', 'cancelled', 'pending_payment'].includes(s)) {
    await db.run('UPDATE bookings SET status = ? WHERE id = ?', s, idParam(req));
    req.flash('success', `Booking #${idParam(req)} updated.`);
  }
  res.redirect(req.body.from === 'dash' ? '/admin' : '/admin/bookings');
});

router.get('/orders', async (req, res) => {
  const rows = await db.all(`SELECT o.*, b.title, b.format, u.name, u.email FROM orders o JOIN books b ON b.id = o.book_id JOIN users u ON u.id = o.user_id
    ORDER BY o.id DESC LIMIT 300`);
  res.render('admin/orders', { title: 'Book orders', rows });
});

router.post('/orders/:id', async (req, res) => {
  const s = String(req.body.status);
  if (['paid', 'shipped', 'delivered', 'cancelled'].includes(s)) {
    await db.run('UPDATE orders SET status = ? WHERE id = ?', s, idParam(req));
    req.flash('success', `Order #${idParam(req)} updated.`);
  }
  res.redirect('/admin/orders');
});

router.get('/services', async (req, res) => {
  res.render('admin/services', { title: 'Services & fees', rows: await db.all('SELECT * FROM services ORDER BY sort, id') });
});

router.post('/services/:id', async (req, res) => {
  const fee = toPaise(req.body.fee);
  if (!(fee > 0)) {
    req.flash('error', 'Enter a fee greater than zero.');
    return res.redirect('/admin/services');
  }
  await db.run(`UPDATE services SET title = ?, summary = ?, details = ?, duration = ?, fee_paise = ?, active = ? WHERE id = ?`,
    String(req.body.title).trim(), String(req.body.summary).trim(), String(req.body.details).trim(),
    String(req.body.duration).trim(), fee, Boolean(req.body.active), idParam(req));
  req.flash('success', 'Service saved.');
  res.redirect('/admin/services');
});

router.get('/books', async (req, res) => {
  res.render('admin/books', { title: 'Books', rows: await db.all('SELECT * FROM books ORDER BY id') });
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
    active: Boolean(body.active),
  };
}

router.post('/books', async (req, res) => {
  const f = bookFields(req.body);
  if (!f.title || !(f.price_paise > 0)) {
    req.flash('error', 'A book needs a title and a price.');
    return res.redirect('/admin/books');
  }
  let slug = slugify(f.title);
  if (await db.get('SELECT 1 FROM books WHERE slug = ?', slug)) slug += `-${Date.now().toString(36)}`;
  await db.run(`INSERT INTO books (slug, title, publisher, year, language, format, description, price_paise, stock, file_name, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    slug, f.title, f.publisher, f.year, f.language, f.format, f.description, f.price_paise, f.stock, f.file_name, f.active);
  req.flash('success', `Added “${f.title}”.`);
  res.redirect('/admin/books');
});

router.post('/books/:id', async (req, res) => {
  const f = bookFields(req.body);
  if (!f.title || !(f.price_paise > 0)) {
    req.flash('error', 'A book needs a title and a price.');
    return res.redirect('/admin/books');
  }
  await db.run(`UPDATE books SET title = ?, publisher = ?, year = ?, language = ?, format = ?,
    description = ?, price_paise = ?, stock = ?, file_name = ?, active = ? WHERE id = ?`,
    f.title, f.publisher, f.year, f.language, f.format, f.description, f.price_paise, f.stock, f.file_name, f.active, idParam(req));
  req.flash('success', 'Book saved.');
  res.redirect('/admin/books');
});

router.get('/users', async (req, res) => {
  res.render('admin/users', { title: 'Users', rows: await db.all('SELECT id, name, email, phone, role, created_at FROM users ORDER BY id DESC') });
});

router.get('/payments', async (req, res) => {
  const rows = await db.all(`SELECT p.*, u.name, u.email FROM payments p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 300`);
  res.render('admin/payments', { title: 'Payments', rows });
});

router.get('/messages', async (req, res) => {
  res.render('admin/messages', { title: 'Messages', rows: await db.all('SELECT * FROM messages ORDER BY id DESC LIMIT 300') });
});

module.exports = router;
