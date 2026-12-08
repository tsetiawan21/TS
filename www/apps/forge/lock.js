/* Forge Lock: which apps to lock and when. No DOM here, so it can be tested on its own. Needs TS and FG (core.js).
   The apps and the settings live in forge.v1 under "lock". The Android part (App Lock, a service that sends you home when you open a
   locked app) gets the apps and the lock windows from here as absolute times, so a lock keeps running with TS closed.
   A lock window comes from a rule (night, work shift, deep work, all read from your shifts) or from "Lock now". */
(function (g) {
  'use strict';
  var T = g.TS, FG = g.FG, dk = T.dkey, add = T.addDays, sod = T.sod;
  var MIN = 60000, DAYMS = 864e5, GRACE = 120000, HORIZON = 8, MAXAPPS = 120;

  /* apps we know are common time sinks (package name, name, group). feed: scrolling and games, chat: messengers, web: browsers. Only "feed" is suggested. */
  var CATALOG = [
    ['com.instagram.android', 'Instagram', 'feed'], ['com.instagram.barcelona', 'Threads', 'feed'], ['com.zhiliaoapp.musically', 'TikTok', 'feed'], ['com.ss.android.ugc.trill', 'TikTok', 'feed'],
    ['com.google.android.youtube', 'YouTube', 'feed'], ['com.facebook.katana', 'Facebook', 'feed'], ['com.facebook.lite', 'Facebook Lite', 'feed'], ['com.twitter.android', 'X', 'feed'],
    ['com.snapchat.android', 'Snapchat', 'feed'], ['com.reddit.frontpage', 'Reddit', 'feed'], ['com.pinterest', 'Pinterest', 'feed'], ['com.tumblr', 'Tumblr', 'feed'],
    ['com.netflix.mediaclient', 'Netflix', 'feed'], ['tv.twitch.android.app', 'Twitch', 'feed'], ['com.vidio.android', 'Vidio', 'feed'], ['video.like', 'Likee', 'feed'], ['com.kwai.video', 'Kwai', 'feed'],
    ['com.shopee.id', 'Shopee', 'feed'], ['com.tokopedia.tkpd', 'Tokopedia', 'feed'], ['com.lazada.android', 'Lazada', 'feed'],
    ['com.mobile.legends', 'Mobile Legends', 'feed'], ['com.dts.freefireth', 'Free Fire', 'feed'], ['com.tencent.ig', 'PUBG Mobile', 'feed'], ['com.roblox.client', 'Roblox', 'feed'], ['com.supercell.clashofclans', 'Clash of Clans', 'feed'],
    ['com.whatsapp', 'WhatsApp', 'chat'], ['org.telegram.messenger', 'Telegram', 'chat'], ['com.facebook.orca', 'Messenger', 'chat'], ['jp.naver.line.android', 'LINE', 'chat'], ['com.discord', 'Discord', 'chat'],
    ['com.android.chrome', 'Chrome', 'web'], ['org.mozilla.firefox', 'Firefox', 'web'], ['com.sec.android.app.sbrowser', 'Samsung Internet', 'web'], ['com.microsoft.emmx', 'Edge', 'web'], ['com.brave.browser', 'Brave', 'web'], ['com.opera.browser', 'Opera', 'web'], ['com.opera.mini.native', 'Opera Mini', 'web']
  ];
  var BYPKG = {}; CATALOG.forEach(function (a) { BYPKG[a[0]] = a; });
  function group(p) { return BYPKG[p] ? BYPKG[p][2] : ''; }
  function catalog() { return CATALOG.map(function (a) { return { p: a[0], n: a[1], g: a[2] }; }); }

  /* ---------- settings ---------- */
  function plain(o) { return o && typeof o === 'object' && !Array.isArray(o); }
  function def() { return { apps: [], strict: false, hard: false, night: { on: true, wind: 45, morn: 30 }, work: { on: false }, focus: { on: false }, manual: null, skip: [], log: [] }; }
  /* the lock settings, with anything missing filled in (nothing is saved here) */
  function cfg() {
    var F = FG.get(), D = def(), L = F.lock;
    if (!plain(L)) L = F.lock = D;
    if (!Array.isArray(L.apps)) L.apps = [];
    L.apps = L.apps.filter(function (a) { return a && typeof a.p === 'string' && a.p; });
    ['night', 'work', 'focus'].forEach(function (k) { if (!plain(L[k])) L[k] = D[k]; else for (var x in D[k]) if (L[k][x] == null) L[k][x] = D[k][x]; });
    if (!Array.isArray(L.skip)) L.skip = [];
    if (!Array.isArray(L.log)) L.log = [];
    if (!plain(L.manual) || !(L.manual.e > 0) || !(L.manual.s > 0)) L.manual = null;
    L.strict = !!L.strict; L.hard = !!L.hard;
    return L;
  }
  function apps() { return cfg().apps.slice(); }
  function hasApp(p) { return cfg().apps.some(function (a) { return a.p === p; }); }
  /* While a lock is running the apps and the rules can only get stricter. Otherwise "turn the rule off" or "take the app off" would be a way round
     the wait before an early end. End the lock first (when it can be ended), then loosen them. The functions below say no (false) to a change
     that loosens while a lock runs, and yes to one that adds locking. */
  function frozen(now) { return state(now || new Date()).active; }
  function loosens(path, v) {
    var L = cfg(), p = path.split('.'), cur = p.length === 2 ? L[p[0]][p[1]] : L[p[0]];
    if (typeof cur === 'boolean' || typeof v === 'boolean') return !!cur && !v;      /* switching something off */
    if (typeof cur === 'number' && typeof v === 'number') return v < cur;           /* a shorter wind-down or morning */
    return true;
  }
  /* add the app, or take it off the list when it is there (taking it off is refused while a lock runs) */
  function toggleApp(p, name, now) {
    if (frozen(now) && hasApp(p)) return false;
    var L = cfg(), i = -1; L.apps.forEach(function (a, j) { if (a.p === p) i = j; });
    if (i >= 0) L.apps.splice(i, 1); else if (L.apps.length < MAXAPPS) L.apps.push({ p: p, n: String(name || (BYPKG[p] && BYPKG[p][1]) || p).slice(0, 60) }); else return false;
    FG.save(); return true;
  }
  /* add several at once (the suggested apps found on the phone); returns how many were new */
  function addApps(list, now) {
    var L = cfg(), n = 0;
    list.forEach(function (a) { if (L.apps.length < MAXAPPS && !L.apps.some(function (x) { return x.p === a.p; })) { L.apps.push({ p: a.p, n: String(a.n || a.p).slice(0, 60) }); n++; } });
    if (n) FG.save(); return n;
  }
  function clearApps(now) { if (frozen(now)) return false; cfg().apps = []; FG.save(); return true; }

  /* ---------- lock windows ---------- */
  /* minutes after the midnight of day d, as a timestamp (1470 is 00:30 the next day) */
  function atMs(d, m) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.round(m)).getTime(); }
  /* take the stretch [a, b) out of every window */
  function cut(ws, a, b) {
    var out = [];
    ws.forEach(function (w) {
      if (b <= w.s || a >= w.e) { out.push(w); return; }
      if (w.s < a) out.push({ s: w.s, e: a, l: w.l, k: w.k });
      if (w.e > b) out.push({ s: b, e: w.e, l: w.l, k: w.k });
    });
    return out;
  }
  /* every lock window that overlaps [from, to) (timestamps), oldest first: the rules, then a lock you started, minus the stretches you ended early.
     With no apps chosen there is nothing to lock, so no windows. */
  function windows(from, to) {
    var L = cfg(), out = [];
    if (!L.apps.length) return out;
    var d0 = sod(new Date(from)), n = Math.ceil((to - d0.getTime()) / DAYMS) + 1;
    for (var i = -1; i <= n; i++) {                             /* from yesterday, so a night that runs into today is there */
      var d = add(d0, i), t = FG.targets(dk(d));
      if (L.night.on) {
        var s = FG.nightBed(d) - L.night.wind;
        if (t.kind !== 'off' && t.e != null && s < t.e) s = t.e;               /* never during the shift */
        out.push({ s: atMs(d, s), e: atMs(add(d, 1), FG.targets(dk(add(d, 1))).wake + L.night.morn), l: 'Night', k: 'night' });
      }
      if (L.work.on && t.kind !== 'off' && t.s != null) out.push({ s: atMs(d, t.s), e: atMs(d, t.e), l: 'Work', k: 'work' });
      if (L.focus.on) FG.focusWindows(d).forEach(function (w) { out.push({ s: atMs(d, w.a), e: atMs(d, w.b), l: 'Deep work', k: 'focus' }); });
    }
    if (L.manual) out.push({ s: L.manual.s, e: L.manual.e, l: L.manual.why || 'Lock', k: 'manual' });
    L.skip.forEach(function (x) { out = cut(out, x.t, x.e); });
    return out.filter(function (w) { return w.e > from && w.s < to && w.e > w.s; }).sort(function (a, b) { return a.s - b.s || a.e - b.e; });
  }
  /* windows that touch or overlap become one lock, with the names of the rules that made it */
  function joined(ws) {
    var out = [];
    ws.slice().sort(function (a, b) { return a.s - b.s; }).forEach(function (w) {
      var c = out[out.length - 1];
      if (c && w.s <= c.e) { if (w.e > c.e) c.e = w.e; if (c.labels.indexOf(w.l) < 0) c.labels.push(w.l); if (c.kinds.indexOf(w.k) < 0) c.kinds.push(w.k); }
      else out.push({ s: w.s, e: w.e, labels: [w.l], kinds: [w.k] });
    });
    return out;
  }
  /* what Forge itself knows about the lock right now (the phone enforces it; this is what the screens show) */
  function state(now) {
    now = now || new Date(); var L = cfg(), t = now.getTime(), j = joined(windows(t, t + HORIZON * DAYMS));
    var cur = j.filter(function (x) { return x.s <= t && t < x.e; })[0] || null, next = j.filter(function (x) { return x.s > t; })[0] || null;
    var r = { active: !!cur, next: next, planned: j.reduce(function (a, x) { return a + (x.e - Math.max(x.s, t)) / MIN; }, 0), apps: L.apps.length };
    if (!cur) return r;
    var man = L.manual && L.manual.s <= t && t < L.manual.e ? L.manual : null, hard = !!((man && man.hard) || L.hard);
    r.s = cur.s; r.until = cur.e; r.labels = cur.labels; r.label = cur.labels.join(' + '); r.manual = !!man; r.hard = hard; r.canBreak = !hard;
    r.undo = !!(man && man.hard && t - man.s < GRACE);                   /* a lock you cannot end can still be cancelled in the first two minutes */
    return r;
  }
  function hardActive(now) { var s = state(now); return s.active && s.hard; }

  /* ---------- actions ---------- */
  function logAdd(e) { var L = cfg(); L.log.unshift(e); L.log = L.log.slice(0, 40); }
  /* Lock now, for `mins` minutes. hard: no way to end it early. A lock that is already running is made longer, never shorter. */
  function start(mins, hard, now, why) {
    now = now || new Date(); var L = cfg(), t = now.getTime(), e = t + mins * MIN;
    if (!L.apps.length || !(mins > 0)) return null;
    if (L.manual && L.manual.e > t) { L.manual.e = Math.max(L.manual.e, e); L.manual.hard = !!(L.manual.hard || hard); }
    else L.manual = { s: t, e: e, why: String(why || '').slice(0, 30), hard: !!hard };
    logAdd({ t: t, kind: 'start', mins: Math.round((L.manual.e - t) / MIN), hard: !!L.manual.hard });
    FG.save(); return L.manual;
  }
  /* end the lock that is running, if the settings allow it; the stretch is skipped, and tomorrow's lock is not touched */
  function breakNow(now) {
    now = now || new Date(); var s = state(now); if (!s.active || !s.canBreak) return false;
    var L = cfg(), t = now.getTime();
    L.skip.push({ t: t, e: s.until }); L.manual = null;
    L.skip = L.skip.filter(function (x) { return x.e > t - DAYMS; }).slice(-20);
    logAdd({ t: t, kind: 'break', label: s.label, left: Math.max(1, Math.round((s.until - t) / MIN)) });
    FG.save(); return true;
  }
  /* cancel a lock you started by hand within the last two minutes, even when it was a lock you cannot end */
  function undo(now) {
    now = now || new Date(); var L = cfg(), t = now.getTime();
    if (!L.manual || t - L.manual.s >= GRACE) return false;
    L.manual = null;
    if (L.log[0] && L.log[0].kind === 'start') L.log.shift();
    FG.save(); return true;
  }
  /* a rule or an option, by path: "night.on", "night.wind", "strict", "hard" ... */
  function set(path, v, now) {
    if (frozen(now) && loosens(path, v)) return false;
    var L = cfg(), p = path.split('.'); if (p.length === 2) L[p[0]][p[1]] = v; else L[p[0]] = v;
    FG.save(); return true;
  }

  /* ---------- what to send to the phone ---------- */
  function payload(now) {
    now = now || new Date(); var L = cfg(), t = now.getTime();
    var ws = windows(t, t + HORIZON * DAYMS).slice(0, 120);
    return JSON.stringify({ v: 1, t: t, strict: !!L.strict, packages: L.apps.map(function (a) { return a.p; }), windows: ws.map(function (w) { return { s: w.s, e: w.e, l: w.l }; }) });
  }
  /* the numbers App Lock counted: {d: {day: {package: times}}, last: {p, t}} -> today, the last 7 days and the apps you tried most */
  function blocks(st, now) {
    now = now || new Date(); var days = (st && st.d) || {}, today = dk(now), by = {}, wk = 0, td = 0;
    var keys = FG.lastN(now, 7);
    keys.forEach(function (k) {
      var day = days[k]; if (!day) return;
      Object.keys(day).forEach(function (p) { var n = Number(day[p]) || 0; wk += n; by[p] = (by[p] || 0) + n; if (k === today) td += n; });
    });
    var names = {}; cfg().apps.forEach(function (a) { names[a.p] = a.n; });
    var top = Object.keys(by).map(function (p) { return { p: p, n: names[p] || (BYPKG[p] && BYPKG[p][1]) || p, c: by[p] }; }).sort(function (a, b) { return b.c - a.c; });
    return { today: td, week: wk, top: top };
  }
  /* what you did with the lock in the last 7 days, from the log */
  function week(now) {
    now = now || new Date(); var from = sod(now).getTime() - 6 * DAYMS, st = 0, br = 0;
    cfg().log.forEach(function (e) { if (e.t >= from) { if (e.kind === 'start') st++; else if (e.kind === 'break') br++; } });
    return { started: st, broke: br };
  }
  /* where to set the phone's own battery and start-up options, so Android does not stop the service */
  function batteryHint(maker) {
    var m = String(maker || '').toLowerCase();
    if (/xiaomi|redmi|poco/.test(m)) return 'Settings > Apps > Manage apps > TS: turn Autostart on, and set Battery saver to No restrictions.';
    if (/oppo|realme|oneplus/.test(m)) return 'Settings > Battery > App battery management > TS: allow background activity and auto-launch.';
    if (/vivo|iqoo/.test(m)) return 'Settings > Battery > Background power consumption > TS: allow high background power use.';
    if (/huawei|honor/.test(m)) return 'Settings > Battery > App launch > TS: switch to Manage manually and turn on all three options.';
    if (/samsung/.test(m)) return 'Settings > Battery > Background usage limits: take TS off the sleeping apps lists, and add it to Never sleeping apps.';
    return 'Set the battery of TS to Unrestricted (Settings > Apps > TS > Battery), so Android does not stop it.';
  }

  FG.lock = { MAXAPPS: MAXAPPS, GRACE: GRACE, HORIZON: HORIZON, def: def, cfg: cfg, catalog: catalog, group: group, apps: apps, hasApp: hasApp, toggleApp: toggleApp, addApps: addApps, clearApps: clearApps,
    windows: windows, joined: joined, state: state, hardActive: hardActive, frozen: frozen, start: start, breakNow: breakNow, undo: undo, set: set, payload: payload, blocks: blocks, week: week, batteryHint: batteryHint };
})(window);
