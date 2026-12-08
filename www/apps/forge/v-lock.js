/* Forge: Lock. The Lock screen, the small Lock card on Today and Reset, and the link to App Lock on the phone (the Capacitor plugin "AppLock").
   lock.js decides what is locked and when. This file shows it and sends it to the phone. In a browser there is no App Lock: everything can be set
   up and looked at there, but nothing is blocked. */
(function () {
  'use strict';
  var FU = window.FU, FG = window.FG, T = window.TS, esc = T.esc, dk = T.dkey, LK = FG.lock, ui = FU.ui;
  var MIN = 60000, DAY = 864e5, WAIT = 60;                         /* seconds to wait before a lock can be ended early */
  ui.lkPick = false; ui.lkQ = ''; ui.lkDur = 60; ui.lkHard = true; ui.lkEnd = null; ui.lkFrom = 'today'; ui.lkRestr = false;
  var now = function () { return new Date(); };

  /* =================== the phone =================== */
  function cap() { try { return (window.parent && window.parent.Capacitor) || window.Capacitor || null; } catch (e) { return window.Capacitor || null; } }
  function native() { try { var C = cap(); return !!(C && C.isNativePlatform && C.isNativePlatform()); } catch (e) { return false; } }
  var plug = null;
  function plugin() {
    if (plug) return plug;
    plug = T.plug('AppLock');
    if (!plug && native()) { try { var C = cap(); if (C && C.registerPlugin) plug = C.registerPlugin('AppLock'); } catch (e) { plug = null; } }
    return plug;
  }
  function call(name, arg) {
    var p = plugin(); if (!p) return Promise.reject(new Error('App Lock is not part of this app'));
    try { return Promise.resolve(arg === undefined ? p[name]() : p[name](arg)); } catch (e) { return Promise.reject(e); }
  }
  /* mode: web (a browser, no App Lock), unknown (asking the phone), missing (the app was built without App Lock), ready (App Lock answered) */
  var S = { mode: plugin() ? 'unknown' : native() ? 'missing' : 'web', st: null, list: null, loadingApps: false, stats: null, err: '', at: 0 };
  var msg = function (e) { return String((e && e.message) || e || ''); };

  /* what the phone says: is the Android switch on, is it running, is a lock active */
  function refresh() {
    if (!plugin()) { S.mode = native() ? 'missing' : 'web'; S.st = null; S.at = Date.now(); return Promise.resolve(S); }
    return call('status').then(function (r) { S.mode = 'ready'; S.st = r && typeof r === 'object' ? r : {}; S.err = ''; },
      function (e) { S.mode = 'missing'; S.st = null; S.err = msg(e); }).then(function () { S.at = Date.now(); return S; });
  }
  function loadStats() {
    if (S.mode !== 'ready') return Promise.resolve();
    return call('getStats').then(function (r) { S.stats = r && typeof r === 'object' ? r : null; }, function () { });
  }
  /* the apps on this phone (for the list); without App Lock the short catalogue of well-known apps is shown instead */
  function loadApps() {
    if (!plugin()) return Promise.resolve(null);
    S.loadingApps = true;
    return call('getApps').then(function (r) {
      S.list = ((r && r.apps) || []).filter(function (a) { return a && typeof a.p === 'string' && a.p; }).map(function (a) { return { p: a.p, n: String(a.n || a.p) }; });
    }, function () { S.list = null; }).then(function () { S.loadingApps = false; return S.list; });
  }
  function appList() {
    if (S.list && S.list.length) return S.list.map(function (a) { return { p: a.p, n: a.n, g: LK.group(a.p) }; });
    return LK.catalog();
  }

  /* send the apps and the lock windows to the phone. Quiet when nothing changed, unless force is set (after you start or end a lock). */
  var sent = '', sentAt = 0, syncTimer = 0;
  function sig(json) { try { var o = JSON.parse(json); return JSON.stringify([o.strict, o.packages, o.windows]); } catch (e) { return json; } }
  function sync(force) {
    clearTimeout(syncTimer);
    if (!plugin()) return Promise.resolve(false);
    var json = LK.payload(now()), g = sig(json);
    if (!force && g === sent && Date.now() - sentAt < 30 * MIN) return Promise.resolve(true);
    return call('setConfig', { json: json }).then(function (r) {
      sent = g; sentAt = Date.now();
      if (r && typeof r === 'object' && r.supported) { S.mode = 'ready'; S.st = r; }
      return true;
    }, function (e) { S.err = msg(e); return false; });
  }
  function syncSoon(ms) { clearTimeout(syncTimer); syncTimer = setTimeout(function () { sync(false); }, ms == null ? 700 : ms); }
  /* after a change to the apps, the rules or a lock: the phone hears about it straight away */
  function changed() {
    return sync(true).then(function (ok) { if (!ok && plugin() && S.mode === 'ready') T.toast('Could not reach App Lock. Open the Lock screen to check it.'); return ok; });
  }
  function openAndroid(name) { call(name).catch(function () { T.toast('Could not open that Android screen. Open it from Android Settings yourself.'); }); }

  var inflight = null;
  function check() {
    if (inflight) return inflight;
    inflight = refresh().then(loadStats).then(function () { inflight = null; lastSig = sigNow(); paint(); }, function () { inflight = null; });
    return inflight;
  }
  /* the Lock screen asks the phone each time it is opened (not more than once every 1.5 seconds) */
  function kick() { if (FU.view === 'lock' && !ui.lkPick && Date.now() - S.at > 1500) check(); }
  /* redraw the parts of Lock that are on screen. The box where you type "unlock" is left alone while you are typing in it. */
  function paint() {
    if (ui.lkPick) return;
    if (FU.view === 'lock' && ui.lkNeeds !== needsAndroid() && !FU.editing()) { FU.render(); return; }      /* the set-up card changes place */
    var names = ['lock', 'lksetup', 'lknext', 'lkweek']; if (!FU.editing()) names.push('lkstat');
    FU.refresh.apply(null, names);
  }

  /* =================== small helpers =================== */
  function clk(ms) { return FU.clock(new Date(ms)); }
  function dayDiff(ms, d) { return Math.round((T.sod(new Date(ms)).getTime() - T.sod(d).getTime()) / DAY); }
  function dayWord(ms, d, lower) { var n = dayDiff(ms, d), w = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : FU.short(dk(new Date(ms))); return lower && n >= 0 && n <= 1 ? w.toLowerCase() : w; }
  function mmss(sec) { return Math.floor(sec / 60) + ':' + T.p2(sec % 60); }
  function hmm(ms) { var m = Math.max(0, Math.ceil(ms / MIN)); return Math.floor(m / 60) + ':' + T.p2(m % 60); }
  function plural(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
  /* while a lock runs, the apps and the rules can get stricter but not looser (see lock.js) */
  function frozenMsg() {
    var s = LK.state(now());
    T.toast(s.active ? 'A lock is running until ' + clk(s.until) + '. Until it ends the rules and apps can only get stricter' + (s.canBreak ? ', unless you end the lock.' : '.') : 'Try again.');
  }
  /* a change to a rule or an option */
  function setRule(path, v) {
    if (LK.set(path, v, now()) === false) { frozenMsg(); return; }
    T.haptic(6); changed(); FU.render();
  }
  function pills(opts, cur, fn) { return '<div class="pills">' + opts.map(function (o) { return FU.pill(o[1], String(o[0]) === String(cur), function () { fn(o[0]); }); }).join('') + '</div>'; }
  function row(label, sub, right) { return '<div class="prow rem"><span>' + esc(label) + (sub ? '<span class="ls">' + esc(sub) + '</span>' : '') + '</span><span class="hm">' + right + '</span></div>'; }
  function detailsCard(key, title, icon, sub, body) {
    return '<section class="card cfg-card"><details class="cfg"' + FU.det(key, false) + '><summary>' + FU.ic(icon) + '<span class="sx">' + esc(title) + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span></summary>' + body + '</details></section>';
  }

  /* =================== navigation =================== */
  function openLock() { if (FU.view !== 'lock') ui.lkFrom = FU.view; ui.lkPick = false; FU.go('lock'); }
  function back() { ui.lkPick = false; ui.lkEnd = null; FU.go(ui.lkFrom === 'reset' ? 'reset' : 'today'); }
  function openPick() {
    if (FU.view !== 'lock') ui.lkFrom = FU.view;
    ui.lkPick = true; ui.lkQ = ''; S.list = null; FU.go('lock');
    loadApps().then(function () { if (ui.lkPick) FU.refresh('lkpick'); });
  }

  /* =================== the status card, "Lock now" and ending early =================== */
  function startLock() {
    var m = LK.start(ui.lkDur, ui.lkHard, now());
    if (!m) { T.toast(LK.apps().length ? 'Could not start the lock.' : 'Choose the apps first.'); return; }
    T.haptic(14); ui.lkEnd = null; changed(); FU.render();
    T.toast('Locked until ' + clk(m.e) + (m.hard ? '. You have two minutes to undo it.' : '.'));
  }
  function undoLock() {
    if (!LK.undo(now())) { T.toast('The two minutes are over.'); FU.render(); return; }
    T.haptic(10); changed(); FU.render(); T.toast('The lock is cancelled.');
  }
  function endNow() {
    var e = ui.lkEnd; if (!e) return;
    var s = LK.state(now()); if (!s.active) { ui.lkEnd = null; FU.render(); T.toast('The lock already ended.'); return; }
    if ((e.txt || '').trim().toLowerCase() !== 'unlock' || Date.now() - e.t0 < WAIT * 1000) return;
    if (!LK.breakNow(now())) { ui.lkEnd = null; FU.render(); T.toast('This lock cannot be ended early.'); return; }
    ui.lkEnd = null; T.haptic(12); changed(); FU.render(); T.toast('Lock ended. The next one starts as planned.');
  }
  function endFlow() {
    var e = ui.lkEnd, sec = Math.max(0, WAIT - Math.floor((Date.now() - e.t0) / 1000)), stay = FU.btn('Stay locked', function () { ui.lkEnd = null; FU.refresh('lkstat', 'lock'); }, sec > 0 ? '' : 'ghost');
    var h = '<div class="callout" style="margin-top:14px"><b>Ending the lock early.</b> Wait a minute, then type "unlock". Is this what you want to do with your phone right now?</div>';
    if (sec > 0) {
      h += '<div style="margin-top:14px"><div class="eyebrow">Wait</div><div class="num tn" id="lkw" style="font-size:30px">' + mmss(sec) + '</div><div style="margin-top:10px">' + FU.bar((WAIT - sec) / WAIT * 100) + '</div></div><div class="actions">' + stay + '</div>';
    } else {
      e.ready = true;
      var okTxt = (e.txt || '').trim().toLowerCase() === 'unlock';
      h += '<label class="tf" style="margin-top:14px"><span>Type unlock to end the lock</span>' +
        FU.input({ v: e.txt || '', ph: 'unlock', label: 'Type unlock to end the lock', attrs: 'autocapitalize="none" autocomplete="off" autocorrect="off" spellcheck="false"', fn: function (v) { e.txt = v; var b = document.getElementById('lkend'); if (b) b.disabled = v.trim().toLowerCase() !== 'unlock'; } }) + '</label>' +
        '<div class="actions"><button class="btn" id="lkend" data-act="' + FU.reg(endNow) + '"' + (okTxt ? '' : ' disabled') + '>End lock now</button>' + stay + '</div>';
    }
    return h;
  }
  var DURS = [[30, '30 min'], [60, '1 hour'], [120, '2 hours'], [180, '3 hours'], [240, '4 hours']];
  var durName = function (m) { return DURS.filter(function (x) { return x[0] === m; })[0][1]; };

  FU.regions.lkstat = function () {
    var d = now(), t = d.getTime(), s = LK.state(d), n = LK.apps().length, h = '';
    if (!s.active || !s.canBreak) ui.lkEnd = null;
    if (s.active) {
      var left = s.until - t, pc = Math.max(0, Math.min(100, (t - s.s) / Math.max(1, s.until - s.s) * 100));
      h += '<div class="hero"><div style="min-width:0"><div class="eyebrow">Locked until' + (dayDiff(s.until, d) ? ' ' + esc(dayWord(s.until, d, true)) : '') + '</div><div class="num tn">' + clk(s.until) + '</div>' +
        '<div class="cap">' + esc(s.label) + ' · ' + plural(n, 'app', 'apps') + ' · ' + FG.dur(Math.max(1, Math.round(left / MIN))) + ' left</div></div>' + FU.ring(pc, hmm(left)) + '</div>';
      if (S.mode === 'ready' && !(S.st && S.st.enabled)) h += '<div class="callout" style="margin-top:14px">App Lock is switched off in Android, so nothing is blocked right now.</div>';
      if (s.canBreak) {
        h += ui.lkEnd ? endFlow() : '<div class="actions">' + FU.btn('End lock early', function () { ui.lkEnd = { t0: Date.now(), txt: '', ready: false }; FU.refresh('lkstat', 'lock'); }, 'ghost') + '</div><p class="note">Ending a lock early takes a minute of waiting.</p>';
      } else {
        h += '<p class="note">This lock cannot be ended early.' + (s.undo ? ' You can still cancel it for two minutes after you start it.' : '') + '</p>' + (s.undo ? '<div class="actions">' + FU.btn('Undo this lock', undoLock, 'ghost') + '</div>' : '');
      }
      return '<section class="card">' + h + '</section>';
    }
    if (!n) {
      return '<section class="card"><div class="eyebrow">Not locked</div><div class="num" style="font-size:28px">No apps yet</div><div class="cap">Choose the apps to lock first.</div><div class="actions">' + FU.btn('Choose apps', openPick) + '</div></section>';
    }
    var nx = s.next;
    if (nx) h += '<div class="eyebrow">Not locked · next ' + esc(dayWord(nx.s, d, true)) + '</div><div class="num tn">' + clk(nx.s) + '</div><div class="cap">' + esc(nx.labels.join(' + ')) + ' until ' + (dayDiff(nx.e, d) !== dayDiff(nx.s, d) ? esc(dayWord(nx.e, d, true)) + ' ' : '') + clk(nx.e) + '</div>';
    else h += '<div class="eyebrow">Not locked</div><div class="num" style="font-size:28px">No lock planned</div><div class="cap">Switch on a rule below, or lock now.</div>';
    h += '<div class="lbl mt" style="margin-top:18px">Lock now for</div>' + pills(DURS, ui.lkDur, function (v) { ui.lkDur = Number(v); FU.refresh('lkstat'); });
    h += '<div class="lbl mt">Ending early</div>' + FU.seg([['0', 'With a wait'], ['1', 'Not allowed']], ui.lkHard ? '1' : '0', function (v) { ui.lkHard = v === '1'; FU.refresh('lkstat'); });
    h += '<div class="actions">' + FU.btn('Lock for ' + durName(ui.lkDur).toLowerCase(), startLock) + '</div>';
    h += '<p class="note">' + (ui.lkHard ? 'You cannot end it early. You have two minutes to change your mind.' : 'You can end it early, after a minute of waiting.') + '</p>';
    return '<section class="card">' + h + '</section>';
  };

  /* =================== set up =================== */
  /* the Android side is not ready: the set-up card goes above the lock card, until it is */
  function needsAndroid() { var st = S.st || {}; return S.mode === 'missing' || (S.mode === 'ready' && !(st.enabled && st.running !== false)); }
  FU.regions.lksetup = function () {
    var n = LK.apps().length, m = S.mode, st = S.st || {}, h = '';
    var step = function (ok, title, desc, acts) {
      return '<div class="stp' + (ok ? ' is-on' : '') + '"><div class="sh">' + FU.chk() + '<span class="rtx"><b>' + esc(title) + '</b>' + (desc ? '<span>' + esc(desc) + '</span>' : '') + '</span></div>' + (acts ? '<div class="sa">' + acts + '</div>' : '') + '</div>';
    };
    if (m === 'web') {
      return FU.card('Set up', 'sliders', '<div class="callout">You are looking at Forge in a browser. Locking works in the installed Android app. You can choose the apps and the rules here, but nothing is blocked in a browser.</div>');
    }
    if (m === 'missing') {
      return FU.card('Set up', 'sliders', '<div class="callout"><b>This build of the app has no App Lock.</b> Build the app again from the latest zip. The release note on GitHub should say "App Lock: included".' + (S.err ? '<span class="dim" style="display:block;font-size:12px;margin-top:6px">' + esc(S.err) + '</span>' : '') + '</div>');
    }
    if (m !== 'ready') return FU.card('Set up', 'sliders', '<p class="dim">Asking App Lock how it is doing…</p>');
    var enabled = !!st.enabled, running = st.running !== false, tipText = LK.batteryHint(st.maker);
    var openBat = function () { openAndroid('openBatterySettings'); };
    if (n > 0 && enabled && running) {
      return FU.card('App Lock is on', 'check', '<p>Android is running TS App Lock, so a lock keeps working when TS is closed.</p><p class="note"><b class="b" style="color:var(--fg)">Keep it running.</b> ' + esc(tipText) + '</p><div class="actions" style="margin-top:4px">' + FU.btn('Open battery settings', openBat, 'text') + '</div>');
    }
    var d2 = !enabled ? 'In Android: Settings, Accessibility, then TS App Lock (it can be under Installed apps or Downloaded apps). Android warns about every accessibility service. App Lock only sees which app opens, never what is on the screen.' :
      'It is switched on, but Android has not started it. Switch it off and on again, and check the battery tip below.';
    var a2 = FU.btn('Open Accessibility settings', function () { openAndroid('openAccessibilitySettings'); }) + (!enabled && (st.sdk || 0) >= 33 ? FU.btn(ui.lkRestr ? 'Hide this' : 'Switch is greyed out?', function () { ui.lkRestr = !ui.lkRestr; FU.refresh('lksetup'); }, 'ghost') : '');
    h += step(n > 0, 'Choose the apps to lock', n ? plural(n, 'app', 'apps') + ' chosen' : 'Social media, videos, games: anything that pulls you away.', '');
    h += step(enabled && running, 'Switch on TS App Lock in Android', d2, a2);
    if (ui.lkRestr && !enabled) h += '<div class="callout" style="margin:0 0 12px"><b>Greyed out?</b> Android 13 and newer block this for apps installed outside the Play Store. First tap TS App Lock in the Accessibility list once and press OK on the message about a restricted setting. Then open App info, tap the three dots at the top right, choose "Allow restricted settings", go back and switch it on.</div><div class="sa" style="margin:0 0 12px">' + FU.btn('Open App info', function () { openAndroid('openAppInfo'); }, 'ghost') + '</div>';
    h += '<div class="callout" style="margin-top:4px"><b>Keep it running.</b> ' + esc(tipText) + '</div><div class="actions" style="margin-top:12px">' + FU.btn('Open battery settings', openBat, 'ghost') + '</div>';
    return FU.card('Set up', 'sliders', h);
  };

  /* =================== the apps =================== */
  function appsCard() {
    var a = LK.apps(), h;
    if (!a.length) return '';
    var chips = a.slice(0, 14).map(function (x) { return '<span class="chip">' + esc(x.n) + '</span>'; }).join('') + (a.length > 14 ? '<span class="chip">+' + (a.length - 14) + ' more</span>' : '');
    h = '<div class="chips" style="margin-top:0">' + chips + '</div><div class="actions">' + FU.btn('Choose apps', openPick, 'ghost') + '</div>' +
      '<p class="note">Calls, emergency calls, the keyboard, the home screen and TS are never locked. A browser is only locked if you choose it here.</p>';
    return FU.card('Apps to lock', 'phone', h, '<span class="tag">' + a.length + '</span>');
  }

  /* the list of apps to choose from: a full screen of its own */
  FU.regions.lkpick = function () {
    var q = (ui.lkQ || '').trim().toLowerCase(), all = appList(), chosen = LK.apps(), sel = {}, shown = {}, names = {}, h = '', fz = LK.frozen(now());
    chosen.forEach(function (a) { sel[a.p] = 1; }); all.forEach(function (a) { shown[a.p] = 1; names[a.n] = (names[a.n] || 0) + 1; });
    var byName = function (a, b) { return a.n.toLowerCase() < b.n.toLowerCase() ? -1 : a.n.toLowerCase() > b.n.toLowerCase() ? 1 : 0; };
    var match = function (a) { return !q || a.n.toLowerCase().indexOf(q) >= 0 || a.p.toLowerCase().indexOf(q) >= 0; };
    var item = function (a) {
      var on = !!sel[a.p], go = FU.reg(function () {
        if (LK.toggleApp(a.p, a.n, now()) === false) { if (LK.frozen(now()) && LK.hasApp(a.p)) frozenMsg(); else T.toast('You can lock up to ' + LK.MAXAPPS + ' apps.'); return; }
        T.haptic(6); changed(); FU.refresh('lkpick');
      });
      return '<div class="rit' + (on ? ' is-on' : '') + '"><button class="rmain" style="padding:10px 0" data-act="' + go + '" aria-pressed="' + on + '">' + FU.chk() + '<span class="rtx"><b style="font-weight:500">' + esc(a.n) + '</b>' + (names[a.n] > 1 ? '<span>' + esc(a.p) + '</span>' : '') + '</span></button></div>';
    };
    var block = function (title, list) { return list.length ? '<div class="lbl' + (h ? ' mt' : '') + '">' + esc(title) + ' · ' + list.length + '</div>' + list.sort(byName).map(item).join('') : ''; };
    h = '<div class="lbl" style="margin-bottom:2px">' + plural(chosen.length, 'app', 'apps') + ' chosen</div>';
    if (fz) h += '<div class="callout" style="margin:8px 0">A lock is running, so apps can be added but not taken off until it ends.</div>';
    if (S.loadingApps) h += '<p class="dim" style="margin-top:8px">Loading the apps on this phone…</p>';
    else if (S.mode === 'ready' && !(S.list && S.list.length)) h += '<p class="note">Could not read the apps on this phone. Showing well-known apps instead.</p>';
    else if (S.mode !== 'ready') h += '<p class="note">' + (S.mode === 'web' ? 'In a browser only a list of well-known apps is shown. The installed app shows the apps on your phone.' : 'Showing well-known apps.') + '</p>';
    var sug = all.filter(function (a) { return a.g === 'feed'; }), miss = sug.filter(function (a) { return !sel[a.p]; });
    if (!q && miss.length) h += '<div class="actions" style="margin:10px 0 4px">' + FU.btn('Add the ' + miss.length + ' suggested', function () {
      var c = LK.addApps(miss, now()); if (!c) { T.toast('You can lock up to ' + LK.MAXAPPS + ' apps.'); return; }
      T.haptic(8); changed(); FU.refresh('lkpick');
    }, 'ghost') + '</div>';
    if (q) {
      var hit = all.filter(match); h += '<div style="margin-top:10px">' + (hit.length ? block('Results', hit) : '<p class="dim">No app matches "' + esc(ui.lkQ.trim()) + '".</p>') + '</div>';
    } else {
      var set = function (g) { return all.filter(function (a) { return a.g === g; }); }, other = all.filter(function (a) { return !a.g; }), gone = chosen.filter(function (a) { return !shown[a.p]; });
      h += '<div style="margin-top:10px">' + block('Suggested', set('feed')) + block('Messaging', set('chat')) + block('Browsers', set('web')) + block('Other apps', other) + block('On your list, not on this phone', gone.map(function (a) { return { p: a.p, n: a.n, g: '' }; })) + '</div>';
      h += '<p class="note">Messaging apps and browsers are not suggested, but you can lock them. Websites stay open in a browser you did not choose.</p>';
    }
    return h;
  };
  function pickView() {
    var h = '<div class="backrow"><button class="btn text" data-act="' + FU.reg(function () { ui.lkPick = false; FU.go('lock'); }) + '">‹ Back to Lock</button></div>';
    h += '<div class="greet" style="padding-top:4px"><div><h1>Choose apps</h1><p>Tap an app to lock it. Tap again to take it off.</p></div></div>';
    h += '<section class="card"><label class="tf"><span>Search</span>' + FU.input({ v: ui.lkQ, ph: 'Search apps', label: 'Search apps', attrs: 'autocomplete="off" autocorrect="off" spellcheck="false"', fn: function (v) { ui.lkQ = v; FU.refresh('lkpick'); } }) + '</label><div style="margin-top:12px">' + FU.region('lkpick', FU.regions.lkpick()) + '</div></section>';
    h += '<div class="actions">' + FU.btn('Done', function () { ui.lkPick = false; FU.go('lock'); }) + '</div>';
    return h;
  }

  /* =================== the rules =================== */
  function rulesCard() {
    var L = LK.cfg(), d = now(), t = d.getTime(), fz = LK.frozen(d), h = '';
    var tog = function (path, on, label) { return FU.pill(on ? 'On' : 'Off', on, function () { setRule(path, !on); }, label); };
    if (fz) h += '<div class="callout" style="margin-bottom:8px">A lock is running, so the rules can only get stricter until it ends.</div>';
    h += row('Night lock', 'From before bed until after you wake', tog('night.on', L.night.on, 'Night lock'));
    if (L.night.on) {
      h += '<div class="lbl mt">Lock this long before bed time</div>' + pills([[30, '30 min'], [45, '45 min'], [60, '1 hour'], [90, '1.5 hours']], L.night.wind, function (v) { setRule('night.wind', Number(v)); });
      h += '<div class="lbl mt">Stay locked after you wake up</div>' + pills([[0, 'Not at all'], [30, '30 min'], [60, '1 hour']], L.night.morn, function (v) { setRule('night.morn', Number(v)); });
      var nw = LK.windows(t, t + 2 * DAY).filter(function (w) { return w.k === 'night' && w.e > t; })[0];
      h += '<p class="note">' + (nw ? 'Next night lock: ' + esc(dayWord(nw.s, d, true)) + ' ' + clk(nw.s) + ' to ' + (dayDiff(nw.e, d) !== dayDiff(nw.s, d) ? esc(dayWord(nw.e, d, true)) + ' ' : '') + clk(nw.e) + '. ' : '') + 'It follows your shifts, and never starts during a shift.</p>';
    }
    h += '<div style="margin-top:12px"></div>' + row('Work lock', 'During your shift hours', tog('work.on', L.work.on, 'Work lock'));
    h += row('Deep work lock', 'During your deep work windows', tog('focus.on', L.focus.on, 'Deep work lock'));
    if ((L.work.on || L.focus.on) && !FG.shiftOn()) h += '<p class="note">The work and deep work locks need your shifts. Switch on "Follow my shifts" in Settings.</p>';
    h += row('Strict mode', 'Also lock Android Settings and app installers', tog('strict', L.strict, 'Strict mode'));
    if (L.strict) h += '<p class="note">During a lock you cannot open Android Settings, so you cannot switch App Lock off there. Wi-Fi and brightness still work from the quick panel.</p>';
    h += '<div class="lbl mt">Ending a lock early</div>' + FU.seg([['0', 'With a wait'], ['1', 'Not allowed']], L.hard ? '1' : '0', function (v) { setRule('hard', v === '1'); });
    h += '<p class="note">' + (L.hard ? 'Not allowed: no lock can be ended early, not even the night lock. A lock you start by hand can be undone in the first two minutes.' : 'With a wait: ending a lock early takes a minute of waiting, then typing "unlock".') + '</p>';
    return FU.card('When to lock', 'clock', h);
  }

  /* =================== the plan, the numbers, how it works =================== */
  FU.regions.lknext = function () {
    var d = now(), t = d.getTime();
    if (!LK.apps().length) return FU.card('Next 7 days', 'cal', '<p class="dim">Choose the apps first. Nothing is planned until then.</p>');
    var j = LK.joined(LK.windows(t, t + 7 * DAY)).filter(function (x) { return x.e > t; }), rows = '', m = 0;
    j.forEach(function (x) { m += (x.e - Math.max(x.s, t)) / MIN; });
    j.slice(0, 8).forEach(function (x) {
      var cur = x.s <= t, from = Math.max(x.s, t), same = dayDiff(x.e, d) === dayDiff(from, d);
      rows += '<div class="row"><span>' + esc(cur ? 'Now' : dayWord(x.s, d)) + '<span class="ls">' + esc(x.labels.join(' + ')) + (same ? '' : ' · ends ' + esc(dayWord(x.e, d, true))) + '</span></span><span class="right tn b">' + (cur ? 'until ' + clk(x.e) : clk(x.s) + ' to ' + clk(x.e)) + '</span></div>';
    });
    return FU.card('Next 7 days', 'cal', rows ? '<div class="rows">' + rows + '</div>' + (j.length > 8 ? '<p class="note">And ' + (j.length - 8) + ' more.</p>' : '') + '<p class="note">The phone keeps the next 8 days. TS sends it the plan every time you open it.</p>' :
      '<p class="dim">No lock is planned. Switch a rule on below, or lock now.</p>', m ? '<span class="tag">' + FU.hrs(m) + ' locked</span>' : '');
  };
  FU.regions.lkweek = function () {
    var d = now(), n = LK.apps().length, w = LK.week(d), b = S.stats ? LK.blocks(S.stats, d) : null, h = '';
    if (!n && !w.started && !w.broke) return '';
    if (b) {
      h += '<div class="tiles" style="margin-bottom:0"><div class="tile"><div class="k">Sent home today</div><b>' + b.today + '</b><div class="s">times a locked app was opened</div></div><div class="tile"><div class="k">Last 7 days</div><b>' + b.week + '</b><div class="s">times a locked app was opened</div></div></div>';
      if (b.top.length) h += '<div class="lbl mt">Opened most while locked</div><div class="rows">' + b.top.slice(0, 5).map(function (x) { return '<div class="row"><span>' + esc(x.n) + '</span><span class="right tn b">' + x.c + '</span></div>'; }).join('') + '</div>';
    } else if (S.mode === 'ready') h += '<p class="dim">No numbers yet. They appear when a locked app is opened during a lock.</p>';
    h += '<div class="lbl mt">Your locks</div><div class="rows"><div class="row"><span>Started by you</span><span class="right tn b">' + w.started + '</span></div><div class="row"><span>Ended early</span><span class="right tn b">' + w.broke + '</span></div></div>';
    return FU.card('This week', 'chart', h);
  };
  function aboutCard() {
    var li = function (a) { return '<ul class="bl">' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; };
    return detailsCard('lk:about', 'How App Lock works', 'eye', 'And what it cannot do',
      '<div class="lh">How it works</div>' + li([
        'App Lock is a small Android accessibility service inside TS. It only learns which app just opened. If that app is on your list and a lock is running, it takes you Home and shows a short message.',
        'It never reads what is on your screen, and it sends nothing anywhere.',
        'The phone keeps the next 8 days of locks, so a lock works with TS closed. TS updates them every time you open it, so open it at least once a week.']) +
      '<div class="lh">What it cannot do</div>' + li([
        'It is a speed bump, not a vault. You can still switch the service off in Accessibility settings, uninstall TS or change the phone clock. Strict mode and "Not allowed" make that harder.',
        'A browser is only locked if you choose it. A website opens in any browser you did not choose.',
        'Calls, emergency calls, the keyboard, the home screen and TS itself are never locked.',
        'Some phones stop background services to save battery. Follow the battery tip in Set up.',
        'Restoring a backup replaces these settings with the ones in the backup.']));
  }

  /* =================== the Lock card on Today and Reset =================== */
  FU.regions.lock = function () {
    var d = now(), s = LK.state(d), n = LK.apps().length, h = '', right = '';
    if (!n) return FU.card('Lock', 'lock', '<p>Block the apps that pull you away: social media, videos, games. Choose them once, then Forge locks them at night, at work, or whenever you say.</p><div class="actions">' + FU.btn('Set up Lock', openLock) + '</div>');
    if (s.active) {
      var left = s.until - d.getTime(), pc = Math.max(0, Math.min(100, (d.getTime() - s.s) / Math.max(1, s.until - s.s) * 100));
      h = '<div class="hero"><div style="min-width:0"><div class="eyebrow">Locked until' + (dayDiff(s.until, d) ? ' ' + esc(dayWord(s.until, d, true)) : '') + '</div><div class="num tn" style="font-size:32px">' + clk(s.until) + '</div><div class="cap">' + esc(s.label) + ' · ' + plural(n, 'app', 'apps') + '</div></div>' + FU.ring(pc, hmm(left)) + '</div>';
      right = '<span class="chip solid">On</span>';
    } else {
      h = '<div class="rows"><div class="row"><span>Next lock</span><span class="right tn b">' + (s.next ? esc(dayWord(s.next.s, d) + ' ' + clk(s.next.s)) : 'None planned') + '</span></div><div class="row"><span>Apps</span><span class="right tn b">' + n + '</span></div></div>';
    }
    if (S.mode === 'ready' && !(S.st && S.st.enabled)) h += '<div class="callout" style="margin-top:12px">Not switched on in Android yet, so nothing is blocked.</div>';
    else if (S.mode === 'missing') h += '<div class="callout" style="margin-top:12px">This build of the app has no App Lock, so nothing is blocked.</div>';
    else if (S.mode === 'web') h += '<p class="note">In a browser nothing is blocked. Locking works in the installed app.</p>';
    h += '<div class="actions">' + FU.btn(s.active ? 'Open Lock' : 'Lock now', openLock, s.active ? 'ghost' : '') + '</div>';
    return FU.card('Lock', 'lock', h, right);
  };

  /* =================== the screen =================== */
  FU.views.lock = function () {
    if (ui.lkPick) return pickView();
    var h = '<div class="backrow"><button class="btn text" data-act="' + FU.reg(back) + '">‹ Back to ' + (ui.lkFrom === 'reset' ? 'Reset' : 'Today') + '</button></div>' +
      '<div class="greet" style="padding-top:4px"><div><h1>Lock</h1><p>Block the apps that pull you away.</p></div></div>';
    var up = needsAndroid(); ui.lkNeeds = up;
    var stat = FU.region('lkstat', FU.regions.lkstat()), setup = FU.region('lksetup', FU.regions.lksetup());
    h += (up ? setup + stat : stat + setup) + appsCard() + rulesCard() + FU.region('lknext', FU.regions.lknext()) + FU.region('lkweek', FU.regions.lkweek()) + aboutCard();
    setTimeout(kick, 0);
    return h;
  };

  /* the wait before an early end counts down once a second; the plan is checked every 15 seconds (a lock starting or ending while the screen is open) */
  setInterval(function () {
    var e = ui.lkEnd; if (!e || FU.view !== 'lock' || document.hidden) return;
    var sec = Math.max(0, WAIT - Math.floor((Date.now() - e.t0) / 1000)), el = document.getElementById('lkw');
    if (sec > 0) { if (el) { el.textContent = mmss(sec); var b = el.parentNode.querySelector('.bar b'); if (b) b.style.width = ((WAIT - sec) / WAIT * 100) + '%'; } }
    else if (!e.ready) FU.refresh('lkstat');
  }, 1000);
  function sigNow() {
    var s = LK.state(now());
    return [s.active ? 1 : 0, s.until || 0, s.hard ? 1 : 0, s.undo ? 1 : 0, s.next ? s.next.s : 0, LK.apps().length, S.mode, S.st ? (S.st.enabled ? 1 : 0) + ':' + (S.st.running ? 1 : 0) : ''].join('|');
  }
  var lastSig = '';
  setInterval(function () {
    if (document.hidden) return;
    if (FU.view !== 'lock') ui.lkEnd = null;
    if (FU.view !== 'today' && FU.view !== 'reset' && FU.view !== 'lock') return;
    var sg = sigNow(); if (sg !== lastSig) { lastSig = sg; paint(); }
  }, 15000);
  /* coming back from the Android screens (Accessibility, battery): ask again and tell the phone the plan */
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { check(); syncSoon(1500); } });

  FU.lock = { link: S, plugin: plugin, native: native, call: call, refresh: refresh, check: check, sync: sync, syncSoon: syncSoon, paint: paint, open: openLock, pick: openPick, sigNow: sigNow,
    boot: function () { return check().then(function () { return sync(true); }); } };
})();
