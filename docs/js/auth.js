// Accounts for the static (GitHub Pages) site, using Supabase Auth.
// Sign-up, log in, forgot / reset password, "My account" and a simple admin list.
(function () {
  'use strict';
  var body = document.body;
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
    if (/failed to fetch|network/i.test(m)) return 'No connection to the server. Check your internet and try again.';
    return m;
  }
  function validPhone(v) { return /^(\+?91[\s-]?|0)?[6-9]\d{9}$/.test(String(v).replace(/[\s-]/g, '')); }
  function cell(tr, text) { var td = document.createElement('td'); td.textContent = text == null ? '' : text; tr.appendChild(td); return td; }
  function statusCell(tr, s) {
    var td = cell(tr, ''); var span = document.createElement('span');
    span.className = 'status status-' + s; span.textContent = statusLabels[s] || s; td.appendChild(span); return td;
  }
  function when(d) { return new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }

  var profileCache = null;
  function loadProfile(user) {
    if (!profileCache) {
      profileCache = sb.from('profiles').select('name, email, phone, is_admin').eq('id', user.id).maybeSingle()
        .then(function (r) { return r.data || { name: (user.user_metadata || {}).name || '', email: user.email, phone: (user.user_metadata || {}).phone || '', is_admin: false }; });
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
    sb.auth.signUp({
      email: f.email.value.trim(), password: f.password.value,
      options: { data: { name: f.name.value.trim(), phone: f.phone.value.trim() }, emailRedirectTo: page('account') },
    }).then(function (r) {
      if (r.error) throw r.error;
      if (r.data.session) { location.href = page('account'); return; }
      if (r.data.user && r.data.user.identities && r.data.user.identities.length === 0) {
        throw new Error('already registered');
      }
      // No email verification: log the new account straight in.
      return sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value }).then(function (x) {
        if (x.error) throw x.error;
        location.href = page('account');
      });
    }).catch(function (err) { say(signup, friendly(err), 'error'); }).then(function () { busy(signup, false); });
  });

  // ---------- Log in ----------
  var login = $('[data-auth="login"]');
  if (login) login.addEventListener('submit', function (e) {
    e.preventDefault(); busy(login, true); say(login, '');
    sb.auth.signInWithPassword({ email: login.elements.email.value.trim(), password: login.elements.password.value })
      .then(function (r) {
        if (r.error) throw r.error;
        var next = new URLSearchParams(location.search).get('next');
        location.href = page(/^(account|admin)$/.test(next || '') ? next : 'account');
      })
      .catch(function (err) { say(login, friendly(err), 'error'); busy(login, false); });
  });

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
  if (account) requireUser('account', account, function (user) {
    return Promise.all([loadProfile(user), sb.from('requests').select('*').order('created_at', { ascending: false })]).then(function (res) {
      var p = res[0], rows = (res[1].data || []);
      if (res[1].error) throw res[1].error;
      $('[data-first-name]', account).textContent = (p.name || 'friend').split(' ')[0];
      $('[data-contact]', account).textContent = [user.email, p.phone].filter(Boolean).join(', ');
      $('[data-auth-admin]', account).hidden = !p.is_admin;
      var form = $('[data-profile]', account);
      form.elements.name.value = p.name || ''; form.elements.phone.value = p.phone || '';
      ['booking', 'order'].forEach(function (kind) {
        var list = rows.filter(function (r) { return r.kind === kind; });
        $('[data-empty="' + kind + '"]', account).hidden = list.length > 0;
        $('[data-table="' + kind + '"]', account).hidden = list.length === 0;
        var tbody = $('[data-table="' + kind + '"] tbody', account);
        list.forEach(function (r) {
          var d = r.details || {}, tr = document.createElement('tr');
          cell(tr, r.id); cell(tr, r.item_title);
          if (kind === 'booking') { cell(tr, (d.Date || '') + (d.Time ? ', ' + d.Time : '')); cell(tr, d.Mode || ''); }
          else cell(tr, d.Copies || 1);
          cell(tr, rupees(r.amount_paise)); statusCell(tr, r.status);
          tbody.appendChild(tr);
        });
      });
      ready(account);
    });
  });
  if (account) {
    $('[data-logout]', account).addEventListener('click', function () { sb.auth.signOut().then(function () { location.href = home; }); });
    $('[data-profile]', account).addEventListener('submit', function (e) {
      e.preventDefault(); var f = e.target;
      if (!validPhone(f.elements.phone.value)) return say(account, 'Enter a valid 10-digit Indian mobile number.', 'error');
      busy(f, true);
      sb.auth.getUser().then(function (r) {
        return sb.from('profiles').update({ name: f.elements.name.value.trim(), phone: f.elements.phone.value.trim() }).eq('id', r.data.user.id);
      }).then(function (r) {
        if (r.error) throw r.error;
        $('[data-first-name]', account).textContent = f.elements.name.value.trim().split(' ')[0];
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

  var admin = $('[data-auth="admin"]');
  if (admin) requireUser('admin', admin, function (user) {
    return loadProfile(user).then(function (p) {
      if (!p.is_admin) { $('[data-loading]', admin).hidden = true; say(admin, 'This page is only for the site admin.', 'error'); return; }
      return Promise.all([
        sb.from('requests').select('*').order('created_at', { ascending: false }).limit(500),
        sb.from('profiles').select('id, name, email, phone'),
      ]).then(function (res) {
        if (res[0].error) throw res[0].error;
        var people = {}; (res[1].data || []).forEach(function (u) { people[u.id] = u; });
        var rows = res[0].data || [], tbody = $('tbody', admin);
        $('[data-empty]', admin).hidden = rows.length > 0;
        rows.forEach(function (r) {
          var u = people[r.user_id] || {}, d = r.details || {}, tr = document.createElement('tr');
          cell(tr, r.id); cell(tr, when(r.created_at));
          cell(tr, [u.name, u.phone || d.Phone, u.email].filter(Boolean).join(' · '));
          cell(tr, (r.kind === 'booking' ? 'Booking: ' : 'Book: ') + r.item_title);
          cell(tr, Object.keys(d).filter(function (k) { return k !== 'Name' && k !== 'Phone'; }).map(function (k) { return k + ': ' + d[k]; }).join(' · '));
          cell(tr, rupees(r.amount_paise));
          var td = cell(tr, ''), sel = document.createElement('select');
          sel.setAttribute('aria-label', 'Status of request ' + r.id);
          Object.keys(statusLabels).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = statusLabels[k]; o.selected = k === r.status; sel.appendChild(o); });
          sel.addEventListener('change', function () {
            sb.from('requests').update({ status: sel.value }).eq('id', r.id).then(function (x) {
              say(admin, x.error ? friendly(x.error) : 'Request ' + r.id + ' marked ' + statusLabels[sel.value] + '.', x.error ? 'error' : 'success');
            });
          });
          td.appendChild(sel); tbody.appendChild(tr);
        });
        ready(admin);
      });
    });
  });

  sb.auth.getSession().then(function (r) { paintNav(r.data.session); });
  sb.auth.onAuthStateChange(function (event, session) {
    profileCache = null;
    paintNav(session);
    if (event === 'PASSWORD_RECOVERY' && !reset) location.href = page('reset-password') + location.hash;
  });
})();
