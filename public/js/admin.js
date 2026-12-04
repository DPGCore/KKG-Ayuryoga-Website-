// Admin (owners only): the list of clients who have created an account. Uses the helpers auth.js exposes.
(function () {
  'use strict';
  var A = window.kkgAuth;
  var root = document.querySelector('[data-auth="admin"]');
  if (!A || !root) return;
  var sb = A.sb;
  var $ = function (sel, el) { return (el || root).querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); };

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
  function digits10(p) { return String(p || '').replace(/\D/g, '').slice(-10); }
  function waLink(phone, text) { return 'https://wa.me/91' + digits10(phone) + '?text=' + encodeURIComponent(text); }
  function first(name) { return (name || '').trim().split(/\s+/)[0] || ''; }
  function initials(u) {
    var parts = (u.name || u.email || '?').trim().split(/\s+/);
    return ((parts[0] || '')[0] + ((parts[1] || '')[0] || '')).toUpperCase();
  }
  function fmtDate(d) { return new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }); }
  function ago(d) {
    var days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 30) return days + ' days ago';
    var m = Math.floor(days / 30);
    if (m < 12) return m === 1 ? '1 month ago' : m + ' months ago';
    var y = Math.floor(days / 365);
    return y === 1 ? '1 year ago' : y + ' years ago';
  }

  var state = { profiles: [], blocks: [], q: '', sort: 'new', me: null };
  var YEAR_MS = 365 * 86400000;
  function longDate(d) { return new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' }); }

  // Confirmation box. Resolves true when the owner presses the main button.
  function ask(title, paragraphs, okLabel, danger) {
    var dlg = $('[data-dialog]');
    $('[data-dlg-title]', dlg).textContent = title;
    var body = $('[data-dlg-body]', dlg); body.textContent = '';
    paragraphs.forEach(function (t) { body.appendChild(h('p', { text: t })); });
    var ok = $('[data-dlg-ok]', dlg); ok.textContent = okLabel; ok.classList.toggle('btn-danger', !!danger);
    return new Promise(function (resolve) {
      dlg.addEventListener('close', function done() { dlg.removeEventListener('close', done); resolve(dlg.returnValue === 'ok'); });
      dlg.returnValue = 'cancel';
      dlg.showModal();
      $('button[value="cancel"]', dlg).focus();
    });
  }

  function deleteClient(u, btn) {
    var who = u.name || u.email;
    ask('Delete ' + who + '’s account?', [
      who + (u.email ? ' (' + u.email + ')' : '') + ' will be logged out and their account and saved bookings deleted. This cannot be undone.',
      'They cannot sign up again with this email or mobile number until ' + longDate(Date.now() + YEAR_MS) + '.',
    ], 'Delete account', true).then(function (yes) {
      if (!yes) return;
      btn.disabled = true;
      sb.rpc('admin_delete_client', { target: u.id }).then(function (r) {
        if (r.error) { btn.disabled = false; return A.say(root, A.friendly(r.error), 'error'); }
        A.say(root, who + '’s account was deleted. They can sign up again from ' + longDate(r.data || Date.now() + YEAR_MS) + '.', 'success');
        return load();
      });
    });
  }

  function allowAgain(b, btn) {
    var who = b.name || b.email || 'This person';
    ask('Allow ' + who + ' to sign up now?', [
      'The one-year wait ends today. They can create a new account with ' + (b.email || 'their email') + ' straight away. Their old bookings are not restored.',
    ], 'Allow sign-up', false).then(function (yes) {
      if (!yes) return;
      btn.disabled = true;
      sb.from('signup_blocks').delete().eq('id', b.id).then(function (r) {
        if (r.error) { btn.disabled = false; return A.say(root, A.friendly(r.error), 'error'); }
        A.say(root, who + ' can sign up again now.', 'success');
        return load();
      });
    });
  }

  function paintRemoved() {
    var active = state.blocks.filter(function (b) { return new Date(b.blocked_until) > new Date(); });
    $('[data-removed-sec]').hidden = active.length === 0;
    var tbody = $('[data-removed]'); tbody.textContent = '';
    active.forEach(function (b) {
      var btn = h('button', { class: 'btn btn-ghost btn-small', type: 'button', text: 'Allow sign-up now' });
      btn.addEventListener('click', function () { allowAgain(b, btn); });
      tbody.appendChild(h('tr', {}, [
        h('td', { 'data-label': 'Name' }, [h('p', { class: 'ad-name', text: b.name || 'No name given' }), b.email ? h('p', { class: 'ad-email', text: b.email }) : null]),
        h('td', { 'data-label': 'Mobile', text: b.phone10 ? A.pretty('+91' + b.phone10) : 'Not given' }),
        h('td', { 'data-label': 'Deleted on', text: fmtDate(b.removed_at) }),
        h('td', { 'data-label': 'Can sign up from', text: fmtDate(b.blocked_until) }),
        h('td', { class: 'ad-actions' }, [btn]),
      ]));
    });
  }

  function visible() {
    var q = state.q, qd = digits10(q);
    var list = state.profiles.filter(function (u) {
      if (!q) return true;
      return [u.name, u.email, u.phone].join(' ').toLowerCase().indexOf(q) !== -1 || (qd.length >= 4 && digits10(u.phone).indexOf(qd) !== -1);
    });
    return list.sort(function (a, b) {
      if (state.sort === 'name') return (a.name || a.email || '').localeCompare(b.name || b.email || '');
      var x = new Date(a.created_at || 0) - new Date(b.created_at || 0);
      return state.sort === 'old' ? x : -x;
    });
  }

  function paintStats() {
    var now = Date.now(), ist = new Date(now + (new Date().getTimezoneOffset() + 330) * 60000);
    var monthStart = Date.UTC(ist.getFullYear(), ist.getMonth(), 1) - 330 * 60000;
    var p = state.profiles;
    var count = function (fn) { return String(p.filter(fn).length); };
    $('[data-stat="total"]').textContent = String(p.length);
    $('[data-stat="week"]').textContent = count(function (u) { return u.created_at && now - new Date(u.created_at) < 7 * 86400000; });
    $('[data-stat="month"]').textContent = count(function (u) { return u.created_at && new Date(u.created_at).getTime() >= monthStart; });
    $('[data-stat="phone"]').textContent = count(function (u) { return digits10(u.phone).length === 10; });
    $('[data-today]').textContent = 'Everyone who has created an account on the website. ' +
      new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '.';
  }

  function paintClients() {
    var tbody = $('[data-clients]'); tbody.textContent = '';
    var rows = visible();
    var empty = $('[data-cli-empty]');
    empty.hidden = rows.length > 0;
    empty.textContent = state.profiles.length ? 'No client matches “' + state.q + '”. Check the spelling or clear the search.' : 'No clients yet. People who sign up on the website appear here.';
    $('.ad-table-wrap').hidden = rows.length === 0;
    $('[data-cli-count]').textContent = state.q ? rows.length + ' of ' + state.profiles.length + ' clients' : '';
    rows.forEach(function (u) {
      var phone = digits10(u.phone).length === 10 ? u.phone : '';
      tbody.appendChild(h('tr', {}, [
        h('td', { 'data-label': 'Client' }, [h('div', { class: 'ad-client' }, [
          h('span', { class: 'ad-avatar' + (u.is_admin ? ' is-owner' : ''), 'aria-hidden': 'true', text: initials(u) }),
          h('div', {}, [
            h('p', { class: 'ad-name' }, [u.name || 'No name given', u.is_admin ? h('span', { class: 'tag tag-owner', text: 'Owner' }) : null]),
            u.email ? h('p', { class: 'ad-email' }, [h('a', { href: 'mailto:' + u.email, text: u.email })]) : null,
          ]),
        ])]),
        h('td', { 'data-label': 'Mobile' }, [phone ? h('a', { class: 'ad-phone', href: 'tel:+91' + digits10(phone), text: A.pretty(phone) }) : h('span', { class: 'muted', text: 'Not given' })]),
        h('td', { 'data-label': 'Joined' }, u.created_at ? [h('p', { class: 'ad-date', text: fmtDate(u.created_at) }), h('p', { class: 'ad-ago', text: ago(u.created_at) })] : []),
        h('td', { class: 'ad-actions' }, [
          phone ? h('a', { class: 'icon-btn icon-wa', href: waLink(phone, 'Namaste ' + first(u.name) + ', '), target: '_blank', rel: 'noopener', 'aria-label': 'WhatsApp ' + (u.name || u.email), title: 'WhatsApp' }, [waIcon()]) : null,
          phone ? h('a', { class: 'icon-btn', href: 'tel:+91' + digits10(phone), 'aria-label': 'Call ' + (u.name || u.email), title: 'Call' }, [phoneIcon()]) : null,
          u.email ? h('a', { class: 'icon-btn', href: 'mailto:' + u.email, 'aria-label': 'Email ' + (u.name || u.email), title: 'Email' }, [mailIcon()]) : null,
          deleteBtn(u),
        ]),
      ]));
    });
  }

  function exportCsv() {
    var cell = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [['Name', 'Email', 'Mobile', 'Joined', 'Owner'].join(',')].concat(visible().map(function (u) {
      return [u.name, u.email, digits10(u.phone).length === 10 ? A.pretty(u.phone) : '', u.created_at ? fmtDate(u.created_at) : '', u.is_admin ? 'Yes' : ''].map(cell).join(',');
    }));
    var blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    var a = h('a', { href: URL.createObjectURL(blob), download: 'kkg-ayuryoga-clients.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function deleteBtn(u) {
    if (u.is_admin || u.id === state.me) return null;   // owners cannot be deleted
    var b = h('button', { class: 'icon-btn icon-del', type: 'button', 'aria-label': 'Delete account of ' + (u.name || u.email), title: 'Delete account' }, [trashIcon()]);
    b.addEventListener('click', function () { deleteClient(u, b); });
    return b;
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
  function trashIcon() { return svg('M9 3h6l1 1h4v2H4V4h4l1-1zM6 8h12l-1 12.1c-.1.5-.5.9-1 .9H8c-.5 0-.9-.4-1-.9L6 8zm4 2v8h1.6v-8H10zm2.4 0v8H14v-8h-1.6z'); }
  function mailIcon() { return svg('M3 5h18c.6 0 1 .4 1 1v12c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1V6c0-.6.4-1 1-1zm9 7.2L4 7.3V17h16V7.3l-8 4.9zM4.9 7l7.1 4.3L19.1 7H4.9z'); }

  // ---------- Load ----------
  function load() {
    return Promise.all([
      sb.from('profiles').select('id, name, email, phone, is_admin, created_at').order('created_at', { ascending: false }),
      sb.from('signup_blocks').select('*').order('removed_at', { ascending: false }),
    ]).then(function (res) {
      if (res[0].error) throw res[0].error;
      state.profiles = res[0].data || [];
      state.blocks = res[1].error ? [] : (res[1].data || []);
      paintStats(); paintClients(); paintRemoved();
    });
  }

  A.requireUser('admin', root, function (user) {
    state.me = user.id;
    return A.loadProfile(user).then(function (p) {
      if (!p.is_admin) { $('[data-loading]').hidden = true; A.say(root, 'This page is only for the owners. Log in with an owner account.', 'error'); return; }
      return load().then(function () { $$('[data-ready]').forEach(function (el) { el.hidden = false; }); $('[data-loading]').hidden = true; });
    });
  });

  $('[data-cli-search]').addEventListener('input', function (e) { state.q = e.target.value.trim().toLowerCase(); paintClients(); });
  $('[data-cli-sort]').addEventListener('change', function (e) { state.sort = e.target.value; paintClients(); });
  $('[data-export]').addEventListener('click', exportCsv);
  $('[data-refresh]').addEventListener('click', function (e) {
    var b = e.currentTarget; b.disabled = true;
    load().then(function () { A.say(root, 'The client list is up to date.', 'success'); })
      .catch(function (err) { A.say(root, A.friendly(err), 'error'); })
      .then(function () { b.disabled = false; });
  });
})();
