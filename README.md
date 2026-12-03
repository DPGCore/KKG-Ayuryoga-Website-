# KKG AyurYoga – website of Dr. Anup Lata

A complete website for Dr. Anup Lata's Ayurveda and yoga practice (Panipat, Haryana).

**What it includes**
- Pages: Home (with a live Ayurvedic day clock), About (built from her CV), Services & fees, Dinacharya, Books, Contact, Terms, Privacy, Refund policy
- Online booking with fees for: Ayurveda consultation, yoga therapy consultation, Reiki healing with consultation, Ayurveda classes, yoga classes, pre/post-natal yoga, kids yoga, BAMS student teaching, personal dinacharya schedule, 30-day dinacharya programme. Users pick a date and time slot; slots that are already booked are blocked
- Book shop: paperbacks (delivery address, stock tracking) and e-books (PDF download after payment)
- **Razorpay payment gateway** (UPI, cards, netbanking, wallets) with server-side signature checks and a webhook
- Sign up, log in, log out, **forgot password** (emailed reset link, 1 hour, single use), change password, account page with bookings and orders
- Admin panel (`/admin`): earnings, upcoming sessions, bookings, book orders (mark shipped/delivered), payments, edit fees and services, add/edit books, users, contact messages
- Security: bcrypt password hashing, CSRF protection, rate limiting on login/signup/reset, secure session cookies, Helmet security headers with CSP

Stack: Node.js 20+, Express 5, EJS, SQLite (`better-sqlite3`). No build step.

## Run locally

```bash
npm install
cp .env.example .env      # for local testing, you can leave most values empty
npm start                 # http://localhost:3000
npm test                  # end-to-end tests
```

Without Razorpay keys, the payment page shows a **test payment** button (development only), so you can try the full flow. Without SMTP settings, emails are printed to the console and the password reset link is shown on screen (development only).

## Go live

1. **Server**: any host that runs Node.js with a persistent disk (Hostinger Node.js hosting / VPS, Railway, Render, DigitalOcean). The SQLite database is stored in `data/app.db` (or `DATABASE_PATH`); back it up regularly.
2. **Environment variables** (see `.env.example`): `NODE_ENV=production`, `BASE_URL`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
3. **Razorpay**: create an account at razorpay.com and complete KYC. Put the live `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in the environment. Under Webhooks, add `https://your-domain.com/webhooks/razorpay` with events `payment.captured` and `order.paid`, and set `RAZORPAY_WEBHOOK_SECRET`. Razorpay asks for the Terms, Privacy and Refund pages during activation; they are at `/terms`, `/privacy` and `/refund-policy`.
4. **Email**: set `SMTP_*`. For Gmail, turn on 2-step verification and create an App Password; use `smtp.gmail.com`, port `465`.
5. Log in with `ADMIN_EMAIL` and open `/admin` to set the real fees and book prices.

## Editing content
- Profile, experience, education, awards: `src/content.js`
- Fees, service text, books, stock: admin panel at `/admin` (stored in the database)
- E-books: put the PDF in `storage/books/` and enter its file name in the book's admin form
- Colours and fonts: `public/css/style.css`
