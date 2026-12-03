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

module.exports = { rupees, statusLabel, categoryLabels };
