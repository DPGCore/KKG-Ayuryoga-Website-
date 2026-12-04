// Clinic desk (admin dashboard) for the static site. Uses the helpers auth.js exposes.
(function () {
  'use strict';
  var A = window.kkgAuth;
  var root = document.querySelector('[data-auth="admin"]');
  if (!A || !root) return;
  var sb = A.sb;
  var $ = function (sel, el) { return (el || root).querySelector(sel); };
  var waClinic = document.body.getAttribute('data-wa');

  // Small DOM builder: h('p', { class: 'x' }, ['text', child])
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') el.textContent = attrs[k];
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }

  function istToday() {
    var t = new Date(Date.now() + (new Date().getTimezoneOffset() + 330) * 60000);
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  }
  function dateParts(iso) {
    var d = new Date(iso + 'T00:00:00');
    return {
      day: String(d.getDate()),
      mon: d.toLocaleDateString('en-IN', { month: 'short' }),
      wd: d.toLocaleDateString('en-IN', { weekday: 'short' }),
    };
  }
  function time12(t) {
    if (!/^\d{2}:\d{2}$/.test(t || '')) return t || '';
    var hh = +t.slice(0, 2);
    return (hh % 12 || 12) + ':' + t.slice(3) + (hh < 12 ? ' am' : ' pm');
  }
  function digits10(p) { return String(p || '').replace(/\D/g, '').slice(-10); }
  function waLink(phone, text) { return 'https://wa.me/91' + digits10(phone) + '?text=' + encodeURIComponent(text); }

  var state = { requests: [], people: {}, profiles: [], status: '', kind: '', q: '', cq: '' };
  var STATUS = ['new', 'confirmed', 'paid', 'completed', 'cancelled'];
  var PAID = { paid: 1, completed: 1 };

  function clientOf(r) {
    var u = state.people[r.user_id] || {}, d = r.details || {};
    return { id: u.id, name: u.name || d.Name || 'Client', email: u.email || '', phone: u.phone || d.Phone || '', verified: !!u.phone_verified };
  }

  function message(r, c) {
    var d = r.details || {}, first = (c.name || '').split(' ')[0];
    if (r.kind === 'booking') {
      var when = (d.Date ? new Date(d.Date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }) : '') + (d.Time ? ' at ' + time12(d.Time) : '');
      if (r.status === 'new') return 'Namaste ' + first + ', thank you for booking ' + r.item_title + (when ? ' on ' + when : '') + '. Your session is confirmed. The fee is ' + A.rupees(r.amount_paise) + '; you can pay by UPI to this number. – Dr. Anup Lata, KKG AyurYoga';
      return 'Namaste ' + first + ', a reminder of your ' + r.item_title + (when ? ' on ' + when : '') + '. – Dr. Anup Lata, KKG AyurYoga';
    }
    return 'Namaste ' + first + ', thank you for ordering ' + r.item_title + ' (' + (d.Copies || 1) + ' copy). The total is ' + A.rupees(r.amount_paise) + '; you can pay by UPI to this number and we will ship it to your address. – Dr. Anup Lata, KKG AyurYoga';
  }

  // ---------- Header and agenda ----------
  function paintHead() {
    var now = new Date();
    $('[data-today]').textContent = now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    var month = istToday().slice(0, 7);
    var total = state.requests.filter(function (r) { return PAID[r.status] && String(r.created_at).slice(0, 7) === month; })
      .reduce(function (s, r) { return s + r.amount_paise; }, 0);
    $('[data-month-total]').textContent = A.rupees(total) + ' received this month';
    $('[data-count-req]').textContent = String(state.requests.length);
    $('[data-count-cli]').textContent = String(state.profiles.length);
  }

  function paintAgenda() {
    var today = istToday(), list = $('[data-agenda]');
    list.textContent = '';
    var next = state.requests.filter(function (r) {
      var d = r.details || {};
      return r.kind === 'booking' && /^(new|confirmed|paid)$/.test(r.status) && d.Date && d.Date >= today;
    }).sort(function (a, b) {
      var x = (a.details.Date || '') + (a.details.Time || ''), y = (b.details.Date || '') + (b.details.Time || '');
      return x < y ? -1 : x > y ? 1 : 0;
    }).slice(0, 6);
    $('[data-agenda-empty]').hidden = next.length > 0;
    next.forEach(function (r) {
      var d = r.details || {}, c = clientOf(r), p = dateParts(d.Date), isToday = d.Date === today;
      list.appendChild(h('li', { class: 'agenda-item' + (isToday ? ' is-today' : '') }, [
        h('p', { class: 'agenda-date', 'aria-label': isToday ? 'Today' : p.wd + ' ' + p.day + ' ' + p.mon }, [
          h('span', { class: 'ad-wd', text: isToday ? 'Today' : p.wd }),
          h('span', { class: 'ad-day', text: p.day }),
          h('span', { class: 'ad-mon', text: p.mon }),
        ]),
        h('div', { class: 'agenda-body' }, [
          h('p', { class: 'agenda-time', text: time12(d.Time) + (d.Mode ? (/online/i.test(d.Mode) ? ', video call' : ', in clinic') : '') }),
          h('p', { class: 'agenda-what', text: r.item_title }),
          h('p', { class: 'agenda-who', text: c.name }),
        ]),
        c.phone ? h('a', { class: 'icon-btn', href: waLink(c.phone, message(r, c)), target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp ' + c.name }, [waIcon()]) : null,
      ]));
    });
  }

  // ---------- Requests ----------
  function paintChips() {
    var box = $('[data-status-chips]'); box.textContent = '';
    var counts = { '': state.requests.length };
    STATUS.forEach(function (s) { counts[s] = 0; });
    state.requests.forEach(function (r) { counts[r.status] = (counts[r.status] || 0) + 1; });
    [''].concat(STATUS).forEach(function (s) {
      var b = h('button', { type: 'button', class: 'chip chip-' + (s || 'all'), 'aria-pressed': String(state.status === s) }, [
        h('span', { text: s ? A.statusLabels[s] : 'All' }), h('span', { class: 'chip-n', text: String(counts[s]) }),
      ]);
      b.addEventListener('click', function () { state.status = s; paintChips(); paintRequests(); });
      box.appendChild(b);
    });
  }

  function matches(r) {
    if (state.status && r.status !== state.status) return false;
    if (state.kind && r.kind !== state.kind) return false;
    if (!state.q) return true;
    var c = clientOf(r);
    var hay = [c.name, c.email, c.phone, r.item_title, JSON.stringify(r.details || {}), '#' + r.id].join(' ').toLowerCase();
    return hay.indexOf(state.q) !== -1 || (digits10(state.q).length >= 4 && digits10(c.phone).indexOf(digits10(state.q)) !== -1);
  }

  function detailLines(r) {
    var d = r.details || {};
    if (r.kind === 'booking') {
      var when = d.Date ? new Date(d.Date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
      return [[when, time12(d.Time)].filter(Boolean).join(', '), d.Mode, d.Concern ? '“' + d.Concern + '”' : ''];
    }
    return [(d.Copies || 1) + (String(d.Copies) === '1' || !d.Copies ? ' copy' : ' copies'), d.Address];
  }

  function paintRequests() {
    var list = $('[data-requests]'); list.textContent = '';
    var rows = state.requests.filter(matches);
    var empty = $('[data-req-empty]');
    empty.hidden = rows.length > 0;
    empty.textContent = state.requests.length ? 'Nothing matches these filters. Choose “All” or clear the search.' : 'No requests yet. Bookings and book orders made by logged-in clients appear here.';
    rows.forEach(function (r) {
      var c = clientOf(r);
      var sel = h('select', { class: 'status-select', 'aria-label': 'Status of request ' + r.id });
      STATUS.forEach(function (s) { var o = h('option', { value: s, text: A.statusLabels[s] }); o.selected = s === r.status; sel.appendChild(o); });
      var li = h('li', { class: 'req req-' + r.status }, [
        h('div', { class: 'req-client' }, [
          h('p', { class: 'req-name', text: c.name }),
          c.phone ? h('p', { class: 'req-phone' }, [h('a', { href: 'tel:+91' + digits10(c.phone), text: A.pretty(c.phone) }), ' ', h('span', { class: 'tag ' + (c.verified ? 'tag-ok' : 'tag-warn'), text: c.verified ? 'Verified' : 'Not verified' })]) : null,
          c.email ? h('p', { class: 'req-email', text: c.email }) : null,
        ]),
        h('div', { class: 'req-what' }, [
          h('p', { class: 'req-title' }, [h('span', { class: 'kind kind-' + r.kind, text: r.kind === 'booking' ? 'Session' : 'Book' }), ' ', r.item_title]),
        ].concat(detailLines(r).filter(Boolean).map(function (t) { return h('p', { class: 'req-detail', text: t }); }))),
        h('div', { class: 'req-meta' }, [
          h('p', { class: 'req-amount', text: A.rupees(r.amount_paise) }),
          h('p', { class: 'req-when', text: 'Request ' + r.id + ', ' + A.when(r.created_at) }),
        ]),
        h('div', { class: 'req-actions' }, [
          sel,
          c.phone ? h('a', { class: 'icon-btn', href: waLink(c.phone, message(r, c)), target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp ' + c.name, title: 'Message on WhatsApp' }, [waIcon()]) : null,
          c.phone ? h('a', { class: 'icon-btn', href: 'tel:+91' + digits10(c.phone), 'aria-label': 'Call ' + c.name, title: 'Call' }, [phoneIcon()]) : null,
        ]),
      ]);
      sel.addEventListener('change', function () {
        var prev = r.status, next = sel.value;
        sel.disabled = true;
        sb.from('requests').update({ status: next }).eq('id', r.id).then(function (x) {
          sel.disabled = false;
          if (x.error) { sel.value = prev; return A.say(root, A.friendly(x.error), 'error'); }
          r.status = next;
          li.className = 'req req-' + next;
          A.say(root, 'Request ' + r.id + ' marked ' + A.statusLabels[next] + '.', 'success');
          paintHead(); paintChips(); paintAgenda(); paintClients();
          if (state.status && state.status !== next) paintRequests();
        });
      });
      list.appendChild(li);
    });
  }

  // ---------- Clients ----------
  function paintClients() {
    var tbody = $('[data-clients]'); tbody.textContent = '';
    var q = state.cq;
    state.profiles.filter(function (u) {
      if (!q) return true;
      return [u.name, u.email, u.phone].join(' ').toLowerCase().indexOf(q) !== -1 || (digits10(q).length >= 4 && digits10(u.phone).indexOf(digits10(q)) !== -1);
    }).forEach(function (u) {
      var mine = state.requests.filter(function (r) { return r.user_id === u.id; });
      var paid = mine.filter(function (r) { return PAID[r.status]; }).reduce(function (s, r) { return s + r.amount_paise; }, 0);
      var status = h('td', {}, []);
      function paintStatus() {
        status.textContent = '';
        if (!u.phone) { status.appendChild(h('span', { class: 'muted', text: 'No mobile' })); return; }
        status.appendChild(h('span', { class: 'cli-phone' }, [h('a', { href: 'tel:+91' + digits10(u.phone), text: A.pretty(u.phone) })]));
        status.appendChild(h('span', { class: 'tag ' + (u.phone_verified ? 'tag-ok' : 'tag-warn'), text: u.phone_verified ? 'Verified' : 'Not verified' }));
        var btn = h('button', { type: 'button', class: 'link-btn', text: u.phone_verified ? 'Undo' : 'Mark verified', 'aria-label': (u.phone_verified ? 'Mark not verified: ' : 'Mark verified: ') + (u.name || u.email) });
        btn.addEventListener('click', function () {
          btn.disabled = true;
          sb.rpc('set_phone_verified', { target: u.id, verified: !u.phone_verified }).then(function (x) {
            if (x.error) { btn.disabled = false; return A.say(root, A.friendly(x.error), 'error'); }
            u.phone_verified = !u.phone_verified; paintStatus(); paintRequests();
            A.say(root, 'Mobile ' + A.pretty(u.phone) + (u.phone_verified ? ' marked verified.' : ' marked not verified.'), 'success');
          });
        });
        status.appendChild(btn);
      }
      paintStatus();
      tbody.appendChild(h('tr', {}, [
        h('td', {}, [h('p', { class: 'cli-name' }, [u.name || 'No name', u.is_admin ? h('span', { class: 'tag tag-owner', text: 'Owner' }) : null]), h('p', { class: 'cli-email', text: u.email || '' })]),
        status,
        h('td', { text: String(mine.length) }),
        h('td', { text: paid ? A.rupees(paid) : '–' }),
        h('td', { text: u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '' }),
        h('td', {}, [u.phone ? h('a', { class: 'icon-btn', href: waLink(u.phone, 'Namaste ' + (u.name || '').split(' ')[0] + ', '), target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp ' + (u.name || u.email) }, [waIcon()]) : null]),
      ]));
    });
  }

  // ---------- Icons ----------
  function svg(path) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', path); p.setAttribute('fill', 'currentColor');
    s.appendChild(p); return s;
  }
  function waIcon() { return svg('M12 2.2A9.7 9.7 0 0 0 3.7 16.9L2.3 21.8l5-1.3A9.7 9.7 0 1 0 12 2.2zm0 17.7a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.9zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8 1c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.6.3 2.7 2.7 0 0 0-.8 2c0 1.2.9 2.3 1 2.5.1.2 1.7 2.6 4.2 3.7 1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.6-1.2.2-.6.2-1.1.1-1.2l-.4-.3z'); }
  function phoneIcon() { return svg('M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z'); }

  // ---------- Load ----------
  function load() {
    return Promise.all([
      sb.from('requests').select('*').order('created_at', { ascending: false }).limit(1000),
      sb.from('profiles').select('id, name, email, phone, phone_verified, is_admin, created_at').order('created_at', { ascending: false }),
    ]).then(function (res) {
      if (res[0].error) throw res[0].error;
      if (res[1].error) throw res[1].error;
      state.requests = res[0].data || [];
      state.profiles = res[1].data || [];
      state.people = {}; state.profiles.forEach(function (u) { state.people[u.id] = u; });
      paintHead(); paintAgenda(); paintChips(); paintRequests(); paintClients();
    });
  }

  A.requireUser('admin', root, function (user) {
    return A.loadProfile(user).then(function (p) {
      if (!p.is_admin) { $('[data-loading]').hidden = true; A.say(root, 'This page is only for the clinic owners. Log in with an owner account.', 'error'); return; }
      return load().then(function () { A.ready(root); });
    });
  });

  // Tabs, filters, search, refresh
  Array.prototype.forEach.call(root.querySelectorAll('[data-desk-tab]'), function (tab, i, all) {
    tab.addEventListener('click', function () {
      Array.prototype.forEach.call(all, function (t) {
        var on = t === tab; t.setAttribute('aria-selected', String(on));
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
      });
    });
  });
  $('[data-kind-filter]').addEventListener('change', function (e) { state.kind = e.target.value; paintRequests(); });
  $('[data-req-search]').addEventListener('input', function (e) { state.q = e.target.value.trim().toLowerCase(); paintRequests(); });
  $('[data-cli-search]').addEventListener('input', function (e) { state.cq = e.target.value.trim().toLowerCase(); paintClients(); });
  $('[data-refresh]').addEventListener('click', function (e) {
    var b = e.currentTarget; b.disabled = true;
    load().then(function () { A.say(root, 'Up to date.', 'success'); })
      .catch(function (err) { A.say(root, A.friendly(err), 'error'); })
      .then(function () { b.disabled = false; });
  });
})();
