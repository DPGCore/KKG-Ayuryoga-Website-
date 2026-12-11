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

Stack: Node.js 20+, Express 5, EJS, Postgres (Neon in production; embedded PGlite for local development and tests). No build step. Deploys to Vercel as an Express app.

## Run locally

```bash
npm install
cp .env.example .env      # for local testing, you can leave most values empty
npm start                 # http://localhost:3000
npm test                  # end-to-end tests (embedded Postgres)
```

Without Razorpay keys, the payment page shows a **test payment** button (development only), so you can try the full flow. Without SMTP settings, emails are printed to the console and the password reset link is shown on screen (development only).

## GitHub Pages (static site)

GitHub Pages can only serve static files, so it gets a static copy of the site built from the same templates and `src/content.js`:
all pages, services with fees, books, the dinacharya clock. Bookings, book orders and the contact form are sent to WhatsApp (+91 88160 09563) with the details filled in.

- Build: `npm run build:static` writes the site to `docs/`.
- Deploy: `.github/workflows/pages.yml` rebuilds and publishes on every push. One-time setup: **Settings → Pages → Source: GitHub Actions**.
  (Alternatively choose **Deploy from a branch → main → /docs**; the committed `docs/` folder is served as is.)
- **Accounts on GitHub Pages (Supabase):** sign-up, log in, forgot / reset password, "My account" (bookings, orders,
  details, password) and, for owners, a list of all clients at `/admin/` (search, sort, CSV download). Bookings made while
  logged in are saved to the client's account as well as sent on WhatsApp. Setup, once:
  1. Create a free project at supabase.com (region Mumbai). In **SQL Editor** run `supabase/setup.sql`.
  2. **Authentication → URL Configuration**: Site URL `https://dpgcore.github.io/KKG-Ayuryoga-Website-/`,
     and add the redirect URL `https://dpgcore.github.io/KKG-Ayuryoga-Website-/**`. Under Sign In / Providers → Email, switch off "Confirm email" (no email verification; new accounts log in straight away).
  3. Put the project URL and the publishable key (Project Settings → API Keys) in `static.config.json` as
     `supabaseUrl` and `supabaseKey`. Both are public browser values; the SQL's row-level security protects the data.
  4. Mobile numbers are not verified; clients enter a valid 10-digit Indian mobile at sign-up.
     Optional paid SMS OTP (set `"smsOtp": true` in static.config.json) uses Twilio: in Supabase **Authentication → Sign In / Providers → Phone**, enable it, choose
     **Twilio Verify**, and enter the Twilio Account SID, Auth Token and Verify Service SID. After sign-up the site asks for
     the 6-digit code; verified mobiles can also log in with an OTP (Log in → Mobile OTP).
  5. After the doctor signs up, run `update public.profiles set is_admin = true where email = 'hitenanup@gmail.com';`
- Razorpay payment needs the Node server (Vercel, below). Once it is live, put its URL in
  `static.config.json` (`"backendUrl": "https://….vercel.app"`) or in the repository variable `BACKEND_URL`. The static site then shows
  Log in / Sign up and a "Book and pay online" button that link to it.

## Go live on Vercel

1. Import the GitHub repo in Vercel (preset **Express**, root `./`) and deploy.
2. Project → **Storage** → **Create Database** → **Neon** → connect it to the project. This sets `DATABASE_URL`; the tables and the services/books are created automatically on the first request.
3. Project → **Settings → Environment Variables**:
   - `NODE_ENV` = `production`
   - `SESSION_SECRET` = a long random string
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`: the admin account is created with these
   - `BASE_URL` = your site address, e.g. `https://kkg-ayuryoga-website-nu.vercel.app`
   - Until Razorpay is set up: `ALLOW_DEMO_PAYMENTS` = `true`
4. **Deployments** → latest → **Redeploy**.
5. **Razorpay**: create an account at razorpay.com and complete KYC. Add `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`, and remove `ALLOW_DEMO_PAYMENTS`. Under Webhooks, add `https://your-domain/webhooks/razorpay` with events `payment.captured` and `order.paid`, and set `RAZORPAY_WEBHOOK_SECRET`. Razorpay asks for the Terms, Privacy and Refund pages during activation; they are at `/terms`, `/privacy` and `/refund-policy`.
6. **Email** (password reset, confirmations): set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`. For Gmail: turn on 2-step verification, create an App Password, and use `smtp.gmail.com`, port `465`.
7. Log in with `ADMIN_EMAIL` and open `/admin` to set the real fees and book prices.

The site also runs on any Node.js host: set `DATABASE_URL` to a Postgres database and run `npm start`.

## Editing content
- Profile, experience, education, awards: `src/content.js`
- Fees, service text, books, stock: admin panel at `/admin` (stored in the database)
- E-books: commit the PDF to `storage/books/` (keep the repo private) and enter its file name in the book's admin form
- Colours and fonts: `public/css/style.css`

## Android app

`android/` is a small Android app that opens the live website in its own window. WhatsApp, email and book store links open in the phone's own apps.

GitHub builds it: the **Build Android app** workflow runs when `android/` changes on `main`, or from the Actions tab with **Run workflow**. Each run publishes the APK as a GitHub Release (`app-v1.0.<run number>`), so the latest app is always on the repository's **Releases** page.

Signing: add these repository secrets (Settings → Secrets and variables → Actions) so every build is signed with the same key and installs as an update:
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Without them the APK is signed with a temporary debug key. Never commit the keystore.

## Licence

Copyright (c) 2026 DPGCore and Dr. Anup Lata (KKG AyurYoga). All rights reserved.
The website code and design are owned by DPGCore; the content (text, photo, name and logo) is owned by Dr. Anup Lata. This is not open-source software: see [LICENSE](LICENSE).
