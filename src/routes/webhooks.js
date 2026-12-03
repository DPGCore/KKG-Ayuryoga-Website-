const express = require('express');
const db = require('../db');
const payments = require('../lib/payments');

const router = express.Router();

// Configure in Razorpay Dashboard → Webhooks: URL https://<your-domain>/webhooks/razorpay,
// events payment.captured and order.paid, secret = RAZORPAY_WEBHOOK_SECRET.
router.post('/razorpay', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
  if (!payments.verifyWebhookSignature(req.body, req.get('x-razorpay-signature'))) {
    return res.status(400).send('invalid signature');
  }
  let event;
  try {
    event = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).send('bad json');
  }
  const entity = event?.payload?.payment?.entity;
  if (entity && ['payment.captured', 'order.paid'].includes(event.event)) {
    const p = await db.get('SELECT * FROM payments WHERE provider_order_id = ?', entity.order_id);
    if (p && entity.amount === p.amount_paise) {
      const result = await payments.markPaid(p.id, entity.id, 'razorpay');
      if (result.changed) payments.notifyPaid(result.payment).catch(() => {});
    }
  }
  res.json({ ok: true });
});

module.exports = router;
