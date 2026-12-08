/* Cash UI helpers: money that respects "hide amounts", the undo bar, bottom sheets, the amount field, small icons and the daily reminder.
   Needs TS and CASH. Everything here is plain DOM; the screens are in views.js and entry.js. */
(function (g) {
  'use strict';
  var T = g.TS, K = g.CASH, U = {}, esc = T.esc;

  U.esc = esc;
  U.$ = function (s, r) { return (r || document).querySelector(s); };
  U.$$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  /* with "hide amounts" on, every figure on screen is dots (what you type in a field stays visible) */
  U.money = function (n, o) { return K.get().hide ? '••••' : K.fmt(n, o); };
  U.short = function (n) { return K.get().hide ? '••' : K.compact(n); };

  /* ---------- icons (one stroke weight, no fills) ---------- */
  var IC = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
    cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
    bank: '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
    wallet: '<path d="M4 7a2 2 0 0 1 2-2h11v3"/><rect x="3" y="7" width="18" height="12" rx="2"/><circle cx="16.5" cy="13" r="1.1"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
    invest: '<path d="M3 17l5-6 4 3 8-9"/><path d="M15 5h5v5"/>',
    swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    adj: '<path d="M12 5v14M5 12h14M6 19h12"/>'
  };
  U.icon = function (n, s) {
    s = s || 20;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[n] || '') + '</svg>';
  };

  /* ---------- the undo bar ---------- */
  var sn = 0;
  U.snack = function (msg, label, fn) {
    var el = U.$('#snack'); if (!el) return;
    clearTimeout(sn);
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (label ? '<button type="button" data-undo>' + esc(label) + '</button>' : '');
    el._fn = fn || null; el.classList.add('on');
    sn = setTimeout(function () { U.hideSnack(); }, label ? 6500 : 3200);
  };
  U.hideSnack = function () { var el = U.$('#snack'); if (!el) return; clearTimeout(sn); el.classList.remove('on'); el._fn = null; };
  U.undo = function () { var el = U.$('#snack'), f = el && el._fn; U.hideSnack(); if (f) f(); };

  /* ---------- bottom sheets ---------- */
  var cur = null;
  U.sheetOpen = function () { return !!cur; };
  U.sheet = function (html, opt) {
    opt = opt || {};
    U.closeSheet(true);
    var el = U.$('#sheet');
    el.innerHTML = '<div class="sh-bd" data-x></div><div class="sh" role="dialog" aria-modal="true" aria-label="' + esc(opt.label || 'Panel') + '">' + html + '</div>';
    el.hidden = false;
    cur = { prev: document.activeElement, onClose: opt.onClose || null };
    return U.$('.sh', el);
  };
  U.closeSheet = function (quiet) {
    if (!cur) return false;
    var el = U.$('#sheet'), c = cur; cur = null;
    el.hidden = true; el.innerHTML = '';
    if (c.onClose && !quiet) { try { c.onClose(); } catch (e) { } }
    try { if (c.prev && c.prev.focus && document.contains(c.prev)) c.prev.focus({ preventScroll: true }); } catch (e) { }
    return true;
  };
  U.shake = function (el) {
    if (!el) return;
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    T.haptic([12, 40, 12]);
  };

  /* ---------- the amount field ----------
     The text is grouped while you type (25000 -> 25.000), the cursor stays where it was, and a decimal part is only allowed for a currency that has one. */
  function reformat(inp) {
    var d = K.cur(), v = inp.value, pos = inp.selectionStart == null ? v.length : inp.selectionStart;
    var ip = '', fp = '', dec = false, before = 0, i, ch;
    for (i = 0; i < v.length; i++) {
      ch = v.charAt(i);
      if (ch >= '0' && ch <= '9') {
        if (dec) { if (fp.length < d.dec) { fp += ch; if (i < pos) before++; } }
        else { ip += ch; if (i < pos) before++; }
      } else if (d.dec > 0 && !dec && ch === d.dsp) { dec = true; if (i < pos) before++; }
    }
    var lead = ip.length - ip.replace(/^0+(?=\d)/, '').length;
    ip = ip.replace(/^0+(?=\d)/, ''); before = Math.max(0, before - Math.min(lead, before));
    if (!ip && dec) ip = '0';
    var out = (ip ? ip.replace(/\B(?=(\d{3})+(?!\d))/g, d.grp) : '') + (dec ? d.dsp + fp : '');
    if (out === v) return;
    inp.value = out;
    var n = 0, p = 0;
    for (i = 0; i < out.length && n < before; i++) { ch = out.charAt(i); if ((ch >= '0' && ch <= '9') || (dec && ch === d.dsp)) n++; p = i + 1; }
    try { inp.setSelectionRange(p, p); } catch (e) { }
  }
  /* the number in an amount field (0 when it is empty) */
  U.amountValue = function (inp) {
    var d = K.cur(), s = String(inp.value || '').split(d.dsp).map(function (x) { return x.replace(/\D/g, ''); });
    if (!s[0] && !s[1]) return 0;
    return Number((s[0] || '0') + (d.dec && s[1] ? '.' + s[1].slice(0, d.dec) : ''));
  };
  U.setAmount = function (inp, n) { inp.value = K.input(Math.abs(Number(n) || 0)); };
  U.bindAmount = function (inp, onInput) {
    if (!inp || inp._bound) return; inp._bound = true;
    inp.setAttribute('inputmode', K.cur().dec ? 'decimal' : 'numeric'); inp.setAttribute('autocomplete', 'off');
    inp.addEventListener('input', function () { reformat(inp); if (onInput) onInput(inp); });
    inp.addEventListener('paste', function (e) {
      var txt = ''; try { txt = (e.clipboardData || g.clipboardData).getData('text'); } catch (x) { }
      var n = K.parse(txt); e.preventDefault();
      if (isNaN(n)) return;
      U.setAmount(inp, n); if (onInput) onInput(inp);
    });
  };
  U.bindAmounts = function (root) { U.$$('input.amt-in', root).forEach(function (i) { U.bindAmount(i); }); };
  /* the "000" key: rupiah amounts are mostly whole thousands */
  U.addZeros = function (inp) {
    if (!U.amountValue(inp) || inp.value.indexOf(K.cur().dsp) >= 0 && K.cur().dec) return;
    inp.value += '000'; reformat(inp);
    try { var l = inp.value.length; inp.setSelectionRange(l, l); } catch (e) { }
  };

  /* ---------- the daily reminder (Capacitor LocalNotifications through the parent shell) ---------- */
  var RID = 720001;
  U.remind = {
    available: function () { return !!T.plug('LocalNotifications'); },
    /* on=true schedules one notification a day at time t ("20:30") and asks for permission when that was never answered; resolves to {ok, why} */
    apply: function (on, t) {
      var LN = T.plug('LocalNotifications');
      if (!LN) return Promise.resolve({ ok: false, why: 'phone' });
      if (!on) return Promise.resolve().then(function () { return LN.cancel({ notifications: [{ id: RID }] }); }).then(function () { return { ok: true }; }, function () { return { ok: false, why: 'error' }; });
      var hm = String(t || '20:30').split(':'), granted = false;
      return Promise.resolve().then(function () { return LN.checkPermissions(); })
        .then(function (p) { return p.display === 'prompt' || p.display === 'prompt-with-rationale' ? LN.requestPermissions() : p; })
        .then(function (p) {
          granted = p.display === 'granted';
          if (!granted) return null;
          return Promise.resolve(LN.createChannel({ id: 'cash', name: 'Cash reminders', importance: 3 })).catch(function () { })
            .then(function () { return LN.cancel({ notifications: [{ id: RID }] }); })
            .then(function () {
              return LN.schedule({ notifications: [{ id: RID, title: 'Cash', body: 'Did you spend anything today? Add it now so the month stays right.',
                schedule: { on: { hour: +hm[0], minute: +hm[1] }, repeats: true, allowWhileIdle: true }, channelId: 'cash', extra: { go: 'cash', view: 'add' } }] });
            });
        })
        .then(function () { return granted ? { ok: true } : { ok: false, why: 'denied' }; }, function () { return { ok: false, why: 'error' }; });
    }
  };

  g.CU = U;
})(window);
