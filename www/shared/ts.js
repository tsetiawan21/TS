/* TS shared layer. Small helpers plus the "facts" engine that the hub, Today and Coach all read from.
   No dependencies. Works in the hub window and inside the app iframes (same origin, same localStorage). */
(function (g) {
  'use strict';
  var DAY = 864e5;
  var p2 = function (n) { return String(n).padStart(2, '0'); };
  var dkey = function (d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  var addDays = function (d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; };
  var sod = function (d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  var sow = function (d) { var s = sod(d); s.setDate(s.getDate() - ((s.getDay() + 6) % 7)); return s; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmtDur = function (m) { m = Math.round(m); return Math.floor(m / 60) + 'h ' + p2(m % 60) + 'm'; };
  var fmtH = function (m) { return (Math.round(m / 6) / 10) + 'h'; };
  var fmtR = function (r) { return (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(1) + 'R'; };

  /* ---- storage (v2.8) ----
     Reads never destroy: a value that will not parse is copied to ts.q.<key>.<time> before the app starts over with defaults.
     Writes say when they fail (the hub shows a bar) and are checked by reading back. Each good write bumps ts.rev, which lets the
     safety copies (shared/safe.js) tell "the phone lost my last changes" from "nothing changed". While a restore runs, ts.restoring
     blocks writes, so a screen that still holds old data in memory cannot save it over the restored data. */
  var QKEEP = 2, QMAX = 800000, LOCKMS = 15000;
  var failed = {}, seenBad = {};
  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function ldel(k) { try { localStorage.removeItem(k); } catch (e) { } }
  function lkeys() { var a = []; try { for (var i = 0; i < localStorage.length; i++) a.push(localStorage.key(i)); } catch (e) { } return a; }
  function note(m) { try { var p = g.parent; (p && p !== g ? p : g).postMessage(m, '*'); } catch (e) { } }
  function locked() {
    var t = Number(lget('ts.restoring'));
    if (!t) return false;
    if (Date.now() - t > LOCKMS) { ldel('ts.restoring'); return false; } /* a stuck lock must never block saving for good */
    return true;
  }
  function qkeys(k) { var pre = 'ts.q.' + k + '.'; return lkeys().filter(function (x) { return x.indexOf(pre) === 0; }).sort(); }
  function bump() { lset('ts.rev', String((parseInt(lget('ts.rev'), 10) || 0) + 1)); }
  function quarantine(k, raw) {
    var sig = k + ':' + raw.length + ':' + raw.slice(0, 48);
    if (seenBad[sig]) return;
    seenBad[sig] = 1;
    var q = '';
    if (raw.length <= QMAX) {
      var have = qkeys(k);
      if (have.length && lget(have[have.length - 1]) === raw) q = have[have.length - 1];
      else {
        var name = 'ts.q.' + k + '.' + Date.now();
        if (lset(name, raw)) {
          q = name; have.push(name);
          while (have.length > QKEEP) ldel(have.shift());
        }
      }
    }
    var log = [];
    try { log = JSON.parse(lget('ts.damage') || '[]'); } catch (e) { log = []; }
    if (!Array.isArray(log)) log = [];
    log.push({ k: k, at: Date.now(), n: raw.length, q: q });
    lset('ts.damage', JSON.stringify(log.slice(-20)));
    note({ hubStore: 'damaged', key: k });
  }
  function rd(k) {
    var raw = lget(k);
    if (raw == null || raw === '') return null;
    try { return JSON.parse(raw); } catch (e) { quarantine(k, raw); return null; }
  }
  function wr(k, v) {
    if (locked()) return false;
    var s;
    try { s = JSON.stringify(v); } catch (e) { s = undefined; }
    var ok = typeof s === 'string' && lset(k, s);
    if (ok) { try { ok = localStorage.getItem(k) === s; } catch (e) { ok = false; } }
    if (!ok) { failed[k] = 1; note({ hubStore: 'fail', key: k }); return false; }
    bump();
    if (failed[k]) { delete failed[k]; note({ hubStore: 'ok', key: k }); }
    return true;
  }
  /* erase(k): the one way an app deletes its data. The safety copies forget the key too, so "erase" really erases. */
  function erase(k) {
    ldel(k);
    qkeys(k).forEach(ldel);
    var pg = [];
    try { pg = JSON.parse(lget('ts.purge') || '[]'); } catch (e) { pg = []; }
    if (!Array.isArray(pg)) pg = [];
    pg.push({ k: k, at: Date.now() });
    lset('ts.purge', JSON.stringify(pg.slice(-20)));
    bump();
    note({ hubStore: 'purge', key: k });
  }

  /* ---- settings shared by the whole app ---- */
  function settings() {
    var s = rd('hub.settings.v1') || {};
    return { studyMin: s.studyMin || 60, haptics: s.haptics !== false };
  }
  function setSetting(k, v) { var s = rd('hub.settings.v1') || {}; s[k] = v; wr('hub.settings.v1', s); }

  /* ---- capacitor + feedback ---- */
  function plug(n) {
    try { var C = (g.parent && g.parent.Capacitor) || g.Capacitor; return (C && C.Plugins && C.Plugins[n]) || null; } catch (e) { return null; }
  }
  function haptic(p) {
    try {
      if (!settings().haptics || !navigator.vibrate) return;
      var ua = navigator.userActivation; /* browsers block vibration until the user has tapped once */
      if (ua && !ua.hasBeenActive) return;
      navigator.vibrate(p || 8);
    } catch (e) { }
  }
  function toast(m) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = m; t.classList.add('on'); clearTimeout(toast.t);
    toast.t = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }

  /* ---- data ---- */
  function load() {
    var D = g.__DEMO__ || { G: rd('futuregoals.v1'), T: rd('trading-routine-tracker.v1'), BH: rd('apex_history'), BP: rd('apex_profile') };
    /* Trading ships with example trades (flag: sample). They are not the user's own, so every score and chart ignores them. */
    return { G: D.G || {}, T: (D.T && !D.T.sample) ? D.T : {}, BH: Array.isArray(D.BH) ? D.BH : [], BP: D.BP || {} };
  }
  /* Berserker stamps entry.date in UTC; the id ends with Date.now(), which gives the true local day. */
  function berserkerDay(e) { var ts = Number(String(e.id || '').split('-').pop()); return ts > 1e12 ? dkey(new Date(ts)) : e.date; }

  /* Index the data once, then answer "what happened on day k" in O(1). */
  function index(D, studyMinOverride) {
    var thr = studyMinOverride || settings().studyMin;
    var sMs = {}, sN = {}, train = {}, trades = {};
    (D.G.sessions || []).forEach(function (s) {
      if (!s || !s.started_at) return;
      var k = dkey(new Date(s.started_at));
      sMs[k] = (sMs[k] || 0) + (s.duration_ms || 0); sN[k] = (sN[k] || 0) + 1;
    });
    (D.BH || []).forEach(function (e) { var k = berserkerDay(e); (train[k] = train[k] || []).push(e); });
    var T = D.T || {};
    (T.trades || []).forEach(function (t) { if (t.status === 'cancelled') return; (trades[t.date] = trades[t.date] || []).push(t); });
    var cache = {};
    function facts(k) {
      if (cache[k]) return cache[k];
      var f = {}, m = Math.round((sMs[k] || 0) / 60000);
      f.study = { min: m, n: sN[k] || 0, lvl: m >= thr ? 2 : m > 0 ? 1 : 0, pct: Math.min(100, Math.round(m / thr * 100)) };
      var ws = train[k] || [];
      f.train = { n: ws.length, xp: ws.reduce(function (a, e) { return a + (e.xpGained || 0); }, 0), name: ws.length ? ws[ws.length - 1].name : '', lvl: ws.length ? 2 : 0 };
      var tr = trades[k] || [], dy = (T.days && T.days[k]) || {};
      var cl = tr.filter(function (t) { return t.status === 'closed'; });
      var r = cl.reduce(function (a, t) { return a + (typeof t.r === 'number' ? t.r : 0); }, 0);
      var rules = cl.length ? Math.round(cl.reduce(function (a, t) { return a + (t.rules == null ? 1 : t.rules); }, 0) / cl.length * 100) : null;
      var lvl = (dy.closed || cl.length) ? 2 : (dy.planReady || tr.length) ? 1 : 0;
      f.trade = { n: tr.length, closed: cl.length, r: r, rules: rules, plan: !!dy.planReady, dayClosed: !!dy.closed, lvl: lvl,
        pct: lvl === 2 ? 100 : tr.length ? 66 : dy.planReady ? 33 : 0 };
      return (cache[k] = f);
    }
    function score(k) { var f = facts(k); return (f.study.lvl >= 2) + (f.train.lvl >= 2) + (f.trade.lvl >= 2); }
    /* consecutive done days ending today (or yesterday when today is still open) */
    function streak(pillar, from) {
      var n = 0, d = new Date(from);
      if (facts(dkey(d))[pillar].lvl < 2) d = addDays(d, -1);
      for (var i = 0; i < 366; i++) { if (facts(dkey(d))[pillar].lvl >= 2) { n++; d = addDays(d, -1); } else break; }
      return n;
    }
    return { facts: facts, score: score, streak: streak, thr: thr };
  }

  /* running or paused study timer owned by Goals */
  function timer(D) {
    var t = D.G && D.G.timer;
    if (!t || (t.status !== 'running' && t.status !== 'paused')) return null;
    var el = (t.accMs || 0) + (t.status === 'running' && t.segStart ? Date.now() - t.segStart : 0);
    return { status: t.status, elapsed: el, target: t.targetMin || 0, category: t.category || '', topic: t.topic || '' };
  }

  /* re-run fn whenever data may have changed: another document wrote storage, the hub pinged us, or the page came back */
  function onData(fn) {
    var t = 0, go = function () { clearTimeout(t); t = setTimeout(fn, 160); };
    g.addEventListener('storage', go);
    g.addEventListener('message', function (e) { if (e.data && e.data.hubRefresh) go(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) go(); });
  }

  /* keep the screen on while a session runs (not supported everywhere, so always optional) */
  var wl = null;
  function wake(on) {
    try {
      if (!on) { if (wl) { wl.release(); wl = null; } return; }
      if (navigator.wakeLock && !wl) navigator.wakeLock.request('screen').then(function (l) { wl = l; l.addEventListener('release', function () { wl = null; }); }).catch(function () { });
    } catch (e) { }
  }

  g.TS = { DAY: DAY, p2: p2, dkey: dkey, addDays: addDays, sod: sod, sow: sow, esc: esc, fmtDur: fmtDur, fmtH: fmtH, fmtR: fmtR,
    rd: rd, wr: wr, erase: erase, settings: settings, setSetting: setSetting, plug: plug, haptic: haptic, toast: toast,
    load: load, berserkerDay: berserkerDay, index: index, timer: timer, onData: onData, wake: wake };
})(window);

/* ======================================================================
   TS_PILLARS (v2.9): the 21-trait Tri-Wheel
   Three circles of seven:
     Virtues  (earned, 0-100)   Humility Charity Chastity Gratitude Temperance Patience Diligence
     Sins     (a debt, 0-100)   Pride Greed Lust Envy Gluttony Wrath Sloth. It rises when you slip, fades a little each day,
                                and is paid down by its opposite virtue.
     Factors  (earned, 0-100)   Talent Luck Ego Motivation Adaptability Obsession Discipline
   From any screen, one line:   TS_PILLARS.recordEvent('lesson.done', { uid: 'lesson:' + id })
   The whole state is ONE key, pillars.v1, saved through TS.wr: it is checked on write, copied by the safety net (shared/safe.js)
   and carried in backups. Nothing is cached in memory: each call reads the key fresh, so seven screens can record into it
   without overwriting each other. See docs/PILLARS.md for the schema and the tuning dials. */
(function (g) {
  'use strict';
  var T = g.TS;
  if (!T) return;

  var KEY = 'pillars.v1', VERSION = 1;
  var LOG_MAX = 300, SEEN_MAX = 600, SEEN_MS = 21 * 864e5, NOTE_MAX = 80;
  /* the dials: everything about how the system feels is here */
  var K = {
    FLOOR: 0.25,      /* a virtue or factor close to 100 still gains this share of a full step */
    SIN_FLOOR: 0.5,   /* a sin close to 100 still grows by this share of a full step */
    REPAY: 0.5,       /* a virtue gain pays its opposite sin down by this share of the gain */
    SIN_DECAY: 0.04,  /* a sin loses 4% of itself each day */
    GRACE: 3,         /* days a virtue or factor holds after its last gain */
    DECAY: 0.01,      /* then it loses 1% of itself per day */
    XP: 10,           /* experience points per base point */
    MAXDAYS: 90       /* most days of fading applied in one go */
  };

  var CIRCLES = {
    virtue: { id: 'virtue', name: 'The 7 Heavenly Virtues', short: 'Virtues', kind: 'level' },
    sin: { id: 'sin', name: 'The 7 Deadly Sins', short: 'Sins', kind: 'debt' },
    factor: { id: 'factor', name: 'The 7 Human Factors', short: 'Factors', kind: 'level' }
  };
  /* id, circle, name, opposite, the app where you work on it, weight in the net alignment, a line of lore */
  function tr(id, c, name, opp, app, w, lore) { return { id: id, c: c, name: name, opp: opp, app: app, w: w, lore: lore }; }
  var TRAITS = [
    tr('humility', 'virtue', 'Humility', 'pride', 'coach', 1, 'Strength that needs no audience. You learn from losses and corrections, and let the work speak.'),
    tr('charity', 'virtue', 'Charity', 'greed', 'cash', 1, 'Giving without keeping score. Money, time or attention spent on someone who cannot repay it.'),
    tr('chastity', 'virtue', 'Chastity', 'lust', 'forge', 1, 'Mastery over appetite. Desire kept in its place, so it serves your life instead of running it.'),
    tr('gratitude', 'virtue', 'Gratitude', 'envy', 'today', 1, 'Seeing what you already have. The habit that starves envy before it feeds.'),
    tr('temperance', 'virtue', 'Temperance', 'gluttony', 'cash', 1, 'Enough, never too much. Spending, risk and effort kept inside the limits you set.'),
    tr('patience', 'virtue', 'Patience', 'wrath', 'trading', 1, 'Waiting for the right moment and enduring the slow ones. Setups, compounding, long study.'),
    tr('diligence', 'virtue', 'Diligence', 'sloth', 'goals', 1, 'Showing up and finishing. The daily work that outlasts mood and motivation.'),
    tr('pride', 'sin', 'Pride', 'humility', 'coach', -1, 'Believing you are above correction. It skips the review and repeats the mistake.'),
    tr('greed', 'sin', 'Greed', 'charity', 'cash', -1, 'More, at any cost. Oversized risk, broken budgets, never enough.'),
    tr('lust', 'sin', 'Lust', 'chastity', 'forge', -1, 'Appetite in charge. Short pleasure bought with long focus.'),
    tr('envy', 'sin', 'Envy', 'gratitude', 'today', -1, 'Measuring your path against someone else\u2019s highlights. It breeds chasing and FOMO.'),
    tr('gluttony', 'sin', 'Gluttony', 'temperance', 'cash', -1, 'Overindulgence. Too many trades, too much spending, too much of anything.'),
    tr('wrath', 'sin', 'Wrath', 'patience', 'trading', -1, 'Anger that acts first. Revenge trades, rash decisions, burned bridges.'),
    tr('sloth', 'sin', 'Sloth', 'diligence', 'goals', -1, 'The slow slide of skipped priorities. Small delays that quietly eat the week.'),
    tr('talent', 'factor', 'Talent', '', 'goals', 0.5, 'Raw aptitude sharpened by practice. It shows in records, mastery and how fast you learn.'),
    tr('luck', 'factor', 'Luck', '', 'trading', 0, 'The part you do not control. Rare wins and windfalls, best met with a rules-first mind.'),
    tr('ego', 'factor', 'Ego', '', 'trading', -0.75, 'Self-image in the driver\u2019s seat. Useful as confidence, dangerous as certainty.'),
    tr('motivation', 'factor', 'Motivation', '', 'today', 0.5, 'The spark that starts you. Fed by streaks and finished days, drained by drift.'),
    tr('adaptability', 'factor', 'Adaptability', '', 'berserker', 0.5, 'Changing the plan without dropping the goal. Training and study that bend with real life.'),
    tr('obsession', 'factor', 'Obsession', '', 'goals', 0.25, 'Relentless focus. Fuel when pointed at the goal, a trap when it eats everything else.'),
    tr('discipline', 'factor', 'Discipline', '', 'forge', 1, 'Doing it when you do not feel like it. Locks held, rules kept, windows finished.')
  ];
  var BY = {};
  TRAITS.forEach(function (x) { BY[x.id] = x; });

  /* What moves the wheel. fx: trait -> base points (always positive: sins rise, virtues and factors grow).
     cap: how many times a day the event counts. spec: true = you specified it, false = my proposal (see docs/PILLARS.md).
     "from" says where the signal already exists in the code. */
  function ev(app, label, fx, cap, spec, from) { return { app: app, label: label, fx: fx, cap: cap, spec: spec, from: from }; }
  var EVENTS = {
    'focus.complete': ev('forge', 'Held a lock or focus window to the end', { discipline: 3, chastity: 2 }, 4, true, 'a lock window that ends without LK.breakNow'),
    'lock.bypass': ev('forge', 'Ended a lock early', { sloth: 4, lust: 3 }, 3, true, 'LK.breakNow succeeds (v-lock.js)'),
    'budget.kept': ev('cash', 'Stayed inside a budget', { temperance: 3, patience: 2 }, 2, true, 'Cash budget() against the month so far'),
    'budget.broken': ev('cash', 'Went over a budget', { greed: 3, ego: 2 }, 2, true, 'Cash budget() overspent'),
    'rule.followed': ev('trading', 'Followed the stop-loss and the plan', { temperance: 3, patience: 2 }, 3, true, 'a trade with no mistake tags and the risk gate passed'),
    'risk.broken': ev('trading', 'Oversized or impulsive entry', { greed: 4, ego: 3 }, 4, true, 'mistake tags oversized, ignored'),
    'lesson.done': ev('goals', 'Finished a lesson', { diligence: 2, adaptability: 1, obsession: 1 }, 8, true, 'markDone(id, true) in goals/app.js'),
    'workout.done': ev('berserker', 'Finished a workout', { diligence: 2, adaptability: 1, obsession: 1 }, 3, true, 'finishWorkout() in berserker'),
    'priority.skipped': ev('today', 'Let a daily priority slide', { sloth: 3 }, 3, true, 'a day that closes with a pillar undone'),
    'priority.done': ev('today', 'Finished a daily priority', { diligence: 2, discipline: 1 }, 3, false, 'a pillar done on Today'),
    'trade.revenge': ev('trading', 'Took a revenge trade', { wrath: 4, ego: 2 }, 3, false, 'mistake tag revenge'),
    'trade.fomo': ev('trading', 'Entered on FOMO', { envy: 3, greed: 1 }, 3, false, 'emotion fomo or mistake tag chased'),
    'trade.overtraded': ev('trading', 'Overtraded the day', { gluttony: 3 }, 2, false, 'mistake tag overtraded'),
    'trade.moved_sl': ev('trading', 'Moved a stop to avoid being wrong', { pride: 3, ego: 1 }, 3, false, 'mistake tag moved_sl'),
    'review.done': ev('coach', 'Wrote an honest review', { humility: 3, motivation: 1 }, 2, false, 'a trading day closed with a reflection'),
    'gift.logged': ev('cash', 'Gave to someone', { charity: 4 }, 2, false, 'a Cash expense in a giving category'),
    'gratitude.logged': ev('today', 'Wrote down something to be thankful for', { gratitude: 3 }, 1, false, 'a daily note on Today'),
    'pr.set': ev('berserker', 'Set a personal record', { talent: 3, motivation: 2 }, 3, false, 'a new PR in berserker'),
    'lesson.mastered': ev('goals', 'Mastered a lesson', { talent: 2 }, 4, false, 'a Learn level checkpoint passed'),
    'windfall': ev('trading', 'Caught an outsized win by the rules', { luck: 3, ego: 1 }, 2, false, 'a trade of 3R or more, no mistake tags'),
    'streak.milestone': ev('today', 'Hit a streak milestone', { motivation: 3 }, 2, false, 'a 7, 30 or 100 day streak'),
    'day.perfect': ev('today', 'Finished every daily priority', { motivation: 2, discipline: 1 }, 1, false, 'all three pillars done on Today')
  };

  /* ---------- small helpers ---------- */
  function plain(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }
  function num(x) { x = Number(x); return isFinite(x) ? x : 0; }
  function clamp(n, a, b) { return n < a ? a : n > b ? b : n; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function r1(n) { return Math.round(n * 10) / 10; }
  function dayOf(ms) { return T.dkey(new Date(ms)); }
  function today() { return dayOf(Date.now()); }
  function dayIdx(key) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || ''); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5) : 0; }
  function ping(m) { try { var p = g.parent; (p && p !== g ? p : g).postMessage(m, '*'); } catch (e) { } }

  /* ---------- state ---------- */
  function fresh(day) {
    var t = {};
    TRAITS.forEach(function (x) { t[x.id] = { val: 0, xp: 0, at: 0, n: 0 }; });
    return { v: VERSION, day: day, t: t, cnt: {}, log: [], seen: {} };
  }
  /* trust nothing in storage: coerce, clamp, drop what is not understood */
  function norm(raw, day) {
    var S = fresh(day);
    if (!plain(raw)) return S;
    if (num(raw.v) > VERSION) S.future = true; /* saved by a newer version: readable, never overwritten */
    if (typeof raw.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.day)) S.day = raw.day;
    if (plain(raw.t)) TRAITS.forEach(function (x) {
      var s = raw.t[x.id];
      if (plain(s)) S.t[x.id] = { val: clamp(num(s.val), 0, 100), xp: Math.max(0, Math.floor(num(s.xp))), at: Math.max(0, num(s.at)), n: Math.max(0, Math.floor(num(s.n))) };
    });
    if (plain(raw.cnt)) Object.keys(raw.cnt).forEach(function (k) { if (EVENTS[k] && num(raw.cnt[k]) > 0) S.cnt[k] = Math.floor(num(raw.cnt[k])); });
    if (Array.isArray(raw.log)) S.log = raw.log.filter(function (e) { return Array.isArray(e) && e.length >= 4 && typeof e[0] === 'number' && typeof e[1] === 'string' && Array.isArray(e[3]); }).slice(-LOG_MAX);
    if (plain(raw.seen)) Object.keys(raw.seen).forEach(function (k) { if (typeof raw.seen[k] === 'number' && isFinite(raw.seen[k])) S.seen[k] = raw.seen[k]; });
    return S;
  }
  function read() { return norm(T.rd(KEY), today()); }
  /* the days that have passed since the state was last settled: sins fade, idle virtues and factors slowly fade. Pure: returns the same object, changed. */
  function settle(S, day) {
    var from = dayIdx(S.day), to = dayIdx(day);
    if (!(to > from)) return S;
    var n = Math.min(to - from, K.MAXDAYS);
    TRAITS.forEach(function (x) {
      var s = S.t[x.id];
      if (!s.val) return;
      if (x.c === 'sin') s.val = s.val * Math.pow(1 - K.SIN_DECAY, n);
      else {
        var last = s.at ? dayIdx(dayOf(s.at)) : from;
        var d = clamp(to - Math.max(from, last + K.GRACE), 0, K.MAXDAYS);
        if (d) s.val = s.val * Math.pow(1 - K.DECAY, d);
      }
      s.val = s.val < 0.05 ? 0 : r2(s.val);
    });
    S.day = day;
    S.cnt = {};
    return S;
  }
  function save(S) {
    delete S.future;
    return T.wr(KEY, { v: S.v, day: S.day, t: S.t, cnt: S.cnt, log: S.log, seen: S.seen });
  }

  /* ---------- recording ---------- */
  function pruneSeen(S, now) {
    Object.keys(S.seen).forEach(function (k) { if (now - S.seen[k] > SEEN_MS) delete S.seen[k]; });
    var ks = Object.keys(S.seen);
    if (ks.length > SEEN_MAX) ks.sort(function (a, b) { return S.seen[a] - S.seen[b]; }).slice(0, ks.length - SEEN_MAX).forEach(function (k) { delete S.seen[k]; });
  }
  var subs = [];
  function record(type, payload) {
    var E = EVENTS[type];
    if (!E) return { ok: false, why: 'unknown event' };
    payload = plain(payload) ? payload : {};
    var now = Date.now(), S = settle(read(), dayOf(now));
    if (S.future) return { ok: false, why: 'saved by a newer version of TS' };
    var uid = typeof payload.uid === 'string' ? payload.uid.slice(0, 80) : '';
    if (uid && S.seen[uid]) return { ok: true, dup: true, applied: [] };
    var w = clamp(num(payload.w) || 1, 0.25, 3), cnt = S.cnt[type] || 0, capped = !!E.cap && cnt >= E.cap, applied = [];
    if (!capped) {
      S.cnt[type] = cnt + 1;
      Object.keys(E.fx).forEach(function (id) {
        var x = BY[id], s = S.t[id];
        if (!x || !s) return;
        var base = E.fx[id] * w, room = 1 - s.val / 100, before = s.val;
        var gain = base * (x.c === 'sin' ? K.SIN_FLOOR + (1 - K.SIN_FLOOR) * room : K.FLOOR + (1 - K.FLOOR) * room);
        s.val = r2(clamp(s.val + gain, 0, 100));
        var d = r2(s.val - before);
        if (x.c !== 'sin') s.xp += Math.round(base * K.XP);
        s.at = now; s.n += 1;
        applied.push({ id: id, name: x.name, d: d, from: before, to: s.val });
        if (x.c !== 'sin' && x.opp && d > 0) { /* a virtue paid down its opposite sin */
          var o = S.t[x.opp], ob = o.val;
          o.val = r2(Math.max(0, o.val - d * K.REPAY));
          if (o.val !== ob) applied.push({ id: x.opp, name: BY[x.opp].name, d: r2(o.val - ob), from: ob, to: o.val });
        }
      });
      var note = typeof payload.note === 'string' ? payload.note.replace(/[\u0000-\u001f]/g, ' ').slice(0, NOTE_MAX) : '';
      S.log.push([now, type, String(payload.src || E.app).slice(0, 20), applied.map(function (a) { return [a.id, a.d]; }), note]);
      if (S.log.length > LOG_MAX) S.log = S.log.slice(-LOG_MAX);
    }
    if (uid) S.seen[uid] = now;
    pruneSeen(S, now);
    if (!save(S)) return { ok: false, why: 'could not save' };
    var res = { ok: true, capped: capped, applied: applied };
    if (!capped) { ping({ hubPillars: { type: type, applied: applied } }); subs.forEach(function (f) { try { f({ type: type, applied: applied }); } catch (e) { } }); }
    return res;
  }

  /* ---------- reading ---------- */
  var TIER = { level: ['Dormant', 'Stirring', 'Awake', 'Ascendant', 'Exalted'], debt: ['Quiet', 'Whispering', 'Tempting', 'Consuming', 'Possessing'] };
  function tier(v) { return v < 20 ? 0 : v < 40 ? 1 : v < 60 ? 2 : v < 80 ? 3 : 4; }
  function view(S, x) {
    var s = S.t[x.id], kind = x.c === 'sin' ? 'debt' : 'level', t = tier(s.val);
    return { id: x.id, circle: x.c, name: x.name, kind: kind, val: s.val, level: Math.floor(s.val), xp: s.xp, glow: r2(Math.pow(s.val / 100, 0.7)),
      tier: t, tierName: TIER[kind][t], opp: x.opp, app: x.app, w: x.w, lore: x.lore, last: s.at, n: s.n };
  }
  var BANDS = [[60, 'Radiant'], [30, 'Ascendant'], [10, 'Tempered'], [-10, 'Balanced'], [-30, 'Tempted'], [-60, 'Fallen']];
  function band(score) { for (var i = 0; i < BANDS.length; i++) if (score >= BANDS[i][0]) return BANDS[i][1]; return 'Consumed'; }
  /* how far the good outweighs the bad, -100..100: the weighted average of the good traits minus the weighted average of the bad ones. Luck has weight 0. */
  function align(S) {
    var p = 0, pw = 0, n = 0, nw = 0;
    TRAITS.forEach(function (x) { var v = S.t[x.id].val; if (x.w > 0) { p += x.w * v; pw += x.w; } else if (x.w < 0) { n += -x.w * v; nw += -x.w; } });
    var pos = pw ? p / pw : 0, neg = nw ? n / nw : 0, score = r1(pos - neg);
    return { score: score, pos: r1(pos), neg: r1(neg), band: band(score) };
  }
  function label(type) { return EVENTS[type] ? EVENTS[type].label : type; }
  function rows(S, id, n) {
    var out = [];
    for (var i = S.log.length - 1; i >= 0 && out.length < n; i--) {
      var e = S.log[i], hit = null;
      for (var j = 0; j < e[3].length; j++) if (e[3][j] && e[3][j][0] === id) { hit = e[3][j]; break; }
      if (!id || hit) out.push({ at: e[0], type: e[1], label: label(e[1]), src: e[2], d: hit ? hit[1] : 0, fx: e[3].map(function (f) { return { id: f[0], d: f[1] }; }), note: e[4] || '' });
    }
    return out;
  }
  function getState() {
    var S = settle(read(), today()), traits = {}, order = { virtue: [], sin: [], factor: [] }, circles = {};
    TRAITS.forEach(function (x) { traits[x.id] = view(S, x); order[x.c].push(x.id); });
    Object.keys(CIRCLES).forEach(function (c) {
      var sum = 0; order[c].forEach(function (id) { sum += traits[id].val; });
      circles[c] = { id: c, name: CIRCLES[c].name, short: CIRCLES[c].short, kind: CIRCLES[c].kind, traits: order[c].slice(), avg: r1(sum / order[c].length) };
    });
    return { v: VERSION, at: Date.now(), day: S.day, circles: circles, traits: traits, order: order, alignment: align(S), today: { day: S.day, counts: JSON.parse(JSON.stringify(S.cnt)) }, log: rows(S, '', 30) };
  }
  function recent(id, n) { return rows(settle(read(), today()), BY[id] ? id : '\u0000', n > 0 ? n : 10); }
  /* what raises or lowers a trait, for the "how it moves" part of a trait's page */
  function sources(id) {
    var x = BY[id], out = [];
    if (!x) return out;
    Object.keys(EVENTS).forEach(function (type) {
      var E = EVENTS[type];
      if (E.fx[id]) out.push({ type: type, label: E.label, app: E.app, d: E.fx[id], dir: 'up', spec: E.spec, cap: E.cap });
      else if (x.c === 'sin') { /* a sin is also paid down by the events that feed its opposite virtue */
        if (x.opp && E.fx[x.opp]) out.push({ type: type, label: E.label, app: E.app, d: -E.fx[x.opp] * K.REPAY, dir: 'down', spec: E.spec, cap: E.cap });
      }
    });
    return out;
  }
  /* one line for a toast: "+2.4 Diligence · Sloth -1.0" */
  function say(res) {
    if (!res || !res.ok) return '';
    if (res.dup) return '';
    if (res.capped) return 'Daily limit reached for this one.';
    return (res.applied || []).map(function (a) { var s = (a.d > 0 ? '+' : '\u2212') + Math.abs(a.d).toFixed(1); return BY[a.id] && BY[a.id].c === 'sin' ? a.name + ' ' + s : s + ' ' + a.name; }).join(' \u00b7 ');
  }
  function onChange(fn) {
    if (typeof fn !== 'function') return;
    subs.push(fn);
    try { g.addEventListener('storage', function (e) { if (e.key === KEY) fn({ remote: true }); }); } catch (e) { }
  }
  function erase() { T.erase(KEY); }

  /* ---------- self-check (the build runs this) ---------- */
  function validate() {
    var bad = [], apps = ['today', 'coach', 'goals', 'trading', 'berserker', 'forge', 'cash'], seen = {}, touched = {};
    if (TRAITS.length !== 21) bad.push('there must be 21 traits, found ' + TRAITS.length);
    ['virtue', 'sin', 'factor'].forEach(function (c) { var n = TRAITS.filter(function (x) { return x.c === c; }).length; if (n !== 7) bad.push(c + ' must have 7 traits, found ' + n); });
    TRAITS.forEach(function (x) {
      if (seen[x.id]) bad.push('duplicate trait ' + x.id); seen[x.id] = 1;
      if (apps.indexOf(x.app) < 0) bad.push(x.id + ' links to an app that does not exist: ' + x.app);
      if (!x.lore || x.lore.length < 20) bad.push(x.id + ' needs lore');
      if (x.c === 'factor' ? x.opp : !BY[x.opp] || BY[x.opp].opp !== x.id || BY[x.opp].c === x.c) bad.push(x.id + ' has a broken opposite: ' + x.opp);
      if ((x.c === 'virtue') !== (x.w === 1) && x.c !== 'factor') bad.push(x.id + ' has the wrong weight');
    });
    Object.keys(EVENTS).forEach(function (type) {
      var E = EVENTS[type];
      if (apps.indexOf(E.app) < 0) bad.push(type + ' names an app that does not exist: ' + E.app);
      if (!(E.cap > 0)) bad.push(type + ' needs a daily cap');
      if (!E.label || !E.from) bad.push(type + ' needs a label and a source');
      Object.keys(E.fx).forEach(function (id) { if (!BY[id]) bad.push(type + ' moves a trait that does not exist: ' + id); else if (!(E.fx[id] > 0)) bad.push(type + ' must use positive points for ' + id); touched[id] = 1; });
    });
    TRAITS.forEach(function (x) { if (!touched[x.id]) bad.push(x.id + ' has no event that moves it, so its node would stay dark'); });
    return bad;
  }

  function freeze(o) { return Object.freeze(o); }
  var API = {
    VERSION: VERSION, KEY: KEY,
    TRAITS: freeze(TRAITS.map(freeze)), CIRCLES: freeze(CIRCLES), EVENTS: freeze(EVENTS), K: freeze(K),
    recordEvent: record, getState: getState,
    getNetAlignment: function () { return align(settle(read(), today())).score; },
    getTrait: function (id) { return BY[id] ? view(settle(read(), today()), BY[id]) : null; },
    recent: recent, sources: sources, say: say, onChange: onChange, erase: erase, _validate: validate
  };
  g.TS_PILLARS = API;
  T.pillars = API;
})(window);
