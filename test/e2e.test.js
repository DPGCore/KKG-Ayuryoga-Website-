// End-to-end flow test: node --test test/
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kkg-'));
// Uses embedded PGlite; set TEST_DATABASE_URL to run against a real Postgres instead.
process.env.PGLITE_DIR = 'memory';
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;
process.env.ADMIN_EMAIL = 'admin@example.com';
process.env.ADMIN_PASSWORD = 'adminpass123';
process.env.NODE_ENV = 'test';
delete process.env.RAZORPAY_KEY_ID;
delete process.env.SMTP_HOST;

const app = require('../server');
let server, base;

before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); }); }));
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  async function req(url, opts = {}) {
    const res = await fetch(base + url, { redirect: 'manual', ...opts, headers: { ...(opts.headers || {}), cookie } });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const body = await res.text();
    return { status: res.status, location: res.headers.get('location'), body };
  }
  async function csrf(url) {
    const r = await req(url);
    const m = r.body.match(/name="_csrf" value="([a-f0-9]+)"/);
    assert.ok(m, `csrf token on ${url}`);
    return m[1];
  }
  async function post(url, data, from = url) {
    const _csrf = await csrf(from);
    return req(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _csrf, ...data }).toString() });
  }
  return { req, post };
}

const user = { name: 'Asha Verma', email: 'asha@example.com', phone: '9876543210', password: 'secret123', confirm: 'secret123' };
const future = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

test('rejects posts without CSRF token', async () => {
  const c = client();
  const r = await c.req('/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=a&password=b' });
  assert.strictEqual(r.status, 403);
});

test('signup, logout, login', async () => {
  const c = client();
  let r = await c.post('/signup', { ...user, confirm: 'nope' });
  assert.strictEqual(r.status, 400);
  assert.match(r.body, /do not match/);
  r = await c.post('/signup', user);
  assert.strictEqual(r.status, 302);
  assert.strictEqual(r.location, '/account');
  r = await c.req('/account');
  assert.match(r.body, /Namaste, Asha/);
  r = await c.post('/logout', {}, '/account');
  assert.strictEqual(r.status, 302);
  r = await c.req('/account');
  assert.strictEqual(r.location, '/login');
  r = await c.post('/login', { email: user.email, password: 'wrong' });
  assert.strictEqual(r.status, 401);
  r = await c.post('/login', { email: user.email, password: user.password });
  assert.strictEqual(r.location, '/account');
});

test('duplicate signup is refused', async () => {
  const c = client();
  const r = await c.post('/signup', user);
  assert.strictEqual(r.status, 400);
  assert.match(r.body, /already exists/);
});

test('forgot password and reset', async () => {
  const c = client();
  let r = await c.post('/forgot-password', { email: user.email });
  const m = r.body.match(/reset-password\/([a-f0-9]{64})/);
  assert.ok(m, 'dev reset link shown');
  const token = m[1];
  r = await c.post(`/reset-password/${token}`, { password: 'short', confirm: 'short' });
  assert.strictEqual(r.status, 400);
  r = await c.post(`/reset-password/${token}`, { password: 'newpass456', confirm: 'newpass456' });
  assert.strictEqual(r.location, '/account');
  r = await c.req(`/reset-password/${token}`);
  assert.match(r.body, /expired or was already used/);
  const c2 = client();
  r = await c2.post('/login', { email: user.email, password: 'newpass456' });
  assert.strictEqual(r.location, '/account');
  // unknown email shows the same page (no account enumeration)
  r = await c2.post('/forgot-password', { email: 'nobody@example.com' });
  assert.match(r.body, /Check your email/);
});

test('booking a service, paying, slot becomes taken', async () => {
  const c = client();
  await c.post('/login', { email: user.email, password: 'newpass456' });
  let r = await c.post('/services/ayurveda-consultation/book', { date: future, slot: '09:00', mode: 'online', notes: 'Acidity' }, '/services/ayurveda-consultation');
  assert.strictEqual(r.status, 302);
  assert.match(r.location, /^\/pay\/\d+$/);
  const payUrl = r.location;
  r = await c.req(payUrl);
  assert.match(r.body, /Complete test payment/);
  assert.match(r.body, /₹1,000/);
  r = await c.post(`${payUrl}/demo`, {}, payUrl);
  assert.strictEqual(r.location, `${payUrl}/done`);
  r = await c.req(`${payUrl}/done`);
  assert.match(r.body, /Payment received/);
  r = await c.req('/account');
  assert.match(r.body, /Confirmed/);
  r = await c.req(`/api/slots?date=${future}`);
  assert.deepStrictEqual(JSON.parse(r.body).taken, ['09:00']);
  r = await c.post('/services/yoga-consultation/book', { date: future, slot: '09:00', mode: 'online' }, '/services/yoga-consultation');
  assert.strictEqual(r.status, 400);
  assert.match(r.body, /just booked/);
});

test('another user cannot see my payment', async () => {
  const c = client();
  await c.post('/signup', { ...user, email: 'other@example.com' });
  const r = await c.req('/pay/1');
  assert.strictEqual(r.status, 404);
});

test('buying a print book, stock decreases, admin can ship', async () => {
  // The site sells e-books only; the server still supports paperbacks, so test that with one.
  await require('../src/db').run(`INSERT INTO books (slug, title, publisher, language, format, description, price_paise, stock)
    VALUES ('activity-book-swasthavritta', 'Activity Book of Swasthavritta', 'Test', 'English', 'print', 'Test book', 30000, 25)
    ON CONFLICT (slug) DO NOTHING`);
  const c = client();
  await c.post('/login', { email: user.email, password: 'newpass456' });
  let r = await c.post('/books/activity-book-swasthavritta/buy', { qty: 2, name: 'Asha', phone: '9876543210', address: '12 Model Town', city: 'Panipat', state: 'Haryana', pincode: '12345' }, '/books/activity-book-swasthavritta');
  assert.strictEqual(r.status, 400);
  assert.match(r.body, /6-digit PIN/);
  r = await c.post('/books/activity-book-swasthavritta/buy', { qty: 2, name: 'Asha', phone: '9876543210', address: '12 Model Town', city: 'Panipat', state: 'Haryana', pincode: '132103' }, '/books/activity-book-swasthavritta');
  const payUrl = r.location;
  r = await c.req(payUrl);
  assert.match(r.body, /₹600/);
  await c.post(`${payUrl}/demo`, {}, payUrl);
  r = await c.req('/books/activity-book-swasthavritta');
  assert.match(r.body, /max="10"/);
  const db = require('../src/db');
  assert.strictEqual((await db.get("SELECT stock FROM books WHERE slug='activity-book-swasthavritta'")).stock, 23);

  const admin = client();
  r = await admin.post('/login', { email: 'admin@example.com', password: 'adminpass123' });
  r = await admin.req('/admin');
  assert.strictEqual(r.status, 200);
  assert.match(r.body, /₹1,600/);
  r = await admin.req('/admin/orders');
  const orderId = r.body.match(/action="\/admin\/orders\/(\d+)"/)[1];
  r = await admin.post(`/admin/orders/${orderId}`, { status: 'shipped' }, '/admin/orders');
  assert.strictEqual(r.location, '/admin/orders');
  r = await c.req('/account');
  assert.match(r.body, /Shipped/);
  // normal users get 404 on admin
  r = await c.req('/admin');
  assert.strictEqual(r.status, 404);
});

test('admin edits a fee', async () => {
  const admin = client();
  await admin.post('/login', { email: 'admin@example.com', password: 'adminpass123' });
  let r = await admin.req('/admin/services');
  const id = r.body.match(/action="\/admin\/services\/(\d+)"/)[1];
  r = await admin.post(`/admin/services/${id}`, { title: 'Ayurveda consultation', fee: '650', duration: '45 minutes', summary: 'S', details: 'D', active: '1' }, '/admin/services');
  r = await admin.req('/services');
  assert.match(r.body, /₹650/);
});

test('razorpay signature helpers', () => {
  process.env.RAZORPAY_KEY_SECRET = 'x';
  const crypto2 = require('crypto');
  const sig = crypto2.createHmac('sha256', 'whsec').update('{"a":1}').digest('hex');
  delete require.cache[require.resolve('../src/lib/payments')];
  process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec';
  const p = require('../src/lib/payments');
  assert.ok(p.verifyWebhookSignature(Buffer.from('{"a":1}'), sig));
  assert.ok(!p.verifyWebhookSignature(Buffer.from('{"a":2}'), sig));
  assert.ok(crypto.randomBytes); // keep import used
});
