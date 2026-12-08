/* Forge Battle: clean days, urges, slips, the seven sins and the verses. No DOM here, so it can be tested on its own.
   Needs TS (shared/ts.js), FG (core.js) and FBD (battle-data.js).
   Everything is kept under its own key, forge.battle.v1 (not in forge.v1), so it never reaches the coaching brief. Nothing is written until you use it.
   A day count is "days since": it goes up at midnight, never during the day. The day you start, or slip, is day 0.
   "Days kept" is every clean day added up over all your runs. A fall ends the run but never takes days kept (or a piece of armour) away. */
(function (g) {
  'use strict';
  var T = g.TS, FG = g.FG, D = g.FBD, KEY = 'forge.battle.v1', NID = 700910, NMAX = 7;
  var dk = T.dkey, add = T.addDays, sod = T.sod;
  var MIN = 60000, UNDO = 120000, KEEP = 200, GAPS = [10, 30, 60, 120], MILE = [1, 3, 7, 14, 21, 30, 60, 90, 180, 365], WHYMAX = 140, NAMEMAX = 30;
  var BYID = {}, SINBY = {}, SINIDS = D.SINS.map(function (s) { return s.id; });
  D.VS.forEach(function (v) { BYID[v.id] = v; });
  D.SINS.forEach(function (s) { SINBY[s.id] = s; });
  var B = null, last = null;                                  /* the state, and what the last slip changed (so it can be taken back) */

  /* ---------- state ---------- */
  function def() {
    return { v: 1, on: true, remind: 'open', where: 'any', gap: 30, night: { on: false, auto: true, t: '21:30' },
      start: '', best: 0, total: 0, seen: 0, why: ['', '', ''], person: { name: '', tel: '' },
      runs: [], slips: [], urges: [], days: {}, shown: { t: 0, d: '', n: 0 }, verse: { d: '', i: 0 } };
  }
  function plain(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function int(x, lo, hi, d) { x = Number(x); return isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : d; }
  function key(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00').getTime()) ? s : ''; }
  function txt(x, max) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, max); }
  /* a phone number as typed: digits, with a + only at the start */
  function tel(x) { var s = String(x == null ? '' : x).replace(/[^\d+]/g, ''); return ((s.charAt(0) === '+' ? '+' : '') + s.replace(/\+/g, '')).slice(0, 20); }
  function list(a, max, f) { return (Array.isArray(a) ? a : []).filter(plain).map(f).filter(Boolean).sort(function (x, y) { return y.t - x.t; }).slice(0, max); }
  /* whatever is stored, made safe to use: wrong types, old shapes and damage are dropped, never thrown */
  function clean(s) {
    var d = def(); if (!plain(s)) return d;
    d.on = s.on !== false;
    if (['open', 'daily', 'off'].indexOf(s.remind) >= 0) d.remind = s.remind;
    if (s.where === 'any' || s.where === 'forge') d.where = s.where;
    if (GAPS.indexOf(Number(s.gap)) >= 0) d.gap = Number(s.gap);
    if (Array.isArray(s.why)) for (var wi = 0; wi < 3; wi++) d.why[wi] = txt(s.why[wi], WHYMAX);
    if (plain(s.person)) { d.person.name = txt(s.person.name, NAMEMAX); d.person.tel = tel(s.person.tel); }
    if (plain(s.night)) { d.night.on = s.night.on === true; d.night.auto = s.night.auto !== false; if (FG.mins(s.night.t) != null) d.night.t = s.night.t; }
    d.start = key(s.start); d.best = int(s.best, 0, 36500, 0);
    d.runs = (Array.isArray(s.runs) ? s.runs : []).filter(plain).map(function (r) { return key(r.from) && key(r.to) ? { from: r.from, to: r.to, days: int(r.days, 0, 36500, 0) } : null; }).filter(Boolean).slice(0, 20);
    d.slips = list(s.slips, 60, function (x) { return x.t > 0 && key(x.d) ? { t: +x.t, d: x.d, why: String(x.why || '').slice(0, 20) } : null; });
    d.urges = list(s.urges, 100, function (x) { return x.t > 0 && key(x.d) ? { t: +x.t, d: x.d, ok: x.ok === true } : null; });
    if (plain(s.days)) Object.keys(s.days).filter(key).sort().slice(-KEEP).forEach(function (k) {
      var r = s.days[k], m = plain(r) && plain(r.m) ? r.m : null, q = plain(r) && plain(r.p) ? r.p : null, o = {}, pr = {}, e;
      if (m) SINIDS.forEach(function (id) { if (m[id] === 1 || m[id] === 2) o[id] = m[id]; });
      if (q) SINIDS.forEach(function (id) { if (q[id] === 1) pr[id] = 1; });
      if (Object.keys(o).length || Object.keys(pr).length) { e = { m: o }; if (Object.keys(pr).length) e.p = pr; d.days[k] = e; }
    });
    /* days kept: what was stored, but never less than the finished runs add up to (older data had no total) */
    d.total = Math.max(int(s.total, 0, 1e6, 0), d.runs.reduce(function (a, r) { return a + r.days; }, 0));
    d.seen = int(s.seen, 0, D.ARMOR.length, 0);
    if (plain(s.shown)) d.shown = { t: int(s.shown.t, 0, 1e15, 0), d: key(s.shown.d), n: int(s.shown.n, 0, 999, 0) };
    if (plain(s.verse)) d.verse = { d: key(s.verse.d), i: int(s.verse.i, 0, 9999, 0) };
    return d;
  }
  function load() { B = clean(T.rd(KEY)); return B; }
  function get() { return B || load(); }
  function save() {
    var b = get(), ks = Object.keys(b.days).sort();
    if (ks.length > KEEP) ks.slice(0, ks.length - KEEP).forEach(function (k) { delete b.days[k]; });
    return T.wr(KEY, b);
  }
  function erase() { T.erase(KEY); B = null; last = null; return load(); }

  /* ---------- days ---------- */
  function num(k) { return FG.dayNum(new Date(k + 'T00:00:00')); }                   /* a day key as a day number, so counting days never trips over a clock change */
  function today(now) { return dk(now || new Date()); }
  function days(now) { var s = get().start; return s ? Math.max(0, num(today(now)) - num(s)) : 0; }
  /* where the run stands: days clean, the best run, and the next milestone */
  function run(now) {
    now = now || new Date(); var b = get(), d = days(now), nx = 0, pv = 0, i;
    for (i = 0; i < MILE.length; i++) { if (MILE[i] > d) { nx = MILE[i]; break; } pv = MILE[i]; }
    if (!nx) { pv = Math.floor(d / 365) * 365; nx = pv + 365; }
    var k = today(now), todays = b.slips.filter(function (x) { return x.d === k; }).length;
    return { started: !!b.start, days: d, since: b.start, best: Math.max(b.best, d), prev: pv, next: nx, left: nx - d, pc: Math.round((d - pv) / (nx - pv) * 100), slipToday: todays, record: d > 0 && d >= b.best };
  }
  function begin(now) { var b = get(); if (b.start) return false; b.start = today(now); save(); return true; }

  /* ---------- a slip: the run ends, a new one starts ---------- */
  /* why: one of D.TRIG or ''. k: the day it happened (today by default, or yesterday). It also counts as a fall for Lust on the board. */
  function slip(why, now, k) {
    now = now || new Date(); var b = get(), td = today(now), yd = dk(add(sod(now), -1));
    k = k === yd ? yd : td;
    var m0 = (b.days[k] && b.days[k].m && b.days[k].m.lust) || 0;
    last = { at: now.getTime(), k: k, start: b.start, best: b.best, total: b.total, runs: b.runs.slice(), slips: b.slips.slice(), lust: m0 };
    var ran = b.start ? Math.max(0, num(k) - num(b.start)) : 0;
    if (ran >= 1) { b.runs.unshift({ from: b.start, to: k, days: ran }); b.runs = b.runs.slice(0, 20); }
    b.best = Math.max(b.best, ran); b.total += ran;                       /* the clean days of the run that just ended are kept */
    b.start = k;
    b.slips.unshift({ t: now.getTime(), d: k, why: String(why || '').slice(0, 20) }); b.slips = b.slips.slice(0, 60).sort(function (x, y) { return y.t - x.t; });
    (b.days[k] = b.days[k] || { m: {} }).m = b.days[k].m || {}; b.days[k].m.lust = 2;
    save(); return { ran: ran, best: b.best, k: k };
  }
  function canUndo(now) { return !!last && (now || new Date()).getTime() - last.at < UNDO; }
  function undo(now) {
    if (!canUndo(now)) return false;
    var b = get(), L = last, r = b.days[L.k];
    b.start = L.start; b.best = L.best; b.total = L.total; b.runs = L.runs; b.slips = L.slips;
    if (r && r.m) { if (L.lust) r.m.lust = L.lust; else delete r.m.lust; prune(L.k); }
    last = null; save(); return true;
  }

  /* ---------- urges: you pressed the button; ok = you got through it ---------- */
  function urgeStart(now) { now = now || new Date(); var b = get(); b.urges.unshift({ t: now.getTime(), d: today(now), ok: false }); b.urges = b.urges.slice(0, 100); save(); return now.getTime(); }
  function urgeEnd(t, ok) { var u = get().urges.filter(function (x) { return x.t === t; })[0]; if (!u) return false; u.ok = !!ok; save(); return true; }
  function urges(now) {
    now = now || new Date(); var wk = FG.lastN(now, 7), k = today(now), r = { today: 0, todayOk: 0, week: 0, weekOk: 0, total: 0, totalOk: 0 };
    get().urges.forEach(function (u) { r.total++; if (u.ok) r.totalOk++; if (u.d === k) { r.today++; if (u.ok) r.todayOk++; } if (wk.indexOf(u.d) >= 0) { r.week++; if (u.ok) r.weekOk++; } });
    return r;
  }

  /* ---------- the seven sins ---------- */
  function marks(k) { var r = get().days[k]; return (r && r.m) || {}; }
  function practiced(k) { var r = get().days[k]; return (r && r.p) || {}; }
  /* a day with nothing marked and no practice ticked is not kept */
  function prune(k) { var r = get().days[k]; if (r && !Object.keys(r.m || {}).length && !Object.keys(r.p || {}).length) delete get().days[k]; }
  /* v: 1 held, 2 fell, 0 clear */
  function mark(id, v, now, k) {
    if (!SINBY[id]) return false;
    k = key(k) || today(now); v = v === 1 || v === 2 ? v : 0; var b = get(), r = b.days[k];
    if (v) { r = b.days[k] = r || { m: {} }; r.m = r.m || {}; r.m[id] = v; }
    else if (r && r.m) { delete r.m[id]; prune(k); }
    save(); return true;
  }
  /* the one small act of the virtue for the day (the weapon of that day's sin): done or not */
  function practice(id, v, now, k) {
    if (!SINBY[id]) return false;
    k = key(k) || today(now); var b = get(), r = b.days[k];
    if (v) { r = b.days[k] = r || { m: {} }; r.m = r.m || {}; r.p = r.p || {}; r.p[id] = 1; }
    else if (r && r.p) { delete r.p[id]; if (!Object.keys(r.p).length) delete r.p; prune(k); }
    save(); return true;
  }
  /* the sin to look at today: one for each weekday (Sunday is Pride ... Saturday is Sloth) */
  function focus(now) { return D.SINS[(now || new Date()).getDay()]; }
  function weapon(id, now) { var w = SINBY[id].weapons; return w[((num(today(now)) % w.length) + w.length) % w.length]; }
  /* the last 7 days for every sin, oldest first, with the counts */
  function week(now) {
    now = now || new Date(); var ks = FG.lastN(now, 7), held = 0, fell = 0;
    var sins = D.SINS.map(function (s) {
      var cells = ks.map(function (k) { return marks(k)[s.id] || 0; }), h = cells.filter(function (c) { return c === 1; }).length, f = cells.filter(function (c) { return c === 2; }).length;
      held += h; fell += f; return { id: s.id, name: s.name, cells: cells, held: h, fell: f };
    });
    var pr = ks.filter(function (k) { return Object.keys(practiced(k)).length > 0; }).length;
    return { keys: ks, sins: sins, held: held, fell: fell, practice: pr };
  }
  /* the last 28 days: the sin you fell to most, and one you have held every time (null until there is enough to say) */
  function strength(now) {
    var ks = FG.lastN(now || new Date(), 28), rows = D.SINS.map(function (s) {
      var h = 0, f = 0; ks.forEach(function (k) { var v = marks(k)[s.id]; if (v === 1) h++; else if (v === 2) f++; });
      return { id: s.id, name: s.name, held: h, fell: f };
    }), n = rows.reduce(function (a, r) { return a + r.held + r.fell; }, 0);
    if (n < 6) return null;
    var weak = rows.slice().sort(function (a, b) { return b.fell - a.fell || a.held - b.held || (a.id < b.id ? -1 : 1); })[0];
    var strong = rows.slice().sort(function (a, b) { return b.held - a.held || a.fell - b.fell || (a.id < b.id ? -1 : 1); })[0];
    return { n: n, weak: weak.fell > 0 ? weak : null, strong: strong.held >= 3 && strong.fell === 0 ? strong : null };
  }

  /* ---------- verses ---------- */
  function verse(id) { return BYID[id] || null; }
  function pick(ids, n) { var l = ids.filter(function (id) { return BYID[id]; }); return l.length ? BYID[l[((n % l.length) + l.length) % l.length]] : null; }
  function shift(now) { var b = get(); return b.verse.d === today(now) ? b.verse.i : 0; }
  /* the verse of the day (it moves on each day, and "Next verse" moves it for today) */
  function guard(now) { now = now || new Date(); return pick(D.POOL.guard, num(today(now)) + shift(now)); }
  function nextVerse(now) { now = now || new Date(); var b = get(), k = today(now); b.verse = { d: k, i: (b.verse.d === k ? b.verse.i : 0) + 1 }; save(); return guard(now); }
  /* the verse in the reminder when Forge opens: the verse of the day, and a new one each time it shows again the same day */
  function reminder(now) { now = now || new Date(); var b = get(), k = today(now); return pick(D.POOL.guard, num(k) + shift(now) + (b.shown.d === k ? b.shown.n : 0)); }
  function urgeVerse(now) { now = now || new Date(); return pick(D.POOL.urge, num(today(now)) + urges(now).today); }
  function slipVerse(now) { now = now || new Date(); return pick(D.POOL.slip, num(today(now)) + get().slips.length); }
  function sinVerses(id) { return (SINBY[id] ? SINBY[id].verses : []).map(verse).filter(Boolean); }
  function sinVerse(id, now, extra) { return SINBY[id] ? pick(SINBY[id].verses, num(today(now)) + (extra || 0)) : null; }

  /* ---------- the reminder when Forge opens ---------- */
  /* open: every time (but not again within `gap` minutes), daily: the first time each day, off: never.
     Until you have started counting, the screen is only an invitation, so it shows once a day whatever the setting. */
  function due(now) {
    now = now || new Date(); var b = get(), t = now.getTime();
    if (!b.on || b.remind === 'off') return false;
    if (b.remind === 'daily' || !b.start) return b.shown.d !== today(now);
    return !b.shown.t || t < b.shown.t || t - b.shown.t >= b.gap * MIN;
  }
  function shown(now) { now = now || new Date(); var b = get(), k = today(now); b.shown = { t: now.getTime(), d: k, n: (b.shown.d === k ? b.shown.n : 0) + 1 }; b.seen = Math.max(b.seen, armor(now).n); save(); }

  /* ---------- what was behind the slips ---------- */
  function period(h) { return h >= 22 || h < 5 ? 'late at night' : h < 12 ? 'in the morning' : h < 18 ? 'in the afternoon' : 'in the evening'; }
  function insight() {
    var s = get().slips; if (s.length < 2) return null;
    var why = {}, per = {};
    s.forEach(function (x) { if (x.why) why[x.why] = (why[x.why] || 0) + 1; var p = period(new Date(x.t).getHours()); per[p] = (per[p] || 0) + 1; });
    var top = function (o) { var k = Object.keys(o).sort(function (a, b) { return o[b] - o[a] || (a < b ? -1 : 1); })[0]; return k ? { k: k, n: o[k] } : null; };
    return { n: s.length, why: top(why), when: top(per) };
  }
  /* the three hours in which most urges and falls happen (null until there are at least 5 of them, and 3 of those fall in one window) */
  function danger() {
    var ev = []; get().slips.forEach(function (x) { ev.push(x.t); }); get().urges.forEach(function (x) { ev.push(x.t); });
    if (ev.length < 5) return null;
    var best = null;
    for (var h = 0; h < 24; h++) {
      var n = ev.filter(function (t) { return ((new Date(t).getHours() - h + 24) % 24) < 3; }).length;
      if (!best || n > best.n) best = { from: h, to: (h + 3) % 24, n: n };
    }
    return best.n >= 3 && best.n / ev.length >= 0.4 ? { from: best.from, to: best.to, n: best.n, of: ev.length } : null;
  }

  /* ---------- the armour: built from days kept, never lost ---------- */
  function kept(now) { return get().total + days(now); }
  function armor(now) {
    var h = kept(now), n = 0; D.ARMOR.forEach(function (p, i) { if (h >= p.day) n = i + 1; });
    var nx = D.ARMOR[n] || null;
    return { kept: h, n: n, count: D.ARMOR.length, last: n ? D.ARMOR[n - 1] : null, next: nx ? { piece: nx, left: nx.day - h } : null,
      pieces: D.ARMOR.map(function (p, i) { return { id: p.id, name: p.name, day: p.day, on: i < n }; }) };
  }
  /* the piece earned since the armour was last shown, or null */
  function armorNew(now) { var a = armor(now); return a.n > get().seen ? a.last : null; }
  function seeArmor(now) { var b = get(), n = armor(now).n; if (n <= b.seen) return false; b.seen = n; save(); return true; }

  /* the pieces as small black and white pictures: solid when earned, an outline when not (the colours come from the page) */
  function armorSvg(p, on) {
    var ic = D.ICONS[p.id] || { b: '', d: '' };
    return '<svg class="arm' + (on ? ' on' : '') + '" viewBox="0 0 24 24" role="img" aria-label="' + T.esc(p.name + (on ? ', earned' : ', comes at ' + p.day + (p.day === 1 ? ' day' : ' days'))) + '"><g class="b">' + ic.b + '</g><g class="d">' + ic.d + '</g></svg>';
  }
  function armorStrip(now) {
    var a = armor(now);
    return '<div class="armstrip" role="group" aria-label="Armor: ' + a.n + ' of ' + a.count + ' pieces">' + D.ARMOR.map(function (p, i) { return armorSvg(p, i < a.n); }).join('') + '</div>';
  }

  /* ---------- your why, and the one person you can reach ---------- */
  function whys() { return get().why.filter(Boolean); }
  /* the digits of the number for WhatsApp: +62... as typed, 00... without the 00, 0... read as an Indonesian number, anything else as it is */
  function waDigits(t) {
    var s = tel(t), d = s.replace(/\D/g, ''); if (!d) return '';
    if (s.charAt(0) === '+') return d;
    if (d.slice(0, 2) === '00') return d.slice(2);
    if (d.charAt(0) === '0') return '62' + d.slice(1);
    return d;
  }
  function contact() {
    var p = get().person, d = waDigits(p.tel); if (d.length < 7 || d.length > 15) return null;
    var text = 'Hi' + (p.name ? ' ' + p.name : '') + ', I am having a hard moment right now. Can you pray for me and talk for a few minutes?';
    return { name: p.name || 'my person', num: '+' + d, call: 'tel:+' + d, wa: 'https://wa.me/' + d + '?text=' + encodeURIComponent(text) };
  }

  /* ---------- the night verse (a notification, off until you turn it on) ----------
     Only verses with no word that gives the subject away are used, so it is safe on a lock screen. It lands an hour before bed on your plan,
     never during a shift. Ids 700910 to 700919 are Battle's own: Forge's reminders (700000-700899) and the detox alarm (700900) are left alone. */
  var PRIVATE = /fornicat|lust|adulter|\bmaid\b|woman|bod(?:y|ies)/i;
  function nightIds() { return D.POOL.guard.filter(function (id) { var v = BYID[id]; return v && !PRIVATE.test(v.t) && !PRIVATE.test(v.ref); }); }
  /* minutes after the midnight of day d (1410 is 23:30), or null */
  function nightAt(d) {
    var n = get().night; if (!n.auto) return FG.mins(n.t);
    var t = FG.targets(dk(d)), bed = FG.nightBed(d), m = bed - 60;
    if (t.kind !== 'off' && t.e != null && m < t.e + 15) m = t.e + 15;
    return Math.min(m, bed - 10);
  }
  function plan(now) {
    now = now || new Date(); var b = get(), out = [], t0 = sod(now), ids = nightIds();
    if (!b.on || !b.night.on || !ids.length) return out;
    for (var i = 0; i <= NMAX && out.length < NMAX; i++) {                 /* up to 7 nights ahead; if tonight's time has passed, the 8th day fills the week */
      var d = add(t0, i), m = nightAt(d); if (m == null) continue;
      var at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.round(m));
      if (at.getTime() <= now.getTime() + 5000) continue;
      var v = BYID[ids[((num(dk(d)) % ids.length) + ids.length) % ids.length]];
      out.push({ id: NID + i, at: at, title: 'Night verse · ' + v.ref, body: v.t, vid: v.id });
    }
    return out;
  }

  /* ---------- settings ---------- */
  function set(path, v) {
    var b = get();
    if (path === 'on') b.on = !!v;
    else if (path === 'remind') { if (['open', 'daily', 'off'].indexOf(v) < 0) return false; b.remind = v; }
    else if (path === 'where') { if (v !== 'any' && v !== 'forge') return false; b.where = v; }
    else if (path === 'gap') { v = Number(v); if (GAPS.indexOf(v) < 0) return false; b.gap = v; }
    else if (/^why\.[0-2]$/.test(path)) b.why[Number(path.charAt(4))] = txt(v, WHYMAX);
    else if (path === 'person.name') b.person.name = txt(v, NAMEMAX);
    else if (path === 'person.tel') b.person.tel = tel(v);
    else if (path === 'night.on') b.night.on = !!v;
    else if (path === 'night.auto') b.night.auto = !!v;
    else if (path === 'night.t') { if (FG.mins(v) == null) return false; b.night.t = v; }
    else return false;
    save(); return true;
  }

  g.FB = { KEY: KEY, NID: NID, NMAX: NMAX, UNDO: UNDO, MILE: MILE, GAPS: GAPS, def: def, clean: clean, load: load, get: get, save: save, erase: erase,
    days: days, run: run, begin: begin, slip: slip, canUndo: canUndo, undo: undo, urgeStart: urgeStart, urgeEnd: urgeEnd, urges: urges,
    marks: marks, mark: mark, practiced: practiced, practice: practice, focus: focus, weapon: weapon, week: week, strength: strength,
    kept: kept, armor: armor, armorNew: armorNew, seeArmor: seeArmor, armorSvg: armorSvg, armorStrip: armorStrip, danger: danger, whys: whys, contact: contact, waDigits: waDigits, WHYMAX: WHYMAX,
    verse: verse, guard: guard, nextVerse: nextVerse, reminder: reminder, urgeVerse: urgeVerse, slipVerse: slipVerse, sinVerses: sinVerses, sinVerse: sinVerse,
    due: due, shown: shown, insight: insight, nightIds: nightIds, nightAt: nightAt, plan: plan, set: set };
})(window);
