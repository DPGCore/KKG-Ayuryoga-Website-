const express = require('express');
const db = require('../db');
const payments = require('../lib/payments');
const { requireAuth } = require('../middleware/security');

const router = express.Router();

const SLOTS = ['07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '16:00', '17:00', '18:00', '19:00'];
const MODES = { online: 'Online (video call)', clinic: 'In person, Panipat' };
const STATES = ['Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu & Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal','Chandigarh','Andaman & Nicobar','Dadra & Nagar Haveli and Daman & Diu','Lakshadweep'];

const todayISO = db.todayIST;

async function takenSlots(date) {
  const rows = await db.all(`SELECT slot FROM bookings WHERE date = ? AND (status = 'confirmed'
      OR (status = 'pending_payment' AND created_at > now() - interval '20 minutes'))`, date);
  return rows.map((r) => r.slot);
}

// ---------- Services & bookings ----------
router.get('/services/:slug', async (req, res, next) => {
  const service = await db.get('SELECT * FROM services WHERE slug = ? AND active', req.params.slug);
  if (!service) return next();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : '';
  res.render('pages/service', {
    title: service.title, service, slots: SLOTS, modes: MODES, today: todayISO(),
    form: { date }, taken: date ? await takenSlots(date) : [],
  });
});

router.get('/api/slots', async (req, res) => {
  const date = String(req.query.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'bad date' });
  res.json({ taken: await takenSlots(date) });
});

router.post('/services/:slug/book', requireAuth, async (req, res, next) => {
  const service = await db.get('SELECT * FROM services WHERE slug = ? AND active', req.params.slug);
  if (!service) return next();
  const form = {
    date: String(req.body.date || ''),
    slot: String(req.body.slot || ''),
    mode: String(req.body.mode || ''),
    notes: String(req.body.notes || '').trim().slice(0, 2000),
  };
  let error = null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || form.date < todayISO()) error = 'Choose today or a later date.';
  else if (!SLOTS.includes(form.slot)) error = 'Choose a time slot.';
  else if (!MODES[form.mode]) error = 'Choose online or in person.';
  else if ((await takenSlots(form.date)).includes(form.slot)) error = 'That slot was just booked. Choose another time.';
  if (error) {
    return res.status(400).render('pages/service', {
      title: service.title, service, slots: SLOTS, modes: MODES, today: todayISO(), form, error,
      taken: /^\d{4}-\d{2}-\d{2}$/.test(form.date) ? await takenSlots(form.date) : [],
    });
  }
  const paymentId = await db.tx(async (t) => {
    const b = await t.run(`INSERT INTO bookings (user_id, service_id, date, slot, mode, notes, amount_paise) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      req.user.id, service.id, form.date, form.slot, MODES[form.mode], form.notes, service.fee_paise);
    return (await t.run(`INSERT INTO payments (user_id, kind, ref_id, amount_paise) VALUES (?, 'booking', ?, ?) RETURNING id`,
      req.user.id, b.id, service.fee_paise)).id;
  });
  res.redirect(`/pay/${paymentId}`);
});

// ---------- Books ----------
router.get('/books/:slug', async (req, res, next) => {
  const book = await db.get('SELECT * FROM books WHERE slug = ? AND active', req.params.slug);
  if (!book) return next();
  res.render('pages/book', { title: book.title, book, states: STATES, form: { name: req.user?.name, phone: req.user?.phone, qty: 1 } });
});

router.post('/books/:slug/buy', requireAuth, async (req, res, next) => {
  const book = await db.get('SELECT * FROM books WHERE slug = ? AND active', req.params.slug);
  if (!book) return next();
  const isPrint = book.format === 'print';
  const form = {
    qty: isPrint ? Math.max(1, Math.min(10, parseInt(req.body.qty, 10) || 1)) : 1,
    name: String(req.body.name || '').trim().slice(0, 100),
    phone: String(req.body.phone || '').trim().slice(0, 20),
    address: String(req.body.address || '').trim().slice(0, 500),
    city: String(req.body.city || '').trim().slice(0, 80),
    state: String(req.body.state || ''),
    pincode: String(req.body.pincode || '').trim(),
  };
  let error = null;
  if (isPrint) {
    if (book.stock < form.qty) error = book.stock ? `Only ${book.stock} copies are in stock.` : 'This book is out of stock.';
    else if (!form.name || !form.address || !form.city) error = 'Enter the full delivery address.';
    else if (!/^[+0-9 \-]{8,20}$/.test(form.phone)) error = 'Enter a phone number for the courier.';
    else if (!STATES.includes(form.state)) error = 'Choose your state.';
    else if (!/^[1-9][0-9]{5}$/.test(form.pincode)) error = 'Enter a 6-digit PIN code.';
  }
  if (error) return res.status(400).render('pages/book', { title: book.title, book, states: STATES, form, error });

  const amount = book.price_paise * form.qty;
  const paymentId = await db.tx(async (t) => {
    const o = await t.run(`INSERT INTO orders (user_id, book_id, qty, amount_paise, ship_name, ship_phone, ship_address, ship_city, ship_state, ship_pincode)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      req.user.id, book.id, form.qty, amount, ...(isPrint ? [form.name, form.phone, form.address, form.city, form.state, form.pincode] : [null, null, null, null, null, null]));
    return (await t.run(`INSERT INTO payments (user_id, kind, ref_id, amount_paise) VALUES (?, 'order', ?, ?) RETURNING id`,
      req.user.id, o.id, amount)).id;
  });
  res.redirect(`/pay/${paymentId}`);
});

// ---------- Payment ----------
function ownPayment(req) {
  return db.get('SELECT * FROM payments WHERE id = ? AND user_id = ?', parseInt(req.params.id, 10) || 0, req.user.id);
}

router.get('/pay/:id', requireAuth, async (req, res, next) => {
  const payment = await ownPayment(req);
  if (!payment) return next();
  const item = await payments.describe(payment);
  let orderId = payment.provider_order_id;
  let gatewayError = null;
  if (payment.status !== 'paid' && payments.razorpayEnabled && !orderId) {
    try {
      orderId = await payments.createRazorpayOrder(payment);
    } catch (e) {
      console.error('[razorpay]', e.message);
      gatewayError = 'The payment gateway did not respond. Reload this page to try again.';
    }
  }
  res.render('pages/pay', {
    title: 'Payment', payment, item, orderId, gatewayError,
    razorpay: payments.razorpayEnabled, demo: payments.demoEnabled, keyId: payments.keyId,
  });
});

router.post('/pay/:id/verify', requireAuth, async (req, res, next) => {
  const payment = await ownPayment(req);
  if (!payment) return next();
  const { razorpay_order_id: oid, razorpay_payment_id: pid, razorpay_signature: sig } = req.body;
  if (!payments.razorpayEnabled || oid !== payment.provider_order_id || !payments.verifyCheckoutSignature(oid, pid, sig)) {
    req.flash('error', 'We could not verify this payment. If money was deducted, it will be confirmed automatically within a few minutes, or refunded by your bank.');
    return res.redirect(`/pay/${payment.id}`);
  }
  const result = await payments.markPaid(payment.id, pid, 'razorpay');
  if (result.changed) payments.notifyPaid(result.payment).catch(() => {});
  res.redirect(`/pay/${payment.id}/done`);
});

router.post('/pay/:id/demo', requireAuth, async (req, res, next) => {
  const payment = await ownPayment(req);
  if (!payment || !payments.demoEnabled) return next();
  const result = await payments.markPaid(payment.id, `demo_${Date.now()}`, 'demo');
  if (result.changed) payments.notifyPaid(result.payment).catch(() => {});
  res.redirect(`/pay/${payment.id}/done`);
});

router.get('/pay/:id/done', requireAuth, async (req, res, next) => {
  const payment = await ownPayment(req);
  if (!payment) return next();
  if (payment.status !== 'paid') return res.redirect(`/pay/${payment.id}`);
  res.render('pages/pay-done', { title: 'Payment received', payment, item: await payments.describe(payment) });
});

module.exports = router;
