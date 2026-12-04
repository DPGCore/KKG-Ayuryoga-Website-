const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

const rupees = (paise) => inr.format(Math.round(paise) / 100);

const statusLabels = {
  pending_payment: 'Awaiting payment',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  paid: 'Paid',
  shipped: 'Shipped',
  delivered: 'Delivered',
};

const statusLabel = (s) => statusLabels[s] || s;

const categoryLabels = {
  consultation: 'Consultations',
  teaching: 'Classes & teaching',
  dinacharya: 'Dinacharya schedules',
};

// One line under each category heading (home and services pages).
const categoryIntros = {
  consultation: 'One-to-one sessions for a health concern. Ayurveda consultations are held by WhatsApp chat or voice call.',
  teaching: 'Monthly classes in Ayurveda and yoga, for adults, mothers-to-be, children and BAMS students.',
  dinacharya: 'A written daily routine built around your body type, work hours and the season.',
};

// Date/time in India, e.g. "3 Dec 2026, 8:45 pm" (or just the date).
const fmtDate = (d, withTime = true) => {
  if (!d) return '';
  const opts = { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' };
  if (withTime) Object.assign(opts, { hour: 'numeric', minute: '2-digit' });
  return new Date(d).toLocaleString('en-IN', opts);
};

module.exports = { rupees, statusLabel, categoryLabels, categoryIntros, fmtDate };
