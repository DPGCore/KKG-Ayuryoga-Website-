// Razorpay payment gateway (UPI, cards, netbanking, wallets).
// Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to take real payments.
const crypto = require('crypto');
const db = require('../db');
const { sendMail } = require('./mailer');
const { profile } = require('../content');
const { rupees } = require('./format');

const keyId = process.env.RAZORPAY_KEY_ID || '';
const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';

const razorpayEnabled = Boolean(keyId && keySecret);
// Test checkout without a gateway: only outside production, or when explicitly allowed.
const demoEnabled =
  !razorpayEnabled && (process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_PAYMENTS === 'true');

async function createRazorpayOrder(payment) {
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64'),
    },
    body: JSON.stringify({
      amount: payment.amount_paise,
      currency: payment.currency,
      receipt: `pay_${payment.id}`,
      notes: { kind: payment.kind, ref_id: String(payment.ref_id), payment_id: String(payment.id) },
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.description || 'Could not create Razorpay order');
  db.prepare('UPDATE payments SET provider = ?, provider_order_id = ? WHERE id = ?').run('razorpay', data.id, payment.id);
  return data.id;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function verifyCheckoutSignature(orderId, paymentId, signature) {
  const expected = crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqual(expected, signature || '');
}

function verifyWebhookSignature(rawBody, signature) {
  if (!webhookSecret) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return safeEqual(expected, signature || '');
}

function describe(payment) {
  if (payment.kind === 'booking') {
    const b = db.prepare(`SELECT b.*, s.title FROM bookings b JOIN services s ON s.id = b.service_id WHERE b.id = ?`).get(payment.ref_id);
    return { title: b ? b.title : 'Booking', line: b ? `${b.date}, ${b.slot} (${b.mode})` : '' };
  }
  const o = db.prepare(`SELECT o.*, bk.title FROM orders o JOIN books bk ON bk.id = o.book_id WHERE o.id = ?`).get(payment.ref_id);
  return { title: o ? o.title : 'Book order', line: o ? `Quantity ${o.qty}` : '' };
}

// Idempotent: safe to call from both the checkout callback and the webhook.
const markPaid = db.transaction((paymentId, providerPaymentId, provider) => {
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
  if (!p || p.status === 'paid') return { payment: p, changed: false };
  db.prepare(`UPDATE payments SET status = 'paid', provider = ?, provider_payment_id = ?, paid_at = datetime('now') WHERE id = ?`)
    .run(provider, providerPaymentId, p.id);
  if (p.kind === 'booking') {
    db.prepare(`UPDATE bookings SET status = 'confirmed' WHERE id = ?`).run(p.ref_id);
  } else {
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(p.ref_id);
    db.prepare(`UPDATE orders SET status = 'paid' WHERE id = ?`).run(p.ref_id);
    db.prepare(`UPDATE books SET stock = MAX(stock - ?, 0) WHERE id = ? AND format = 'print'`).run(o.qty, o.book_id);
  }
  return { payment: { ...p, status: 'paid' }, changed: true };
});

async function notifyPaid(payment) {
  const user = db.prepare('SELECT name, email FROM users WHERE id = ?').get(payment.user_id);
  const d = describe(payment);
  const amount = rupees(payment.amount_paise);
  await sendMail({
    to: user.email,
    subject: `Payment received – ${d.title}`,
    text: `Namaste ${user.name},\n\nWe have received your payment of ${amount} for ${d.title}. ${d.line}\n\nYou can see the details in your account.\n\n${profile.name}\n${profile.phone}`,
  });
  const admin = process.env.ADMIN_EMAIL;
  if (admin) {
    await sendMail({
      to: admin,
      subject: `New paid ${payment.kind}: ${d.title}`,
      text: `${user.name} (${user.email}) paid ${amount} for ${d.title}. ${d.line}`,
    });
  }
}

module.exports = {
  keyId,
  razorpayEnabled,
  demoEnabled,
  createRazorpayOrder,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  markPaid,
  notifyPaid,
  describe,
};
