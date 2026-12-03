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
  await db.run('UPDATE payments SET provider = ?, provider_order_id = ? WHERE id = ?', 'razorpay', data.id, payment.id);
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

async function describe(payment) {
  if (payment.kind === 'booking') {
    const b = await db.get(`SELECT b.*, s.title FROM bookings b JOIN services s ON s.id = b.service_id WHERE b.id = ?`, payment.ref_id);
    return { title: b ? b.title : 'Booking', line: b ? `${b.date}, ${b.slot} (${b.mode})` : '' };
  }
  const o = await db.get(`SELECT o.*, bk.title FROM orders o JOIN books bk ON bk.id = o.book_id WHERE o.id = ?`, payment.ref_id);
  return { title: o ? o.title : 'Book order', line: o ? `Quantity ${o.qty}` : '' };
}

// Idempotent: safe to call from both the checkout callback and the webhook.
const markPaid = (paymentId, providerPaymentId, provider) =>
  db.tx(async (t) => {
    // Row lock so the checkout callback and the webhook can't both apply it.
    const p = await t.get('SELECT * FROM payments WHERE id = ? FOR UPDATE', paymentId);
    if (!p || p.status === 'paid') return { payment: p, changed: false };
    await t.run(`UPDATE payments SET status = 'paid', provider = ?, provider_payment_id = ?, paid_at = now() WHERE id = ?`,
      provider, providerPaymentId, p.id);
    if (p.kind === 'booking') {
      await t.run(`UPDATE bookings SET status = 'confirmed' WHERE id = ?`, p.ref_id);
    } else {
      const o = await t.get('SELECT * FROM orders WHERE id = ?', p.ref_id);
      await t.run(`UPDATE orders SET status = 'paid' WHERE id = ?`, p.ref_id);
      await t.run(`UPDATE books SET stock = GREATEST(stock - ?, 0) WHERE id = ? AND format = 'print'`, o.qty, o.book_id);
    }
    return { payment: { ...p, status: 'paid' }, changed: true };
  });

async function notifyPaid(payment) {
  const user = await db.get('SELECT name, email FROM users WHERE id = ?', payment.user_id);
  const d = await describe(payment);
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
