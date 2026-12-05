// Accounts for the static (GitHub Pages) site, using Supabase Auth.
// Sign-up, log in, forgot / reset password, "My account" and a simple admin list.
(function () {
  'use strict';
  function niceDate(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return d || '';
    return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function niceTime(t) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); if (!m) return t || '';
    var h = +m[1]; return (h % 12 || 12) + ':' + m[2] + ' ' + (h < 12 ? 'am' : 'pm');
  }
  var body = document.body;
  var smsOtp = body.getAttribute('data-sms-otp') === '1';
  if (!window.supabase || !body.getAttribute('data-sb-url')) return;
  var sb = window.supabase.createClient(body.getAttribute('data-sb-url'), body.getAttribute('data-sb-key'), {
    auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true },
  });

  // Site root, worked out from this script's own URL (…/js/auth.js).
  var script = document.querySelector('script[src*="js/auth.js"]');
  var home = new URL('../', script ? script.src : location.href).href;
  var page = function (p) { return home + p + '/'; };
  var fmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  var rupees = function (paise) { return fmt.format((paise || 0) / 100); };
  var statusLabels = { new: 'Requested', confirmed: 'Confirmed', paid: 'Paid', completed: 'Completed', cancelled: 'Cancelled' };
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function say(root, text, type) {
    var el = $('[data-msg]', root);
    if (!el) return;
    el.hidden = !text;
    el.className = 'notice notice-' + (type || 'info');
    el.textContent = text || '';
  }
  function busy(form, on) {
    var b = $('button[type=submit]', form);
    if (b) { b.disabled = on; b.setAttribute('aria-busy', String(on)); }
  }
  function friendly(err) {
    var m = (err && err.message) || 'Something went wrong. Please try again.';
    if (/invalid login credentials/i.test(m)) return 'Email or password is incorrect.';
    if (/email not confirmed/i.test(m)) return 'Your account is created but not yet active. Please try logging in again in a minute, or contact us on WhatsApp.';
    if (/already registered|already been registered/i.test(m)) return 'An account with this email already exists. Log in instead, or reset your password.';
    if (/rate limit|too many/i.test(m)) return 'Too many attempts. Please wait a few minutes and try again.';
    if (/phone provider|unsupported phone|sms provider/i.test(m)) return 'SMS verification is not switched on yet. Please log in with email, or contact us on WhatsApp.';
    if (/token has expired|invalid.*(otp|token)|otp.*(expired|invalid)/i.test(m)) return 'The code is wrong or has expired. Check the SMS, or ask for a new code.';
    if (/signups not allowed|user not found/i.test(m)) return 'This mobile is not verified on any account. Log in with email, then verify your mobile in My account.';
    if (/phone.*(exists|already|registered)/i.test(m)) return 'This mobile number is already used by another account.';
    if (/only request this after (\d+)/i.test(m)) return 'Please wait ' + m.match(/after (\d+)/i)[1] + ' seconds before asking for another code.';
    var blocked = /signup_blocked_until (\d{4}-\d{2}-\d{2})/.exec(m);
    if (blocked) return 'An account with this email or mobile number was deleted. You can sign up again from ' + new Date(blocked[1] + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) + '. For help, contact us on WhatsApp.';
    if (/database error saving new user/i.test(m)) return 'This account could not be created. If it was deleted in the last year, you can sign up again one year after it was deleted. For help, contact us on WhatsApp.';
    if (/failed to fetch|network/i.test(m)) return 'No connection to the server. Check your internet and try again.';
    return m;
  }
  function validPhone(v) { return /^(\+?91[\s-]?|0)?[6-9]\d{9}$/.test(String(v).replace(/[\s-]/g, '')); }
  // Indian mobile in E.164 form (+91XXXXXXXXXX), as Supabase and Twilio expect.
  function e164(v) { var d = String(v).replace(/\D/g, ''); return '+91' + d.slice(-10); }
  function pretty(p) { var d = String(p || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? '+91 ' + d.slice(0, 5) + ' ' + d.slice(5) : (p || ''); }

  // Two-step "send code / enter code" widget shared by mobile verification and OTP login.
  function otpFlow(root, o) {
    var send = $('[data-step="send"]', root), code = $('[data-step="code"]', root);
    var resend = $('[data-resend]', code), timer = $('[data-timer]', code), phone = '', left = 0, tick;
    function countdown() {
      left = 60; resend.disabled = true; clearInterval(tick);
      timer.textContent = '(in 60 s)';
      tick = setInterval(function () {
        left--; timer.textContent = left > 0 ? '(in ' + left + ' s)' : '';
        if (left <= 0) { clearInterval(tick); resend.disabled = false; }
      }, 1000);
    }
    function sendCode(form) {
      busy(form, true); say(send, ''); say(code, '');
      return o.send(phone).then(function (r) {
        if (r && r.error) throw r.error;
        $('[data-sent-to]', code).textContent = pretty(phone);
        send.hidden = true; code.hidden = false; code.elements.code.value = ''; code.elements.code.focus();
        countdown();
        return true;
      }).catch(function (err) { say(code.hidden ? send : code, friendly(err), 'error'); return false; })
        .then(function (ok) { busy(form, false); return ok; });
    }
    send.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!validPhone(send.elements.phone.value)) return say(send, 'Enter a valid 10-digit Indian mobile number.', 'error');
      phone = e164(send.elements.phone.value);
      sendCode(send);
    });
    resend.addEventListener('click', function () {
      sendCode(code).then(function (ok) { if (ok) say(code, 'A new code is on its way.', 'success'); });
    });
    $('[data-change]', code).addEventListener('click', function () { clearInterval(tick); code.hidden = true; send.hidden = false; say(send, ''); send.elements.phone.focus(); });
    code.addEventListener('submit', function (e) {
      e.preventDefault(); busy(code, true); say(code, '');
      o.verify(phone, code.elements.code.value.trim()).then(function (r) {
        if (r && r.error) throw r.error;
        return o.done();
      }).catch(function (err) { say(code, friendly(err), 'error'); busy(code, false); });
    });
    return { setPhone: function (v) { send.elements.phone.value = v ? pretty(v).replace('+91 ', '') : ''; } };
  }
  function cell(tr, text) { var td = document.createElement('td'); td.textContent = text == null ? '' : text; tr.appendChild(td); return td; }
  function statusCell(tr, s) {
    var td = cell(tr, ''); var span = document.createElement('span');
    span.className = 'status status-' + s; span.textContent = statusLabels[s] || s; td.appendChild(span); return td;
  }
  function when(d) { return new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }

  var profileCache = null;
  function loadProfile(user) {
    if (!profileCache) {
      profileCache = sb.from('profiles').select('name, email, phone, phone_verified, is_admin, created_at').eq('id', user.id).maybeSingle()
        .then(function (r) { return r.data || { name: (user.user_metadata || {}).name || '', email: user.email, phone: (user.user_metadata || {}).phone || '', phone_verified: false, is_admin: false }; });
    }
    return profileCache;
  }

  // ---------- Header: Log in / Sign up vs My account ----------
  function paintNav(session) {
    $$('[data-auth-in]').forEach(function (el) { el.hidden = !session; });
    $$('[data-auth-out]').forEach(function (el) { el.hidden = !!session; });
    $$('[data-auth-admin]').forEach(function (el) { el.hidden = true; });
    if (session) loadProfile(session.user).then(function (p) { $$('[data-auth-admin]').forEach(function (el) { el.hidden = !p.is_admin; }); });
  }

  // ---------- Booking / order forms save to the account when logged in ----------
  window.kkgSaveRequest = function (form) {
    return sb.auth.getSession().then(function (r) {
      if (!r.data.session) return null;
      var details = {};
      $$('input, select, textarea', form).forEach(function (el) { if (el.name && String(el.value).trim()) details[el.name] = String(el.value).trim(); });
      var qty = parseInt(details.Copies || '1', 10) || 1;
      var amount = Number(form.getAttribute('data-amount')) * (form.getAttribute('data-kind') === 'order' ? qty : 1);
      return sb.from('requests').insert({
        kind: form.getAttribute('data-kind'), item_slug: form.getAttribute('data-slug'),
        item_title: form.getAttribute('data-title'), details: details, amount_paise: amount,
      });
    });
  };

  // ---------- Sign up ----------
  var signup = $('[data-auth="signup"]');
  if (signup) signup.addEventListener('submit', function (e) {
    e.preventDefault(); say(signup, '');
    var f = signup.elements;
    if (!validPhone(f.phone.value)) return say(signup, 'Enter a valid 10-digit Indian mobile number.', 'error');
    busy(signup, true);
    // A deleted account's email and mobile can sign up again only one year after deletion.
    sb.rpc('signup_blocked_until', { p_email: f.email.value.trim(), p_phone: e164(f.phone.value) }).then(function (b) {
      if (b && !b.error && b.data) throw new Error('signup_blocked_until ' + new Date(new Date(b.data).getTime() + 330 * 60000).toISOString().slice(0, 10));
    }).then(function () { return sb.auth.signUp({
      email: f.email.value.trim(), password: f.password.value,
      options: { data: { name: f.name.value.trim(), phone: e164(f.phone.value) }, emailRedirectTo: page('account') },
    }); }).then(function (r) {
      if (r.error) throw r.error;
      if (r.data.session) { location.href = smsOtp ? page('verify-phone') + '?new=1' : page('account'); return; }
      if (r.data.user && r.data.user.identities && r.data.user.identities.length === 0) {
        throw new Error('already registered');
      }
      // No email verification: log the new account straight in.
      return sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value }).then(function (x) {
        if (x.error) throw x.error;
        location.href = smsOtp ? page('verify-phone') + '?new=1' : page('account');
      });
    }).catch(function (err) { say(signup, friendly(err), 'error'); }).then(function () { busy(signup, false); });
  });

  // ---------- Show / hide password ----------
  $$('[data-show-pass]').forEach(function (b) {
    b.addEventListener('click', function () {
      var input = document.getElementById(b.getAttribute('aria-controls')), show = input.type === 'password';
      input.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(show));
    });
  });

  // ---------- Log in ----------
  var login = $('[data-auth="login"]');
  if (login) {
    var nextPage = new URLSearchParams(location.search).get('next');
    var nextNotes = { account: 'Log in to see your bookings and details.', admin: 'Log in with an owner account to open the admin page.', 'verify-phone': 'Log in to verify your mobile number.' };
    if (nextNotes[nextPage]) $('[data-next-note]').textContent = nextNotes[nextPage];
  }
  // Log in and Sign up pages: say so if this visitor is already logged in.
  if ($('[data-already]')) sb.auth.getSession().then(function (r) {
    var ses = r.data.session; if (!ses) return;
    $('[data-already-email]').textContent = ses.user.email; $('[data-already]').hidden = false;
  });
  if (login) login.addEventListener('submit', function (e) {
    e.preventDefault(); busy(login, true); say(login, '');
    sb.auth.signInWithPassword({ email: login.elements.email.value.trim(), password: login.elements.password.value })
      .then(function (r) {
        if (r.error) throw r.error;
        var next = new URLSearchParams(location.search).get('next');
        location.href = page(/^(account|admin|verify-phone)$/.test(next || '') ? next : 'account');
      })
      .catch(function (err) { say(login, friendly(err), 'error'); busy(login, false); });
  });

  // ---------- Log in with mobile OTP ----------
  $$('[data-tab]').forEach(function (tab) {
    tab.addEventListener('click', function () {
      $$('[data-tab]').forEach(function (t) {
        var on = t === tab; t.setAttribute('aria-selected', String(on));
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
      });
    });
  });
  var loginOtp = $('[data-auth="login-otp"]');
  if (loginOtp) otpFlow(loginOtp, {
    send: function (phone) { return sb.auth.signInWithOtp({ phone: phone, options: { shouldCreateUser: false } }); },
    verify: function (phone, token) { return sb.auth.verifyOtp({ phone: phone, token: token, type: 'sms' }); },
    done: function () {
      var next = new URLSearchParams(location.search).get('next');
      location.href = page(/^(account|admin|verify-phone)$/.test(next || '') ? next : 'account');
    },
  });

  // ---------- Verify mobile (after sign-up, or from My account) ----------
  var verify = $('[data-auth="verify-phone"]');
  if (verify) {
    var vflow = otpFlow(verify, {
      send: function (phone) { return sb.auth.updateUser({ phone: phone }); },
      verify: function (phone, token) { return sb.auth.verifyOtp({ phone: phone, token: token, type: 'phone_change' }); },
      done: function () {
        profileCache = null;
        say($('[data-step="code"]', verify), 'Mobile verified. Taking you to your account…', 'success');
        setTimeout(function () { location.href = page('account'); }, 1000);
      },
    });
    requireUser('verify-phone', verify, function (user) {
      return loadProfile(user).then(function (p) {
        vflow.setPhone(p.phone);
        var first = $('[data-step="send"]', verify);
        if (p.phone_verified) say(first, 'Your mobile ' + pretty(p.phone) + ' is already verified. To change it, enter the new number.', 'success');
        else if (new URLSearchParams(location.search).get('new')) say(first, 'Account created. One last step: verify your mobile number.', 'success');
      });
    });
  }

  // ---------- Forgot password ----------
  var forgot = $('[data-auth="forgot"]');
  if (forgot) forgot.addEventListener('submit', function (e) {
    e.preventDefault(); busy(forgot, true);
    sb.auth.resetPasswordForEmail(forgot.elements.email.value.trim(), { redirectTo: page('reset-password') })
      .then(function (r) {
        if (r.error) throw r.error;
        say(forgot, 'If an account exists for this email, a reset link is on its way. The link works once and expires in one hour.', 'success');
      })
      .catch(function (err) { say(forgot, friendly(err), 'error'); })
      .then(function () { busy(forgot, false); });
  });

  // ---------- Reset password (from the email link) ----------
  var reset = $('[data-auth="reset"]');
  if (reset) {
    var hashError = new URLSearchParams(location.hash.slice(1)).get('error_description');
    if (hashError) say(reset, 'This reset link is invalid or has expired. Ask for a new one from "Forgot password".', 'error');
    reset.addEventListener('submit', function (e) {
      e.preventDefault();
      if (reset.elements.password.value !== reset.elements.confirm.value) return say(reset, 'The two passwords do not match.', 'error');
      busy(reset, true);
      sb.auth.getSession().then(function (r) {
        if (!r.data.session) throw new Error('This reset link is invalid or has expired. Ask for a new one from "Forgot password".');
        return sb.auth.updateUser({ password: reset.elements.password.value });
      }).then(function (r) {
        if (r.error) throw r.error;
        say(reset, 'Password changed. Taking you to your account…', 'success');
        setTimeout(function () { location.href = page('account'); }, 1200);
      }).catch(function (err) { say(reset, friendly(err), 'error'); busy(reset, false); });
    });
  }

  // ---------- Pages that need a logged-in user ----------
  function requireUser(name, root, then) {
    sb.auth.getSession().then(function (r) {
      if (!r.data.session) { location.replace(page('login') + '?next=' + name); return; }
      return then(r.data.session.user);
    }).catch(function (err) { say(root, friendly(err), 'error'); });
  }
  function ready(root) { $('[data-loading]', root).hidden = true; $('[data-ready]', root).hidden = false; }

  var account = $('[data-auth="account"]');
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function istToday() { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); }
  function dateTile(iso) {
    var t = el('span', 'ac-tile');
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) {
      var d = new Date(iso + 'T00:00:00');
      t.appendChild(el('span', 'ac-tile-m', d.toLocaleDateString('en-IN', { month: 'short' })));
      t.appendChild(el('span', 'ac-tile-d', String(d.getDate())));
      t.appendChild(el('span', 'ac-tile-w', d.toLocaleDateString('en-IN', { weekday: 'short' })));
    } else t.appendChild(el('span', 'ac-tile-m', 'Date to fix'));
    return t;
  }
  // A booking saved here was sent on WhatsApp; "new" means not yet marked otherwise.
  var bookingStatus = { new: 'Sent on WhatsApp', confirmed: 'Confirmed', paid: 'Paid', completed: 'Completed', cancelled: 'Cancelled' };
  function item(r, kind) {
    var d = r.details || {}, li = el('li', 'ac-item');
    li.appendChild(kind === 'order' ? el('span', 'ac-tile ac-tile-book', 'Book') : dateTile(d.Date));
    var text = el('div', 'ac-item-text');
    text.appendChild(el('p', 'ac-item-title', r.item_title));
    var meta = el('p', 'ac-item-meta');
    if (kind === 'booking') {
      [niceTime(d.Time), d.Mode, rupees(r.amount_paise)].filter(Boolean).forEach(function (t) { meta.appendChild(el('span', '', t)); });
    } else {
      [d.Copies ? 'Paperback, ' + d.Copies + (d.Copies === '1' ? ' copy' : ' copies') : 'E-book', rupees(r.amount_paise), 'Ordered ' + niceDate(String(r.created_at).slice(0, 10))]
        .forEach(function (t) { meta.appendChild(el('span', '', t)); });
    }
    text.appendChild(meta); li.appendChild(text);
    var s = el('span', 'status status-' + r.status, (kind === 'booking' ? bookingStatus : statusLabels)[r.status] || r.status);
    li.appendChild(s);
    return li;
  }
  if (account) requireUser('account', account, function (user) {
    return Promise.all([loadProfile(user), sb.from('requests').select('*').order('created_at', { ascending: false })]).then(function (res) {
      var p = res[0], rows = (res[1].data || []);
      if (res[1].error) throw res[1].error;
      var name = (p.name || '').trim();
      $('[data-first-name]', account).textContent = name.split(' ')[0] || 'friend';
      $('[data-initials]', account).textContent = (name || user.email).split(/\s+/).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
      $('[data-contact]', account).textContent = user.email;
      var ph = $('[data-phone-line]', account); ph.hidden = !p.phone; ph.textContent = pretty(p.phone);
      var since = $('[data-since]', account), joined = p.created_at || user.created_at;
      since.hidden = !joined;
      if (joined) since.textContent = 'Member since ' + new Date(joined).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      $('[data-auth-admin]', account).hidden = !p.is_admin;
      var form = $('[data-profile]', account);
      form.elements.name.value = p.name || '';
      form.elements.phone.value = p.phone ? pretty(p.phone).replace('+91 ', '') : '';
      $('[data-email]', form).value = user.email;

      var today = istToday();
      var bookings = rows.filter(function (r) { return r.kind === 'booking'; });
      var isUpcoming = function (r) { var d = (r.details || {}).Date; return r.status !== 'cancelled' && r.status !== 'completed' && (!/^\d{4}-\d{2}-\d{2}$/.test(d || '') || d >= today); };
      var key = function (r) { var d = r.details || {}; return (d.Date || '9999') + ' ' + (d.Time || ''); };
      var upcoming = bookings.filter(isUpcoming).sort(function (a, b) { return key(a) < key(b) ? -1 : 1; });
      var past = bookings.filter(function (r) { return !isUpcoming(r); }).sort(function (a, b) { return key(a) < key(b) ? 1 : -1; });
      $('[data-empty="booking"]', account).hidden = bookings.length > 0;
      [['upcoming', upcoming], ['past', past]].forEach(function (g) {
        $('[data-group="' + g[0] + '"]', account).hidden = g[1].length === 0;
        var ul = $('[data-list="' + g[0] + '"]', account); ul.textContent = '';
        g[1].forEach(function (r) { ul.appendChild(item(r, 'booking')); });
      });

      var next = upcoming.filter(function (r) { return /^\d{4}-\d{2}-\d{2}$/.test((r.details || {}).Date || ''); })[0];
      var nb = $('[data-next]', account); nb.hidden = !next;
      if (next) {
        var nd = next.details || {};
        var tile = $('[data-next-date]', account); tile.textContent = ''; tile.appendChild(dateTile(nd.Date));
        $('[data-next-title]', account).textContent = next.item_title;
        var long = new Date(nd.Date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
        $('[data-next-when]', account).textContent = [nd.Date === today ? 'Today, ' + long : long, niceTime(nd.Time), nd.Mode].filter(Boolean).join(', ');
        $('[data-next-wa]', account).href = 'https://wa.me/' + body.getAttribute('data-wa') + '?text=' + encodeURIComponent(
          'Namaste Dr. Anup Lata, this is ' + (name || user.email) + '. About my booking (#' + next.id + '): ' + next.item_title + ' on ' + niceDate(nd.Date) + (nd.Time ? ' at ' + niceTime(nd.Time) : '') + '.');
      }

      var orders = rows.filter(function (r) { return r.kind === 'order'; });
      $('[data-section="order"]', account).hidden = orders.length === 0;
      var ol = $('[data-list="order"]', account); ol.textContent = '';
      orders.forEach(function (r) { ol.appendChild(item(r, 'order')); });
      ready(account);
    });
  });
  if (account) {
    $('[data-logout]', account).addEventListener('click', function () { sb.auth.signOut().then(function () { location.href = home; }); });
    $('[data-profile]', account).addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target;
      if (!smsOtp && !validPhone(f.elements.phone.value)) return say(account, 'Enter a valid 10-digit Indian mobile number.', 'error');
      busy(f, true);
      var me;
      sb.auth.getUser().then(function (r) {
        me = r.data.user;
        return sb.from('profiles').update({ name: f.elements.name.value.trim() }).eq('id', me.id);
      }).then(function (r) {
        if (r.error) throw r.error;
        return smsOtp ? r : sb.rpc('update_my_phone', { new_phone: e164(f.elements.phone.value) });
      }).then(function (r) {
        if (r.error) throw r.error;
        profileCache = null;
        return loadProfile(me);
      }).then(function (p) {
        $('[data-first-name]', account).textContent = f.elements.name.value.trim().split(' ')[0];
        var ph = $('[data-phone-line]', account); ph.hidden = !p.phone; ph.textContent = pretty(p.phone);
        say(account, 'Your details are saved.', 'success');
      }).catch(function (err) { say(account, friendly(err), 'error'); }).then(function () { busy(f, false); });
    });
    $('[data-password]', account).addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target; busy(f, true);
      sb.auth.updateUser({ password: f.elements.password.value }).then(function (r) {
        if (r.error) throw r.error; f.reset(); say(account, 'Password changed.', 'success');
      }).catch(function (err) { say(account, friendly(err), 'error'); }).then(function () { busy(f, false); });
    });
  }

  // Shared helpers for the admin dashboard (admin.js).
  window.kkgAuth = {
    sb: sb, say: say, friendly: friendly, pretty: pretty, rupees: rupees, statusLabels: statusLabels,
    requireUser: requireUser, loadProfile: loadProfile, ready: ready, page: page, when: when,
  };

  sb.auth.getSession().then(function (r) { paintNav(r.data.session); });
  sb.auth.onAuthStateChange(function (event, session) {
    profileCache = null;
    paintNav(session);
    if (event === 'PASSWORD_RECOVERY' && !reset) location.href = page('reset-password') + location.hash;
  });
})();
