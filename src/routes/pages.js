const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { sendMail } = require('../lib/mailer');

const router = express.Router();

const activeServices = () => db.prepare('SELECT * FROM services WHERE active = 1 ORDER BY sort, id').all();
const activeBooks = () => db.prepare('SELECT * FROM books WHERE active = 1 ORDER BY id').all();

router.get('/', (req, res) => {
  res.render('pages/home', { title: '', services: activeServices(), books: activeBooks().slice(0, 3) });
});

router.get('/about', (req, res) => res.render('pages/about', { title: 'About Dr. Anup Lata' }));

router.get('/services', (req, res) => {
  res.render('pages/services', { title: 'Services & fees', services: activeServices() });
});

router.get('/dinacharya', (req, res) => {
  const plans = activeServices().filter((s) => s.category === 'dinacharya');
  res.render('pages/dinacharya', { title: 'Dinacharya – daily routine', plans });
});

router.get('/books', (req, res) => res.render('pages/books', { title: 'Books', books: activeBooks() }));

router.get('/contact', (req, res) => res.render('pages/contact', { title: 'Contact', form: {} }));

const contactLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

router.post('/contact', contactLimiter, async (req, res) => {
  const form = {
    name: String(req.body.name || '').trim().slice(0, 100),
    email: String(req.body.email || '').trim().slice(0, 200),
    phone: String(req.body.phone || '').trim().slice(0, 20),
    message: String(req.body.message || '').trim().slice(0, 3000),
  };
  if (!form.name || !/^\S+@\S+\.\S+$/.test(form.email) || form.message.length < 5) {
    return res.status(400).render('pages/contact', { title: 'Contact', form, error: 'Enter your name, a valid email and a message.' });
  }
  db.prepare('INSERT INTO messages (name, email, phone, message) VALUES (?, ?, ?, ?)').run(form.name, form.email, form.phone, form.message);
  if (process.env.ADMIN_EMAIL) {
    sendMail({
      to: process.env.ADMIN_EMAIL,
      subject: `Website enquiry from ${form.name}`,
      text: `${form.name} <${form.email}> ${form.phone}\n\n${form.message}`,
    }).catch(() => {});
  }
  req.flash('success', 'Message sent. We usually reply within one working day.');
  res.redirect('/contact');
});

for (const [route, view, title] of [
  ['/terms', 'terms', 'Terms & conditions'],
  ['/privacy', 'privacy', 'Privacy policy'],
  ['/refund-policy', 'refund', 'Cancellation & refund policy'],
]) {
  router.get(route, (req, res) => res.render(`pages/${view}`, { title }));
}

module.exports = router;
