/* Forge Battle screens: the Battle tab, the card on Today, and the full-screen layer (#ov): the stand-firm screen when Forge opens, the urge
   screen with its timer, and the slip sheet. The rules are in battle.js and the words in battle-data.js.
   The full-screen layer has its own click handling. The screens behind it are drawn again whenever data changes, and that must never break it. */
(function () {
  'use strict';
  var FU = window.FU, FG = window.FG, FB = window.FB, D = window.FBD, T = window.TS, esc = T.esc, dk = T.dkey, add = T.addDays;
  var ui = FU.ui; ui.bDay = 0; ui.sinOpen = {}; ui.sinMore = {};
  var now = function () { return new Date(); };
  var $o = document.getElementById('ov'), $top = document.getElementById('top'), $view = document.getElementById('view');
  var URGE_MIN = 10, RING = 2 * Math.PI * 44;

  /* ---------- small pieces ---------- */
  function dw(n) { return n === 1 ? 'day' : 'days'; }
  function vq(v, cls) { return v ? '<blockquote class="vq ' + (cls || '') + '"><p>' + esc(v.t) + '</p><cite>' + esc(v.ref) + ' · ' + esc(D.TR) + '</cite></blockquote>' : ''; }
  function vo(v) { return v ? '<blockquote class="ovv"><p>' + esc(v.t) + '</p><cite>' + esc(v.ref) + ' · ' + esc(D.TR) + '</cite></blockquote>' : ''; }
  /* your own reasons, shown where they matter most */
  function whyBlock() { var w = FB.whys(); return w.length ? '<div class="ovy"><div class="ovk">Why I fight</div><ul>' + w.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : ''; }
  /* a piece of armor earned since the screen last showed one */
  function newBlock(p) { return p ? '<div class="ovnew">' + FB.armorSvg(p, true) + '<div><b>New armor: ' + esc(p.name) + '</b><span>' + esc(p.use) + '</span></div></div>' : ''; }
  function row(label, sub, right) { return '<div class="prow"><span>' + esc(label) + (sub ? '<span class="ls">' + esc(sub) + '</span>' : '') + '</span>' + right + '</div>'; }
  function pills(opts, cur, fn) { return '<div class="pills">' + opts.map(function (o) { return FU.pill(o[1], String(o[0]) === String(cur), function () { fn(o[0]); }); }).join('') + '</div>'; }
  function confirmBtn(id, label, sure, fn) {
    var armed = ui.confirm === id;
    return FU.btn(armed ? sure : label, function () { if (armed) { ui.confirm = null; fn(); } else { ui.confirm = id; FU.render(); } }, 'ghost');
  }
  function copyVerse(v) { FU.copy(v.t + ' (' + v.ref + ', ' + D.TR + ')').then(function (ok) { T.toast(ok ? 'Verse copied.' : 'Could not copy it.'); }); }
  function dayKey(off) { return dk(add(T.sod(now()), -off)); }
  /* a phone call or a chat, in the phone's own app (the installed app asks Android; a browser opens a new tab) */
  function openUrl(url) {
    var A = T.plug('App'), no = function () { T.toast('Could not open it on this phone.'); };
    if (A && A.openUrl) { try { Promise.resolve(A.openUrl({ url: url })).then(function (r) { if (r && r.completed === false) no(); }, no); } catch (e) { no(); } return; }
    try { window.open(url, '_blank', 'noopener'); } catch (e) { no(); }
  }
  function clk(t) { var d = new Date(t); return T.p2(d.getHours()) + ':' + T.p2(d.getMinutes()); }

  /* ---------- the full-screen layer ---------- */
  var oacts = {}, ok = 0, back = null, urge = null, sl = null, rt = 0;
  function oreg(fn) { var k = 'o' + (ok++); oacts[k] = fn; return k; }
  function ob(label, fn, kind) { return '<button class="ob ' + (kind || '') + '" data-o="' + oreg(fn) + '">' + esc(label) + '</button>'; }
  function op(label, on, fn) { return '<button class="op' + (on ? ' on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" data-o="' + oreg(fn) + '">' + esc(label) + '</button>'; }
  $o.addEventListener('click', function (e) { var b = e.target.closest('[data-o]'); if (b && oacts[b.dataset.o]) oacts[b.dataset.o](b, e); });
  function isOpen() { return !$o.hidden; }
  function stopTimer() { if (urge && urge.iv) { clearInterval(urge.iv); urge.iv = 0; } }
  function show(kind, label, build) {
    oacts = {}; ok = 0; var was = isOpen(), same = was && $o.dataset.kind === kind;
    $o.innerHTML = '<div class="ovw" role="dialog" aria-modal="true" aria-label="' + esc(label) + '">' + build() + '</div>';
    $o.dataset.kind = kind; $o.hidden = false;
    $top.setAttribute('inert', ''); $view.setAttribute('inert', '');
    if (!was) back = document.activeElement;
    if (!same) $o.scrollTop = 0;
    focusFirst();
  }
  function focusFirst() { var f = $o.querySelector('.ob:not(.t)'); if (f) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } } }
  function close() {
    stopTimer(); urge = null; sl = null; $o.hidden = true; $o.innerHTML = ''; delete $o.dataset.kind; oacts = {}; if (lifted) lift(false);
    $top.removeAttribute('inert'); $view.removeAttribute('inert');
    if (back && back.focus && document.contains(back)) { try { back.focus({ preventScroll: true }); } catch (e) { } } back = null;
    FU.refresh('battle', 'bhero', 'barmor', 'bverse', 'bboard', 'bweek');
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen()) { e.preventDefault(); close(); } });

  /* ---------- the reminder when Forge opens ---------- */
  function stand(preview) {
    var n = now(), r = FB.run(n), v = r.slipToday ? FB.slipVerse(n) : FB.reminder(n);
    if (!r.started) {
      show('stand', 'Battle', function () {
        return '<div class="ovk">Battle</div><h2 class="ovh">Fight the seven sins.</h2><p class="ovp">' + esc(D.TEXT.welcome) + '</p>' + whyBlock() + vo(v) +
          '<div class="ovb">' + ob('Start today', function () { FB.begin(now()); T.haptic(10); close(); FU.render(); T.toast('Day 0 starts now. Day 1 comes at midnight.'); }) + ob('Not now', close, 'g') + '</div>';
      });
    } else {
      show('stand', r.slipToday ? 'Start again' : 'Stand firm', function () {
        var sub = r.slipToday ? D.TEXT.after : r.days === 0 ? 'Day 0. Make it to midnight.' : 'Next: ' + r.next + ' ' + dw(r.next) + ', in ' + r.left + '.';
        return '<div class="ovk">' + (r.slipToday ? 'Battle · Start again' : 'Battle · Stand firm') + '</div><h2 class="ovh">' + (r.slipToday ? 'A fall is not the end.' : 'Stop PMO.<br>Stand firm today.') + '</h2>' +
          '<div class="ovn"><b>' + r.days + '</b><span>' + dw(r.days) + ' clean</span></div>' + FB.armorStrip(n) + '<p class="ovp">' + esc(sub) + '</p>' + newBlock(FB.armorNew(n)) + whyBlock() + vo(v) +
          '<div class="ovb">' + ob(r.slipToday ? 'I am starting again' : 'I am standing firm', function () { T.haptic(10); close(); }) + ob('I feel an urge', urgeScreen, 'g') + '</div>';
      });
    }
    if (!preview) FB.shown(n);
  }
  /* Forge is an iframe of the hub. When its tab is not the open one the frame is display:none: its page has no box on screen (the window width may still show the old number, so that is not used). Only the open tab may show the screen. */
  function visible() { var b = document.body; return !document.hidden && !!b && b.getBoundingClientRect().width > 0; }
  /* Forge sits in the hub. When it is not the open tab, the hub can lift its frame over everything, so the screen shows on any tab (the setting "Where"). The hub puts the frame back when the layer closes. */
  var lifted = false;
  function lift(on) {
    if (window.parent === window) return false;
    try { window.parent.postMessage(on ? { hubLift: 1 } : { hubDrop: 1 }, '*'); } catch (e) { return false; }
    lifted = !!on; return true;
  }
  function remind() {
    if (isOpen() || document.hidden || !FB.due(now())) return false;
    if (!visible() && !(FB.get().where === 'any' && lift(true))) return false;
    stand(); return true;
  }
  /* a little later, so a tap on the Battle notification (it sends "go to Battle" right after "the tab was shown") goes straight there */
  function soon() { clearTimeout(rt); rt = setTimeout(remind, 220); }
  function skip() { clearTimeout(rt); if (isOpen() && $o.dataset.kind === 'stand') close(); }

  /* ---------- an urge: wait it out ---------- */
  function left() { return Math.max(0, urge.end - Date.now()); }
  function mmss(ms) { var s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + T.p2(s % 60); }
  function urgeScreen() {
    var n = now(), v = FB.urgeVerse(n), id = FB.urgeStart(n);
    stopTimer(); urge = { t: id, end: Date.now() + URGE_MIN * 60000, total: URGE_MIN * 60000, done: false, iv: 0, ticks: {}, verse: v };
    drawUrge(); urge.iv = setInterval(tick, 1000); T.haptic(10);
    FU.refresh('bhero', 'bweek');
  }
  /* reach out: the person you chose (a call, a chat), and your own apps locked for half an hour */
  function lockRow() {
    var LK = FG.lock; if (!LK || !FU.lock) return '';
    var s = LK.state(now());
    if (s.active) return '<p class="ovp ovlk">Your apps are locked until ' + clk(s.until) + '.</p>';
    return LK.apps().length ? ob('Lock my apps for 30 minutes', startLock, 'g') : '';
  }
  function startLock() {
    var m = FG.lock.start(30, false, now(), 'Urge');
    if (!m) { T.toast('Choose the apps to lock first (Forge, Lock).'); return; }
    T.haptic(14); FU.lock.sync(true);
    T.toast(FU.lock.link.mode === 'web' ? 'Locked for 30 minutes. App Lock only works in the installed app.' : 'Apps locked for 30 minutes.');
    if (urge) drawUrge();
    FU.render();
  }
  function reachBlock() {
    var c = FB.contact(), h = '';
    if (c) h += ob('Call ' + c.name, function () { openUrl(c.call); }, 'g') + ob('WhatsApp ' + c.name, function () { openUrl(c.wa); }, 'g');
    h += lockRow();
    return h ? '<div class="ovx"><div class="ovk">Reach out</div>' + h + '</div>' : '';
  }
  function drawUrge() {
    show('urge', 'Urge', function () {
      var ms = left(), steps = D.STEPS.map(function (t, i) {
        var on = !!urge.ticks[i];
        return '<li><button class="' + (on ? 'on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" data-o="' + oreg(function () { urge.ticks[i] = !urge.ticks[i]; T.haptic(6); drawUrge(); }) + '"><span class="n">' + (i + 1) + '</span><span class="tx">' + esc(t) + '</span></button></li>';
      }).join('');
      return '<div class="ovk">Urge · it will pass</div><h2 class="ovh">' + (urge.done ? 'You made it.' : 'Stop. Do not feed it.') + '</h2>' +
        '<div class="ovr"><svg viewBox="0 0 100 100" role="img" aria-label="Time left"><circle class="t" cx="50" cy="50" r="44"/><circle class="p" id="ovring" cx="50" cy="50" r="44" stroke-dasharray="' + RING.toFixed(2) + '" stroke-dashoffset="' + (urge.done ? 0 : (RING * ms / urge.total)).toFixed(2) + '" transform="rotate(-90 50 50)"/><text id="ovtime" x="50" y="57" text-anchor="middle">' + (urge.done ? '0:00' : mmss(ms)) + '</text></svg>' +
        '<p>' + esc(urge.done ? D.TEXT.made : 'An urge rises and fades in about 10 to 20 minutes. Wait it out, and do the steps below.') + '</p></div>' +
        vo(urge.verse) + whyBlock() + '<ol class="ovs">' + steps + '</ol>' + reachBlock() +
        '<div class="ovb">' + ob(urge.done ? 'Done' : 'I made it', madeIt) + (urge.done ? '' : ob('Give me 10 more minutes', more, 'g')) + ob('I fell', openSlip, 't') + '</div>';
    });
  }
  function tick() {
    if (!urge || !isOpen() || $o.dataset.kind !== 'urge') return;
    var ms = left();
    if (ms <= 0 && !urge.done) { urge.done = true; stopTimer(); FB.urgeEnd(urge.t, true); T.haptic(15); drawUrge(); FU.refresh('bhero', 'bweek'); return; }
    var tm = document.getElementById('ovtime'), rg = document.getElementById('ovring');
    if (tm) tm.textContent = mmss(ms);
    if (rg) rg.setAttribute('stroke-dashoffset', (RING * ms / urge.total).toFixed(2));
  }
  function madeIt() { if (urge && !urge.done) FB.urgeEnd(urge.t, true); T.haptic(12); if (urge && !urge.done) T.toast('Well done. One urge beaten.'); close(); }
  function more() { urge.end += URGE_MIN * 60000; urge.total += URGE_MIN * 60000; drawUrge(); }

  /* ---------- a slip: be honest, then get up ---------- */
  function openSlip() { stopTimer(); sl = { why: '', ago: 0 }; drawSlip(); }
  function drawSlip() {
    var n = now(), r = FB.run(n), v = FB.slipVerse(n);
    show('slip', 'I fell', function () {
      var why = D.TRIG.map(function (t) { var on = sl.why === t; return op(t, on, function () { sl.why = on ? '' : t; drawSlip(); }); }).join('');
      var when = [[0, 'Today'], [1, 'Yesterday']].map(function (o) { return op(o[1], sl.ago === o[0], function () { sl.ago = o[0]; drawSlip(); }); }).join('');
      return '<div class="ovk">Be honest. Then get up.</div><h2 class="ovh">It happened.</h2><p class="ovp">What was behind it? You can skip this.</p><div class="ovps">' + why + '</div>' +
        '<p class="ovp" style="margin-top:18px">When was it?</p><div class="ovps">' + when + '</div>' + vo(v) +
        '<p class="ovp">' + (r.started ? 'Your count goes back to day 0.' + (r.best ? ' Your best run (' + r.best + ' ' + dw(r.best) + ') stays.' : '') : 'Your count starts at day 0.') + ' ' + esc(D.TEXT.after) + '</p>' +
        '<div class="ovb">' + ob('Log it and start again', commitSlip) + ob('Cancel', close, 'g') + '</div>';
    });
  }
  function commitSlip() {
    var n = now(), k = sl.ago ? dayKey(1) : undefined; FB.slip(sl.why, n, k); T.haptic(15);
    close(); if (FU.view === 'today' || FU.view === 'battle') FU.render();
    T.toast('Logged. Get up and go again.');
    setTimeout(function () { FU.refresh('bhero'); }, FB.UNDO + 500);
  }

  /* ---------- the Today card ---------- */
  FU.regions.battle = function () {
    if (!FB.get().on) return '';
    var n = now(), r = FB.run(n), open = function () { FU.go('battle'); };
    if (!r.started) return FU.card('Battle', 'shield', '<p>' + esc(D.TEXT.welcome) + '</p><div class="actions">' + FU.btn('Start the Battle', open) + '</div>');
    var v = r.slipToday ? FB.slipVerse(n) : FB.guard(n);
    return FU.card('Battle', 'shield',
      '<div class="bnum"><div><div class="eyebrow">Days clean</div><div class="num">' + r.days + '<small>' + dw(r.days) + '</small></div></div>' + (r.best ? '<span class="tag">Best ' + r.best + '</span>' : '') + '</div>' +
      FB.armorStrip(n) + '<div style="margin-top:12px">' + vq(v, 'clamp') + '</div>' +
      '<div class="actions">' + FU.btn('I feel an urge', urgeScreen) + FU.btn('Open Battle', open, 'ghost') + '</div>');
  };

  /* ---------- the Battle tab ---------- */
  FU.regions.bhero = function () {
    var n = now(), r = FB.run(n), h = '';
    if (!r.started) {
      return FU.card('Days clean', 'shield', '<p>' + esc(D.TEXT.welcome) + '</p><p class="note">Day 0 is the day you start. Day 1 comes at midnight, and the count goes up at every midnight after that.</p>' +
        '<div class="actions">' + FU.btn('Start today', function () { FB.begin(now()); T.haptic(10); FU.render(); T.toast('Day 0 starts now. Day 1 comes at midnight.'); }) + '</div>');
    }
    var cap = r.slipToday ? 'You fell today. Today is day 0. Get up and keep going.' : r.days === 0 ? 'Day 0. Make it to midnight.' : r.left + ' ' + dw(r.left) + ' to the ' + r.next + '-day milestone';
    h += '<div class="hero"><div><div class="eyebrow">Since ' + esc(FU.mon(r.since)) + '</div><div class="num">' + r.days + '<small>' + dw(r.days) + '</small></div><div class="cap">' + esc(cap) + '</div></div>' + FU.ring(r.pc) + '</div>';
    var u = FB.urges(n), chips = '';
    if (r.best > 0) chips += '<span class="chip' + (r.record ? ' solid' : '') + '">' + (r.record ? 'Your best run so far' : 'Best: ' + r.best + ' ' + dw(r.best)) + '</span>';
    if (u.week) chips += '<span class="chip">Urges this week: ' + u.week + ' (got through ' + u.weekOk + ')</span>';
    if (chips) h += '<div class="chips">' + chips + '</div>';
    if (FB.canUndo(n)) h += '<div class="callout" style="margin-top:14px"><b>Logged.</b> The count is back at day 0. Tapped it by mistake? ' + FU.btn('Undo', function () { if (FB.undo(now())) { T.toast('Taken back.'); FU.render(); } else { T.toast('Too late to undo it.'); FU.refresh('bhero'); } }, 'text') + '</div>';
    h += '<div class="actions">' + FU.btn('I feel an urge', urgeScreen) + FU.btn('I fell', openSlip, 'ghost') + '</div><p class="note">' + esc(D.TEXT.why) + '</p>';
    return FU.card('Days clean', 'shield', h);
  };

  /* the armor of God: one piece for each stretch of days kept; tap a piece to read it */
  ui.armSel = -1;
  FU.regions.barmor = function () {
    var n = now(), a = FB.armor(n), r = FB.run(n), nw = FB.armorNew(n), h = '';
    var sel = ui.armSel >= 0 && ui.armSel < a.count ? ui.armSel : Math.max(0, a.n - 1), p = D.ARMOR[sel], on = sel < a.n;
    if (nw) h += '<div class="callout cl" style="margin-bottom:14px"><span><b>New piece: ' + esc(nw.name) + '.</b> You earned it.</span>' + FU.btn('Got it', function () { FB.seeArmor(now()); T.haptic(8); FU.refresh('barmor'); }, 'text') + '</div>';
    h += '<div class="armor" role="group" aria-label="Pieces of armor">' + D.ARMOR.map(function (q, i) {
      var o = i < a.n;
      return '<button class="at' + (i === sel ? ' sel' : '') + '" aria-pressed="' + (i === sel ? 'true' : 'false') + '" aria-label="' + esc(q.name + (o ? ', earned' : ', comes at day ' + q.day)) + '" data-act="' + FU.reg(function () { ui.armSel = i; T.haptic(5); FU.refresh('barmor'); }) + '">' + FB.armorSvg(q, o) + '<span>Day ' + q.day + '</span></button>';
    }).join('') + '</div>';
    var left = on ? 'Earned' : a.next && a.next.piece.id === p.id ? a.next.left + ' ' + dw(a.next.left) + ' to go' : 'Comes at day ' + p.day;
    h += '<div class="aw"><b>' + esc(p.name) + '</b><span class="dim">' + esc(left) + '</span></div>' + vq({ t: p.t, ref: p.ref }) + '<p class="note">' + esc(p.use) + '</p>' +
      '<p class="note">' + (r.started ? 'Days kept: ' + a.kept + '. ' : 'Start counting and the first piece comes on day 1. ') + esc(D.TEXT.armor) + '</p>';
    return FU.card('Armor of God', 'shield', h, '<span class="tag">' + a.n + ' of ' + a.count + '</span>');
  };

  FU.regions.bverse = function () {
    var v = FB.guard(now());
    return FU.card('Verse of the day', 'book', vq(v) + '<div class="actions" style="margin-top:14px">' + FU.btn('Next verse', function () { FB.nextVerse(now()); T.haptic(6); FU.refresh('bverse', 'battle'); }, 'ghost mini') + FU.btn('Copy', function () { copyVerse(v); }, 'text') + '</div>', '<span class="tag">' + esc(D.TR) + '</span>');
  };

  /* the seven sins: mark each one held or fell for the day; open a sin for what it looks like, how to fight it and its verses */
  FU.regions.bboard = function () {
    var n = now(), fd = ui.bDay === 0 ? n : add(T.sod(n), -1), k = dayKey(ui.bDay), m = FB.marks(k), fo = FB.focus(fd), done = !!FB.practiced(k)[fo.id], held = 0;
    var rows = D.SINS.map(function (s) {
      var v = m[s.id] || 0, open = !!ui.sinOpen[s.id], sub = s.virtue + (s.id === fo.id ? (ui.bDay === 0 ? ' · today\'s focus' : ' · yesterday\'s focus') : '');
      if (v === 1) held++;
      var tog = FU.reg(function () { ui.sinOpen[s.id] = !ui.sinOpen[s.id]; FU.refresh('bboard'); });
      var mk = function (val, label, aria) {
        return '<button class="mb' + (v === val ? ' on' : '') + '" aria-pressed="' + (v === val ? 'true' : 'false') + '" aria-label="' + esc(s.name + ': ' + aria) + '" data-act="' + FU.reg(function () { FB.mark(s.id, v === val ? 0 : val, now(), dayKey(ui.bDay)); T.haptic(8); FU.refresh('bboard', 'bweek'); }) + '">' + label + '</button>';
      };
      var body = '';
      if (open) {
        var vs = FB.sinVerses(s.id), more = !!ui.sinMore[s.id], shown = more ? vs : vs.slice(0, 2);
        body = '<div class="sb"><p class="note" style="margin-top:0">' + esc(s.line) + '</p>' +
          '<div class="lh">You may notice</div><ul class="bl">' + s.tells.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
          '<div class="lh">Fight it with ' + esc(s.virtue.toLowerCase()) + '</div><ul class="bl">' + s.weapons.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
          '<div class="lh">The Word</div>' + shown.map(function (x) { return vq(x); }).join('') +
          (vs.length > 2 ? '<div class="actions" style="margin-top:8px">' + FU.btn(more ? 'Fewer verses' : 'All ' + vs.length + ' verses', function () { ui.sinMore[s.id] = !more; FU.refresh('bboard'); }, 'text') + '</div>' : '') + '</div>';
      }
      return '<div class="sn' + (open ? ' open' : '') + '"><div class="sr"><button class="sm" aria-expanded="' + (open ? 'true' : 'false') + '" data-act="' + tog + '"><svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg><span class="sx"><b>' + esc(s.name) + '</b><span>' + esc(sub) + '</span></span></button>' +
        '<span class="mk">' + mk(1, 'Held', 'held') + mk(2, 'Fell', 'fell') + '</span></div>' + body + '</div>';
    }).join('');
    var weap = '<div class="callout" style="margin-bottom:6px"><b>' + (ui.bDay === 0 ? 'Focus today: ' : 'Yesterday\'s focus: ') + esc(fo.name) + '.</b> Fight it with ' + esc(fo.virtue.toLowerCase()) + '. ' + esc(FB.weapon(fo.id, fd)) +
      '<div style="margin-top:10px">' + FU.pill(done ? 'Practice done' : 'Mark practice done', done, function () { FB.practice(fo.id, done ? 0 : 1, now(), k); T.haptic(done ? 6 : 12); FU.refresh('bboard', 'bweek'); }) + '</div></div>';
    var seg = FU.seg([[0, 'Today'], [1, 'Yesterday']], ui.bDay, function (v) { ui.bDay = Number(v); FU.refresh('bboard'); });
    return FU.card('The seven sins', 'target', '<div style="margin-bottom:12px">' + seg + '</div>' + weap + '<div class="sins">' + rows + '</div><p class="note">At the end of the day, mark each one: held, or fell. Be honest. A fall to Lust is marked for you when you log a slip. Tap a name to see what it looks like and how to fight it. The practice is one small act of the day\'s virtue: do it, then tick it.</p>',
      '<span class="tag">' + held + ' held</span>');
  };

  function events() {
    var b = FB.get(), out = [];
    b.slips.slice(0, 6).forEach(function (s) { out.push({ t: s.t, a: 'Fell' + (s.why ? ' · ' + s.why : '') }); });
    b.urges.slice(0, 6).forEach(function (u) { out.push({ t: u.t, a: 'Urge' + (u.ok ? ' · got through it' : '') }); });
    return out.sort(function (x, y) { return y.t - x.t; }).slice(0, 6);
  }
  function pattern() {
    var i = FB.insight(), p = []; if (!i) return '';
    if (i.why && i.why.n >= 2) p.push('"' + i.why.k + '" is the most common reason (' + i.why.n + ' of ' + i.n + ')');
    if (i.when && i.when.n >= 2) p.push('most slips come ' + i.when.k + ' (' + i.when.n + ' of ' + i.n + ')');
    return p.length ? '<div class="callout" style="margin-top:14px"><b>Pattern:</b> ' + esc(p.join('; ')) + '. Plan for that moment.</div>' : '';
  }
  /* the last 28 days: the sin you fell to most (with its weapon), and one you held every time */
  function strengthNote(n) {
    var st = FB.strength(n), p = []; if (!st) return '';
    if (st.weak) p.push('hardest was ' + st.weak.name + ' (' + st.weak.fell + (st.weak.fell === 1 ? ' fall' : ' falls') + ')');
    if (st.strong) p.push('you held ' + st.strong.name + ' every time (' + st.strong.held + ')');
    if (!p.length) return '';
    return '<div class="callout" style="margin-top:14px"><b>Last 28 days:</b> ' + esc(p.join('; ')) + '.' + (st.weak ? ' Fight it with ' + esc(D.SINS.filter(function (x) { return x.id === st.weak.id; })[0].virtue.toLowerCase()) + ': ' + esc(FB.weapon(st.weak.id, n)) : '') + '</div>';
  }
  /* the three hours when most urges and falls happen, and what to do about it */
  function dangerNote() {
    var dg = FB.danger(); if (!dg) return '';
    var hh = function (h) { return T.p2(h) + ':00'; };
    return '<div class="callout" style="margin-top:14px"><b>Danger hours:</b> ' + dg.n + ' of your ' + dg.of + ' urges and falls came between ' + hh(dg.from) + ' and ' + hh(dg.to) + '. Plan for it: phone out of the bedroom, or lock your apps before then.' +
      '<div>' + FU.btn('Open Lock', function () { FU.lock.open(); }, 'text lnk') + '</div></div>';
  }
  FU.regions.bweek = function () {
    var n = now(), w = FB.week(n), u = FB.urges(n), h = '<div class="wk"><span></span>' + w.keys.map(function (k) { return '<span class="wd">' + esc(FU.letter(k)) + '</span>'; }).join('');
    w.sins.forEach(function (s) {
      h += '<span class="wl">' + esc(s.name) + '</span>' + s.cells.map(function (c, i) { return '<i class="wc' + (c === 1 ? ' h' : c === 2 ? ' f' : '') + '" role="img" aria-label="' + esc(s.name + ', ' + FU.short(w.keys[i]) + ': ' + (c === 1 ? 'held' : c === 2 ? 'fell' : 'not marked')) + '">' + (c === 2 ? '×' : '') + '</i>'; }).join('');
    });
    h += '</div><div class="legend"><i class="wc h" style="width:11px;height:11px;border-radius:3px"></i>Held <i class="wc f" style="width:11px;height:11px;border-radius:3px;margin-left:8px"></i>Fell <i class="wc" style="width:11px;height:11px;border-radius:3px;margin-left:8px"></i>Not marked</div>';
    h += '<div class="rows" style="margin-top:12px"><div class="row"><span>Held this week</span><span class="right tn b">' + w.held + '</span></div><div class="row"><span>Fell this week</span><span class="right tn b">' + w.fell + '</span></div>' +
      '<div class="row"><span>Practice done</span><span class="right tn b">' + w.practice + ' of 7 days</span></div>' +
      '<div class="row"><span>Urges this week</span><span class="right tn b">' + u.week + (u.week ? ' (got through ' + u.weekOk + ')' : '') + '</span></div></div>' + pattern() + strengthNote(n) + dangerNote();
    var ev = events();
    if (ev.length) h += '<div class="lbl mt">Recent</div>' + ev.map(function (e) { return '<div class="ev"><span>' + esc(e.a) + '</span><span>' + esc(FU.short(dk(new Date(e.t)))) + '</span></div>'; }).join('');
    return FU.card('This week', 'chart', h);
  };

  /* your own reasons, and one person you can reach in a moment of weakness */
  var WH = ['e.g. I want to be a man I respect', 'e.g. My family deserves the best of me', 'e.g. God made me for more than this'];
  function whyCard() {
    var b = FB.get(), tryIt = function (k) { return function () { var c = FB.contact(); if (!c) { T.toast('Type a phone number first.'); return; } openUrl(c[k]); }; };
    var h = '<div class="lbl">Why I fight</div><p class="note" style="margin:0 0 10px">' + esc(D.TEXT.whyHint) + '</p>';
    h += [0, 1, 2].map(function (i) {
      return '<div style="margin-bottom:8px">' + FU.input({ v: b.why[i], ph: WH[i], label: 'Reason ' + (i + 1), attrs: 'maxlength="' + FB.WHYMAX + '" autocomplete="off"', fn: function (v) { FB.set('why.' + i, v); } }) + '</div>';
    }).join('');
    h += '<div class="lbl mt">My person</div><p class="note" style="margin:0 0 10px">' + esc(D.TEXT.person) + '</p><div class="tfs">' +
      '<label class="tf"><span>Name</span>' + FU.input({ v: b.person.name, ph: 'e.g. Pastor Daniel', label: 'Name of my person', attrs: 'maxlength="30" autocomplete="off"', fn: function (v) { FB.set('person.name', v); } }) + '</label>' +
      '<label class="tf"><span>Phone or WhatsApp</span>' + FU.input({ type: 'tel', ev: 'input', v: b.person.tel, ph: '0812 3456 7890', label: 'Phone number of my person', attrs: 'maxlength="24" autocomplete="off"', fn: function (v) { FB.set('person.tel', v); } }) + '</label></div>' +
      '<p class="note">A number that starts with 0 is read as an Indonesian number (+62). It stays on this phone.</p>' +
      '<div class="actions">' + FU.btn('Try the call', tryIt('call'), 'ghost mini') + FU.btn('Try WhatsApp', tryIt('wa'), 'ghost mini') + '</div>' +
      '<div class="lbl mt">Lock</div><p class="note" style="margin:0 0 4px">Choose the apps to lock in Lock, and the urge screen gets a button that locks them for 30 minutes.</p><div class="actions" style="margin-top:4px">' + FU.btn('Open Lock', function () { FU.lock.open(); }, 'text lnk') + '</div>';
    return FU.card('My why and my person', 'flame', h);
  }
  function settingsCard() {
    var b = FB.get(), N = b.night, h = '', avail = FU.notif.available;
    var st = !avail ? 'The night verse is delivered by the installed Android app. In a browser nothing is sent.' : FU.notif.perm === 'denied' ? 'Notifications are blocked for this app. Allow them in Android settings, then reopen Forge.' : '';
    h += '<div class="lbl">Stand-firm screen</div>' + FU.seg([['open', 'Every time'], ['daily', 'Once a day'], ['off', 'Off']], b.remind, function (v) { FB.set('remind', v); FU.render(); });
    if (b.remind !== 'off') h += '<div class="lbl mt">Where</div>' + FU.seg([['any', 'Anywhere in TS'], ['forge', 'Only in Forge']], b.where, function (v) { FB.set('where', v); FU.render(); });
    if (b.remind === 'open') h += '<div class="lbl mt">Not again within</div>' + pills([[10, '10 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours']], b.gap, function (v) { FB.set('gap', v); FU.render(); });
    h += '<p class="note">' + (b.remind === 'off' ? 'Off: nothing shows when you open the app.' : (b.where === 'any' ? 'It shows when you open TS, and when you come back to it. ' : 'It shows when the Forge tab is the open one. ') + 'You see your days clean, a verse, your reasons and the urge button.') + '</p>';
    h += '<div style="margin-top:8px">' + row('Night verse', 'A notification with a verse before bed', FU.pill(N.on ? 'On' : 'Off', N.on, function () {
      var on = !FB.get().night.on; FB.set('night.on', on);
      if (on) FU.ensureNotif().then(function (okk) { if (!okk && FU.notif.available) T.toast('Allow notifications in Android settings to get the night verse.'); });
      FU.rescheduleSoon(); FU.render();
    })) + '</div>';
    if (N.on) {
      h += '<div class="lbl mt">When</div>' + FU.seg([['bed', 'Before bed'], ['fixed', 'At a time']], N.auto ? 'bed' : 'fixed', function (v) { FB.set('night.auto', v === 'bed'); FU.rescheduleSoon(); FU.render(); });
      h += N.auto ? '<p class="note">An hour before your bed time, and never during a shift. It follows your shifts.</p>' :
        '<div class="tfs one"><label class="tf"><span>Night verse time</span>' + FU.input({ type: 'time', v: N.t, label: 'Night verse time', cls: 'ti', fn: function (v) { if (!v) return; FB.set('night.t', v); FU.rescheduleSoon(); } }) + '</label></div>';
      h += '<p class="note">The verse is chosen so that it is safe to read on a lock screen.</p>';
    }
    if (st) h += '<div class="callout" style="margin-top:12px">' + esc(st) + '</div>';
    h += '<div class="actions">' + FU.btn('Preview the stand-firm screen', function () { stand(true); }, 'ghost') + '</div>';
    return FU.card('Reminders', 'bell', h);
  }
  function dataCard() {
    var b = FB.get();
    return FU.card('Battle', 'layers',
      row('Show Battle', 'The card on Today and the stand-firm screen', FU.pill(b.on ? 'On' : 'Off', b.on, function () { FB.set('on', !FB.get().on); FU.rescheduleSoon(); FU.render(); })) +
      '<p class="note">' + esc(D.TEXT.help) + ' Verses are from the ' + esc(D.TR) + ' (King James Version). Your count, checks, urges, reasons and phone number stay on this phone, in the Today backup. They are never sent to Claude.</p>' +
      '<div class="actions">' + confirmBtn('battle-erase', 'Erase Battle data', 'Tap again to erase Battle', function () { FB.erase(); T.toast('Battle is back to a clean start.'); FU.rescheduleSoon(); FU.render(); }) + '</div>');
  }

  FU.views.battle = function () {
    var h = '<div class="greet"><div><h1>Battle</h1><p>Seven sins. One goal: the best of you.</p></div></div>';
    h += FU.region('bhero', FU.regions.bhero()) + FU.region('barmor', FU.regions.barmor()) + FU.region('bverse', FU.regions.bverse()) + FU.region('bboard', FU.regions.bboard()) + FU.region('bweek', FU.regions.bweek());
    return '<div class="bview">' + h + whyCard() + settingsCard() + dataCard() + '</div>';
  };

  /* what boot.js and the hub use */
  FU.battle = { remind: remind, soon: soon, skip: skip, stand: stand, urge: urgeScreen, slip: openSlip, close: close, isOpen: isOpen, visible: visible, focus: focusFirst, lifted: function () { return lifted; },
    /* the Android back button: close the full-screen layer first */
    back: function () { if (isOpen()) { close(); return true; } return false; } };
})();
