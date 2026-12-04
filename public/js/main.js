(function () {
  'use strict';
  document.documentElement.classList.add('js');

  // ---------- Mobile menu ----------
  var navBtn = document.querySelector('.nav-btn');
  var nav = document.getElementById('site-nav');
  if (navBtn && nav) {
    navBtn.addEventListener('click', function () {
      var open = navBtn.getAttribute('aria-expanded') === 'true';
      navBtn.setAttribute('aria-expanded', String(!open));
      nav.classList.toggle('is-open', !open);
    });
  }

  // ---------- Dinacharya clock (India time) ----------
  document.querySelectorAll('[data-clock]').forEach(function (clock) {
    var periods = JSON.parse(clock.getAttribute('data-periods'));
    var hand = clock.querySelector('[data-hand]');
    var timeEl = clock.querySelector('[data-time]');
    var doshaEl = clock.querySelector('[data-dosha]');
    var tipEl = clock.querySelector('[data-tip]');
    var segs = clock.querySelectorAll('[data-seg]');

    function istNow() {
      var now = new Date();
      var utc = now.getTime() + now.getTimezoneOffset() * 60000;
      return new Date(utc + 5.5 * 3600000);
    }

    function tick() {
      var t = istNow();
      var h = t.getHours() + t.getMinutes() / 60;
      hand.style.transform = 'rotate(' + (h / 24) * 360 + 'deg)';
      var hh = t.getHours() % 12 || 12;
      var mm = String(t.getMinutes()).padStart(2, '0');
      timeEl.textContent = hh + ':' + mm + (t.getHours() < 12 ? ' am' : ' pm');
      var hx = h < 2 ? h + 24 : h;
      periods.forEach(function (p, i) {
        var on = hx >= p.from && hx < p.to;
        segs[i].classList.toggle('is-now', on);
        var lbl = clock.querySelector('[data-seg-label="' + i + '"]');
        if (lbl) lbl.classList.toggle('is-now', on);
        if (on) {
          doshaEl.textContent = p.dosha + ' time in India';
          tipEl.innerHTML = '';
          var strong = document.createElement('strong');
          strong.textContent = 'Now: ';
          tipEl.appendChild(strong);
          tipEl.appendChild(document.createTextNode(p.tip));
        }
      });
    }

    clock.classList.add('is-live');
    tick();
    setInterval(tick, 30000);
  });

  // ---------- Booking: refresh taken slots when the date changes ----------
  var booking = document.querySelector('[data-booking]');
  if (booking) {
    var dateInput = booking.querySelector('#date');
    var hint = booking.querySelector('[data-slot-hint]');
    dateInput.addEventListener('change', function () {
      if (!dateInput.value) return;
      fetch('/api/slots?date=' + encodeURIComponent(dateInput.value))
        .then(function (r) { return r.json(); })
        .then(function (data) {
          var free = 0;
          booking.querySelectorAll('.slot').forEach(function (label) {
            var input = label.querySelector('input');
            var taken = data.taken.indexOf(input.value) !== -1;
            input.disabled = taken;
            if (taken) input.checked = false;
            label.classList.toggle('is-taken', taken);
            if (!taken) free++;
          });
          hint.textContent = free ? free + ' times free on this day. Booked times are greyed out.' : 'This day is fully booked. Choose another date.';
        })
        .catch(function () {});
    });
  }

  // ---------- Book quantity total ----------
  var qty = document.querySelector('[data-qty]');
  var total = document.querySelector('[data-total]');
  if (qty && total) {
    var fmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
    qty.addEventListener('input', function () {
      var n = Math.max(1, parseInt(qty.value, 10) || 1);
      total.textContent = fmt.format((Number(qty.getAttribute('data-price')) * n) / 100);
    });
  }

  // ---------- Static site: send forms as a WhatsApp message ----------
  document.querySelectorAll('[data-min-today]').forEach(function (el) {
    var t = new Date(Date.now() + (new Date().getTimezoneOffset() + 330) * 60000);
    el.min = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  });
  // E-book orders: the email becomes required when the PDF is to be sent by email.
  var sendOn = document.getElementById('o-send'), ebookEmail = document.getElementById('o-email');
  if (sendOn && ebookEmail) {
    sendOn.addEventListener('change', function () { ebookEmail.required = sendOn.value === 'Email'; });
  }
  var waNumber = document.body.getAttribute('data-wa');
  document.querySelectorAll('[data-wa-form]').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var lines = ['Namaste Dr. Anup Lata,', form.getAttribute('data-wa-intro') || ''];
      form.querySelectorAll('input, select, textarea').forEach(function (el) {
        if (!el.name || el.name === '_csrf' || !String(el.value).trim()) return;
        var label = el.name.charAt(0).toUpperCase() + el.name.slice(1);
        var shown = String(el.value).trim();
        // Readable values in the message: "4:00 pm" rather than "16:00", "10 Jan 2027" rather than "2027-01-10".
        if (el.tagName === 'SELECT' && el.selectedIndex >= 0) shown = el.options[el.selectedIndex].text.trim();
        else if (el.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(shown)) {
          var dt = new Date(shown + 'T00:00:00');
          shown = dt.toLocaleDateString('en-IN', { weekday: 'short' }) + ' ' + dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
        }
        lines.push(label + ': ' + shown);
      });
      var total = form.querySelector('[data-total]');
      if (total) lines.push('Total: ' + total.textContent);
      var go = function () {
        window.location.href = 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent(lines.filter(Boolean).join('\n'));
      };
      // auth.js (static site with accounts) saves the request to the client's account first.
      var save = window.kkgSaveRequest ? window.kkgSaveRequest(form) : null;
      Promise.resolve(save).catch(function () {}).then(go);
    });
  });

  // ---------- Razorpay checkout ----------
  var payBtn = document.getElementById('rzp-pay');
  if (payBtn) {
    var status = document.getElementById('rzp-status');
    var verify = document.getElementById('rzp-verify');
    payBtn.addEventListener('click', function () {
      if (typeof window.Razorpay !== 'function') {
        status.textContent = 'The payment window is still loading. Try again in a moment.';
        return;
      }
      var d = payBtn.dataset;
      var rzp = new window.Razorpay({
        key: d.key,
        order_id: d.order,
        amount: d.amount,
        currency: 'INR',
        name: d.name,
        description: d.desc,
        prefill: { name: d.prefillName, email: d.prefillEmail, contact: d.prefillPhone },
        theme: { color: '#1f3b2d' },
        handler: function (resp) {
          status.textContent = 'Payment done. Confirming…';
          payBtn.disabled = true;
          verify.razorpay_order_id.value = resp.razorpay_order_id;
          verify.razorpay_payment_id.value = resp.razorpay_payment_id;
          verify.razorpay_signature.value = resp.razorpay_signature;
          verify.submit();
        },
        modal: { ondismiss: function () { status.textContent = 'Payment window closed. Press Pay to try again.'; } },
      });
      rzp.on('payment.failed', function (r) {
        status.textContent = 'Payment failed: ' + (r.error && r.error.description ? r.error.description : 'try another method.');
      });
      rzp.open();
    });
  }
})();
