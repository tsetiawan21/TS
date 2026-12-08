/* Cash core: accounts, entries, money formatting and the numbers for a month. No DOM here, so it can be tested on its own.
   Needs TS (shared/ts.js). Everything is stored under one key, cash.v1. The TS backup in Today copies every storage key, so Cash is in it too.
   Amounts are plain numbers in the chosen currency with at most 2 decimals. All sums run in whole cents, so they never drift. */
(function (g) {
  'use strict';
  var T = g.TS, KEY = 'cash.v1', MAX = 1e12;
  var C = null;

  /* ---------- small helpers ---------- */
  function plain(o) { return o && typeof o === 'object' && !Array.isArray(o); }
  function cents(n) { return Math.round(n * 100); }
  function r2(n) { return Math.round(n * 100) / 100; }
  function nameOf(s, max) { return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : ''; }
  function realDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
    return T.dkey(d) === s;
  }
  var today = function () { return T.dkey(new Date()); };
  var ymOf = function (k) { return String(k).slice(0, 7); };
  var daysIn = function (ym) { return new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate(); };
  var lastKey = function (ym) { return ym + '-' + T.p2(daysIn(ym)); };
  function addMonths(ym, n) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + T.p2(m + 1);
  }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function monthName(ym, short) { var n = MONTHS[+ym.slice(5, 7) - 1] || ''; return short ? n.slice(0, 3) : n + ' ' + ym.slice(0, 4); }
  function dayLabel(k) {
    var d = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
    return DAYS[d.getDay()] + ' ' + (+k.slice(8, 10)) + ' ' + MONTHS[+k.slice(5, 7) - 1].slice(0, 3);
  }

  /* ---------- money ---------- */
  var CUR = {
    IDR: { sym: 'Rp', dec: 0, grp: '.', dsp: ',', name: 'Rupiah' },
    USD: { sym: '$', dec: 2, grp: ',', dsp: '.', name: 'US dollar' },
    EUR: { sym: '€', dec: 2, grp: '.', dsp: ',', name: 'Euro' },
    GBP: { sym: '£', dec: 2, grp: ',', dsp: '.', name: 'Pound' },
    SGD: { sym: 'S$', dec: 2, grp: ',', dsp: '.', name: 'Singapore dollar' },
    MYR: { sym: 'RM', dec: 2, grp: ',', dsp: '.', name: 'Ringgit' },
    AUD: { sym: 'A$', dec: 2, grp: ',', dsp: '.', name: 'Australian dollar' },
    JPY: { sym: '¥', dec: 0, grp: ',', dsp: '.', name: 'Yen' }
  };
  function cur() { return CUR[(C && C.cur)] || CUR.IDR; }
  function group(s, sep) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, sep); }
  /* digits only, grouped: 1250000 -> 1.250.000 (rupiah) or 1,250,000.50 (dollar) */
  function num(n, d) {
    d = d || cur();
    var p = Math.abs(n).toFixed(d.dec).split('.');
    return group(p[0], d.grp) + (p[1] ? d.dsp + p[1] : '');
  }
  /* fmt(-25000) -> "−Rp 25.000"; {plus:true} puts a + in front of a positive number; {bare:true} leaves the symbol out */
  function fmt(n, o) {
    o = o || {}; var d = cur(); n = Number(n) || 0;
    if (Math.abs(n) < 0.005) n = 0;
    var sign = n < 0 ? '−' : (o.plus && n > 0 ? '+' : '');
    var sym = o.bare ? '' : d.sym + (/[A-Za-z]$/.test(d.sym) ? ' ' : '');
    return sign + sym + num(n, d);
  }
  /* short numbers for charts: 1250000 -> "1,3jt" in rupiah (jt = million, rb = thousand, M = billion), "1.3M" elsewhere */
  function compact(n) {
    var d = cur(), a = Math.abs(n), s = n < 0 ? '−' : '', idr = d === CUR.IDR;
    var units = idr ? [[1e9, 'M'], [1e6, 'jt'], [1e3, 'rb']] : [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
    for (var i = 0; i < units.length; i++) {
      if (a >= units[i][0] * 0.995) {
        var v = a / units[i][0], t = v < 10 ? String(Math.round(v * 10) / 10) : String(Math.round(v));
        return s + (idr ? t.replace('.', ',') : t) + units[i][1];
      }
    }
    var r = Math.round(a * (d.dec ? 10 : 1)) / (d.dec ? 10 : 1);
    return s + (idr ? String(r).replace('.', ',') : String(r));
  }
  /* The number inside a text the person typed or pasted: "25.000", "Rp 25.000,50", "1,234.5", "-300" all work.
     A last separator followed by 1 or 2 digits is a decimal part (dropped for rupiah); one followed by 3 digits is a thousands mark. NaN if there is no number. */
  function parse(str) {
    var s = String(str == null ? '' : str).replace(/[^\d.,\-−]/g, ''), neg = /^[\-−]/.test(s);
    s = s.replace(/[\-−]/g, '');
    if (!/\d/.test(s)) return NaN;
    var m = s.match(/^(.*?)[.,](\d{1,2})$/), ip = m ? m[1] : s, fp = m ? m[2] : '';
    ip = ip.replace(/[.,]/g, '');
    var n = Number(ip || '0') + (cur().dec && fp ? Number('0.' + fp) : 0);
    if (!isFinite(n)) return NaN;
    n = r2(n);
    return neg ? -n : n;
  }
  /* a rounded figure for sentences that say "about": 62929 -> 63000 in rupiah */
  function approx(n) {
    var d = cur(), a = Math.abs(n), step = d.dec === 0 ? (a >= 10000 ? 1000 : a >= 1000 ? 100 : 1) : (a >= 10 ? 1 : 0.1);
    return r2(Math.round(n / step) * step);
  }
  /* what to show in an input for a number: grouped, and decimals only when there are some */
  function input(n) {
    n = Number(n); if (!isFinite(n) || n === 0) return '';
    var d = cur(), p = Math.abs(n).toFixed(d.dec).split('.'), dec = p[1] && Number(p[1]) ? p[1].replace(/0+$/, '') : '';
    return (n < 0 ? '−' : '') + group(p[0], d.grp) + (dec ? d.dsp + dec : '');
  }

  /* ---------- state ---------- */
  var TYPES = { cash: 'Cash', bank: 'Bank', wallet: 'E-wallet', card: 'Credit / Paylater', invest: 'Investment' };
  var TYPE_ORDER = ['cash', 'bank', 'wallet', 'card', 'invest'];
  var KINDS = { spend: 1, income: 1, xfer: 1, adj: 1 };
  var KLABEL = { spend: 'Spent', income: 'Income', invest: 'Invest', cashout: 'Cash out', move: 'Move', adj: 'Balance update' };

  function defAccts() {
    return [{ id: 'a1', name: 'Cash', type: 'cash', open: 0 }, { id: 'a2', name: 'Bank', type: 'bank', open: 0 },
      { id: 'a3', name: 'E-wallet', type: 'wallet', open: 0 }, { id: 'a4', name: 'Investments', type: 'invest', open: 0 }];
  }
  function defCats() {
    var s = [['food', 'Food & drink'], ['transport', 'Transport'], ['bills', 'Bills'], ['shopping', 'Shopping'], ['health', 'Health'], ['fun', 'Fun'],
      ['study', 'Study'], ['family', 'Family'], ['fees', 'Fees'], ['other', 'Other']],
      i = [['salary', 'Salary'], ['side', 'Side income'], ['gift', 'Gift'], ['other', 'Other']];
    return s.map(function (x) { return { id: 's_' + x[0], name: x[1], k: 'spend' }; }).concat(i.map(function (x) { return { id: 'i_' + x[0], name: x[1], k: 'income' }; }));
  }
  function def() {
    return { v: 1, cur: 'IDR', setup: false, hide: false, seq: 0, accts: defAccts(), cats: defCats(), tx: [], budget: { total: 0, cats: {} },
      last: {}, rem: { on: false, t: '20:30' } };
  }
  function cleanAcct(a) {
    if (!plain(a) || typeof a.id !== 'string' || !a.id) return null;
    var name = nameOf(a.name, 30); if (!name) return null;
    var open = Number(a.open); if (!isFinite(open) || Math.abs(open) > MAX) open = 0;
    var o = { id: a.id, name: name, type: TYPES[a.type] ? a.type : 'cash', open: r2(open) };
    if (a.arch) o.arch = true;
    return o;
  }
  function cleanCat(c) {
    if (!plain(c) || typeof c.id !== 'string' || !c.id) return null;
    var name = nameOf(c.name, 30); if (!name || (c.k !== 'spend' && c.k !== 'income')) return null;
    return { id: c.id, name: name, k: c.k };
  }
  /* one entry: {id, d:'2026-11-24', k:'spend'|'income'|'xfer'|'adj', a:amount (an adjustment may be negative), acct, to (xfer only), cat, n, ts} */
  function cleanTx(e) {
    if (!plain(e) || !KINDS[e.k] || !realDate(e.d)) return null;
    var a = Number(e.a); if (!isFinite(a)) return null; a = r2(a);
    if (e.k === 'adj') { if (a === 0 || Math.abs(a) > MAX) return null; } else if (!(a > 0) || a > MAX) return null;
    if (typeof e.acct !== 'string' || !e.acct) return null;
    var o = { id: typeof e.id === 'string' ? e.id : '', d: e.d, k: e.k, a: a, acct: e.acct, ts: isFinite(+e.ts) ? +e.ts : 0 };
    if (e.k === 'xfer') { if (typeof e.to !== 'string' || !e.to || e.to === e.acct) return null; o.to = e.to; }
    if ((e.k === 'spend' || e.k === 'income') && typeof e.cat === 'string' && e.cat) o.cat = e.cat;
    var n = nameOf(e.n, 140); if (n) o.n = n;
    return o;
  }
  function norm(s) {
    var o = def(); if (!plain(s)) return o;
    if (CUR[s.cur]) o.cur = s.cur;
    o.setup = !!s.setup; o.hide = !!s.hide; o.seq = isFinite(+s.seq) && +s.seq > 0 ? Math.floor(+s.seq) : 0;
    var seen = {};
    if (Array.isArray(s.accts)) {
      var ac = [];
      s.accts.forEach(function (a) { var c = cleanAcct(a); if (c && !seen[c.id]) { seen[c.id] = 1; ac.push(c); } });
      if (ac.length) o.accts = ac;
    }
    if (Array.isArray(s.cats)) {
      var cs = [], sc = {};
      s.cats.forEach(function (c) { var x = cleanCat(c); if (x && !sc[x.id]) { sc[x.id] = 1; cs.push(x); } });
      if (cs.some(function (c) { return c.k === 'spend'; }) && cs.some(function (c) { return c.k === 'income'; })) o.cats = cs;
    }
    seen = {};
    if (Array.isArray(s.tx)) {
      s.tx.forEach(function (e, i) {
        var t = cleanTx(e); if (!t) return;
        if (!t.id || seen[t.id]) t.id = 't' + (i + 1) + 'x' + Math.floor(Math.random() * 1e6).toString(36);
        seen[t.id] = 1; o.tx.push(t);
      });
    }
    if (plain(s.budget)) {
      var bt = Number(s.budget.total); o.budget.total = isFinite(bt) && bt > 0 && bt <= MAX ? r2(bt) : 0;
      if (plain(s.budget.cats)) for (var id in s.budget.cats) { var bv = Number(s.budget.cats[id]); if (isFinite(bv) && bv > 0 && bv <= MAX) o.budget.cats[id] = r2(bv); }
    }
    if (plain(s.last)) {
      ['spend', 'income', 'invest', 'move'].forEach(function (k) {
        if (plain(s.last[k])) { var l = {}; for (var f in s.last[k]) if (typeof s.last[k][f] === 'string') l[f] = s.last[k][f]; o.last[k] = l; }
      });
    }
    if (plain(s.rem)) { o.rem.on = !!s.rem.on; if (/^([01]\d|2[0-3]):[0-5]\d$/.test(s.rem.t)) o.rem.t = s.rem.t; }
    return o;
  }
  function load() { var s = T.rd(KEY); C = norm(s); if (!s) save(); return C; }
  function save() { T.wr(KEY, C); }
  function get() { return C || load(); }
  function reset() { T.erase(KEY); C = null; return load(); }
  function nid(p) {
    var c = get(), id;
    do { c.seq = (c.seq || 0) + 1; id = p + c.seq.toString(36); } while (acctOf(id) || catOf(id) || txOf(id));
    return id;
  }

  /* ---------- accounts ---------- */
  function acctOf(id) { var a = get().accts; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function acctName(id) { var a = acctOf(id); return a ? a.name : 'Deleted account'; }
  function accts(opt) { return get().accts.filter(function (a) { return !(opt && opt.live && a.arch); }); }
  function uses(id) { var n = 0; get().tx.forEach(function (t) { if (t.acct === id || t.to === id) n++; }); return n; }
  function addAcct(o) {
    o = o || {};
    var name = nameOf(o.name, 30); if (!name) return null;
    var open = Number(o.open); if (!isFinite(open) || Math.abs(open) > MAX) open = 0;
    var a = { id: nid('a'), name: name, type: TYPES[o.type] ? o.type : 'cash', open: r2(open) };
    get().accts.push(a); save(); return a;
  }
  function editAcct(id, p) {
    var a = acctOf(id); if (!a || !plain(p)) return null;
    if ('name' in p) { var n = nameOf(p.name, 30); if (!n) return null; a.name = n; }
    if ('type' in p && TYPES[p.type]) a.type = p.type;
    if ('open' in p) { var v = Number(p.open); if (isFinite(v) && Math.abs(v) <= MAX) a.open = r2(v); }
    if ('arch' in p) { if (p.arch) a.arch = true; else delete a.arch; }
    save(); return a;
  }
  /* an account with entries cannot be deleted (archive it), and the last one stays */
  function delAcct(id) {
    var c = get(), i = c.accts.indexOf(acctOf(id));
    if (i < 0 || uses(id) > 0 || c.accts.length < 2) return false;
    c.accts.splice(i, 1);
    ['spend', 'income', 'invest', 'move'].forEach(function (k) { var l = c.last[k]; if (l) for (var f in l) if (l[f] === id) delete l[f]; });
    save(); return true;
  }

  /* ---------- entries ---------- */
  function txOf(id) { var a = get().tx; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function kindOf(t) {
    if (t.k !== 'xfer') return t.k;
    var f = acctOf(t.acct), o = acctOf(t.to), fi = !!f && f.type === 'invest', ti = !!o && o.type === 'invest';
    return ti && !fi ? 'invest' : fi && !ti ? 'cashout' : 'move';
  }
  function remember(t) {
    var l = get().last, k = kindOf(t);
    if (k === 'spend' || k === 'income') l[k] = { acct: t.acct, cat: t.cat || '' };
    else if (k === 'invest') l.invest = { from: t.acct, to: t.to };
    else if (k === 'move') l.move = { from: t.acct, to: t.to };
  }
  function add(e) {
    var t = cleanTx(e); if (!t || !acctOf(t.acct) || (t.to && !acctOf(t.to))) return null;
    t.id = nid('t'); if (!t.ts) t.ts = Date.now();
    get().tx.push(t); remember(t); save(); return t;
  }
  function update(id, p) {
    var t = txOf(id); if (!t || !plain(p)) return null;
    var m = {}; for (var f in t) m[f] = t[f]; for (var q in p) m[q] = p[q];
    if (m.k !== 'xfer') delete m.to;
    if (m.k !== 'spend' && m.k !== 'income') delete m.cat;
    if ('n' in p && !nameOf(p.n, 140)) delete m.n;
    var c = cleanTx(m); if (!c || !acctOf(c.acct) || (c.to && !acctOf(c.to))) return null;
    c.id = t.id; c.ts = t.ts;
    var i = get().tx.indexOf(t); get().tx[i] = c; remember(c); save(); return c;
  }
  function remove(id) { var t = txOf(id); if (!t) return null; var i = get().tx.indexOf(t); get().tx.splice(i, 1); save(); return { t: t, i: i }; }
  function restore(r) {
    if (!r || !r.t || txOf(r.t.id)) return null;
    var a = get().tx; a.splice(Math.min(Math.max(0, r.i), a.length), 0, r.t); save(); return r.t;
  }
  function sorted(list) {
    return list.map(function (t, i) { return { t: t, i: i }; }).sort(function (x, y) {
      return x.t.d < y.t.d ? 1 : x.t.d > y.t.d ? -1 : (y.t.ts - x.t.ts) || (y.i - x.i);
    }).map(function (x) { return x.t; });
  }
  /* one balance for each account. upTo = a day key counts only entries up to that day; null counts everything. */
  function balances(upTo) {
    var c = Object.create(null);
    get().accts.forEach(function (a) { c[a.id] = cents(a.open); });
    get().tx.forEach(function (t) {
      if (upTo && t.d > upTo) return;
      var v = cents(t.a);
      if (t.k === 'spend') { if (t.acct in c) c[t.acct] -= v; }
      else if (t.k === 'income' || t.k === 'adj') { if (t.acct in c) c[t.acct] += v; }
      else { if (t.acct in c) c[t.acct] -= v; if (t.to in c) c[t.to] += v; }
    });
    var o = {}; for (var k in c) o[k] = c[k] / 100; return o;
  }
  /* what you have: money to use (cash, bank, e-wallet, what you owe on a card counts as minus) and money invested */
  function have(upTo) {
    var b = balances(upTo), use = 0, keep = 0;
    get().accts.forEach(function (a) { var v = cents(b[a.id]); if (a.type === 'invest') keep += v; else use += v; });
    return { use: use / 100, keep: keep / 100, total: (use + keep) / 100, by: b };
  }
  /* A balance update records the difference as an entry, so the history still adds up. Returns null when nothing changed. */
  function setBalance(id, value, d) {
    var a = acctOf(id), v = Number(value); if (!a || !isFinite(v) || Math.abs(v) > MAX) return null;
    var diff = r2(v - balances()[id]); if (diff === 0) return null;
    return add({ k: 'adj', a: diff, acct: id, d: realDate(d) ? d : today(), n: a.type === 'invest' ? 'Value update' : 'Balance update' });
  }

  /* ---------- categories ---------- */
  function catOf(id) { var a = get().cats; for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function catName(id) { var c = id ? catOf(id) : null; return c ? c.name : 'Other'; }
  function cats(kind) { return get().cats.filter(function (c) { return c.k === kind; }); }
  function addCat(kind, name) {
    name = nameOf(name, 30); if (!name || (kind !== 'spend' && kind !== 'income')) return null;
    var low = name.toLowerCase(), have0 = cats(kind).filter(function (c) { return c.name.toLowerCase() === low; })[0];
    if (have0) return have0;
    var c = { id: nid('c'), name: name, k: kind }; get().cats.push(c); save(); return c;
  }
  function renameCat(id, name) { var c = catOf(id); name = nameOf(name, 30); if (!c || !name) return null; c.name = name; save(); return c; }
  /* the entries of a deleted category become "Other"; one category of each kind always stays */
  function delCat(id) {
    var c = catOf(id), b = get();
    if (!c || cats(c.k).length < 2) return false;
    b.cats.splice(b.cats.indexOf(c), 1);
    b.tx.forEach(function (t) { if (t.cat === id) delete t.cat; });
    delete b.budget.cats[id];
    ['spend', 'income'].forEach(function (k) { if (b.last[k] && b.last[k].cat === id) b.last[k].cat = ''; });
    save(); return true;
  }

  /* ---------- budget (spending per month) ---------- */
  function setBudget(total, byCat) {
    var b = { total: 0, cats: {} }, t = Number(total);
    if (isFinite(t) && t > 0 && t <= MAX) b.total = r2(t);
    if (plain(byCat)) for (var id in byCat) { var c = catOf(id), v = Number(byCat[id]); if (c && c.k === 'spend' && isFinite(v) && v > 0 && v <= MAX) b.cats[id] = r2(v); }
    get().budget = b; save(); return b;
  }
  /* the whole-month budget: the one you typed, or else the categories added together */
  function budget() {
    var b = get().budget, s = 0, any = false;
    for (var id in b.cats) { s += cents(b.cats[id]); any = true; }
    return { total: b.total > 0 ? b.total : (any ? s / 100 : 0), set: b.total > 0, cats: b.cats };
  }

  /* ---------- settings ---------- */
  function setCur(code) { if (!CUR[code]) return false; get().cur = code; save(); return true; }
  function setFlag(k, v) { if (k === 'hide' || k === 'setup') { get()[k] = !!v; save(); return true; } return false; }
  function setRem(on, t) { var r = get().rem; r.on = !!on; if (/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) r.t = t; save(); return r; }

  /* ---------- the numbers for a month ---------- */
  /* spent, income, money moved into investments ("in") and back out ("out"), what is left of the income, value changes of investments (gain),
     other balance updates (fix), spending by category and by day */
  function month(ym) {
    var a = ym + '-01', b = ym + '-31', sp = 0, inc = 0, inn = 0, out = 0, gain = 0, fix = 0, n = 0, bc = Object.create(null), cn = Object.create(null), bd = {}, ic = Object.create(null);
    get().tx.forEach(function (t) {
      if (t.d < a || t.d > b) return;
      n++;
      var v = cents(t.a), k = kindOf(t);
      if (k === 'spend') {
        sp += v; var key = t.cat && catOf(t.cat) ? t.cat : ''; bc[key] = (bc[key] || 0) + v; cn[key] = (cn[key] || 0) + 1; bd[t.d] = (bd[t.d] || 0) + v;
      } else if (k === 'income') { inc += v; var ik = t.cat && catOf(t.cat) ? t.cat : ''; ic[ik] = (ic[ik] || 0) + v; }
      else if (k === 'invest') inn += v;
      else if (k === 'cashout') out += v;
      else if (k === 'adj') { var ac = acctOf(t.acct); if (ac && ac.type === 'invest') gain += v; else fix += v; }
    });
    /* an entry with no category, or one whose category is gone, counts under the "Other" spending category when there is one */
    if (bc[''] && catOf('s_other')) { bc.s_other = (bc.s_other || 0) + bc['']; cn.s_other = (cn.s_other || 0) + cn['']; delete bc['']; delete cn['']; }
    var rows = [], bud = get().budget.cats;
    for (var id in bc) rows.push({ id: id, name: catName(id), amt: bc[id] / 100, n: cn[id], bud: bud[id] || 0, pct: sp ? Math.round(bc[id] / sp * 100) : 0 });
    rows.sort(function (x, y) { return y.amt - x.amt || (x.name < y.name ? -1 : 1); });
    var days = {}, big = null;
    for (var d in bd) { days[d] = bd[d] / 100; if (!big || bd[d] > big.amt * 100) big = { d: d, amt: bd[d] / 100 }; }
    return { ym: ym, n: n, spent: sp / 100, income: inc / 100, inn: inn / 100, out: out / 100, net: (inn - out) / 100, gain: gain / 100, fix: fix / 100,
      left: (inc - sp - inn + out) / 100, cats: rows, days: days, big: big };
  }
  /* spent, income and invested for n months ending with ym, oldest first */
  function series(ym, n) {
    var a = [];
    for (var i = n - 1; i >= 0; i--) { var m = addMonths(ym, -i), s = month(m); a.push({ ym: m, spent: s.spent, income: s.income, inn: s.net }); }
    return a;
  }
  /* how the month is going: average per day, where it ends at this pace, and last month up to the same day */
  function pace(ym) {
    var now = today(), isNow = ymOf(now) === ym, dim = daysIn(ym), el = isNow ? +now.slice(8) : dim, s = month(ym), prev = addMonths(ym, -1), cut = prev + '-' + T.p2(Math.min(el, daysIn(prev))), ps = 0, pa = 0;
    get().tx.forEach(function (t) { if (t.k === 'spend' && t.d >= prev + '-01' && t.d <= lastKey(prev)) { pa += cents(t.a); if (t.d <= cut) ps += cents(t.a); } });
    var bud = budget().total, left = el < dim || !isNow ? dim - el + (isNow ? 1 : 0) : 1;
    return { now: isNow, dim: dim, el: el, avg: r2(s.spent / el), proj: isNow ? r2(s.spent / el * dim) : s.spent, prevSame: ps / 100, prevAll: pa / 100,
      daysLeft: isNow ? dim - el + 1 : 0, perDay: isNow && bud > s.spent ? r2((bud - s.spent) / (dim - el + 1)) : 0 };
  }

  /* ---------- lists ---------- */
  /* f: {ym, kind:'all'|'spend'|'income'|'invest'|'move', cat, acct, q}. A search (q) looks through every month; otherwise only ym. */
  function list(f) {
    f = f || {};
    var q = nameOf(f.q, 60).toLowerCase(), a = f.ym ? f.ym + '-01' : '', b = f.ym ? f.ym + '-31' : '';
    var out = get().tx.filter(function (t) {
      if (!q && f.ym && (t.d < a || t.d > b)) return false;
      var k = kindOf(t);
      if (f.kind && f.kind !== 'all') {
        if (f.kind === 'invest' ? (k !== 'invest' && k !== 'cashout') : k !== f.kind) return false;
      }
      if (f.cat) { var ck = t.cat && catOf(t.cat) ? t.cat : (catOf('s_other') ? 's_other' : ''); if (!(t.k === 'spend' || t.k === 'income') || ck !== f.cat) return false; }
      if (f.acct && t.acct !== f.acct && t.to !== f.acct) return false;
      if (q) {
        var hay = [t.n || '', t.cat || t.k === 'spend' || t.k === 'income' ? catName(t.cat) : '', acctName(t.acct), t.to ? acctName(t.to) : '', KLABEL[k], String(t.a)].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    return sorted(out);
  }
  /* entries grouped by day, newest first: [{d, items, spent, income}] */
  function byDay(entries) {
    var g = [], at = null;
    entries.forEach(function (t) {
      if (!at || at.d !== t.d) { at = { d: t.d, items: [], sp: 0, inc: 0 }; g.push(at); }
      at.items.push(t);
      if (t.k === 'spend') at.sp += cents(t.a); else if (t.k === 'income') at.inc += cents(t.a);
    });
    return g.map(function (x) { return { d: x.d, items: x.items, spent: x.sp / 100, income: x.inc / 100 }; });
  }
  function total(entries, kind) { var s = 0; entries.forEach(function (t) { if (kindOf(t) === kind) s += cents(t.a); }); return s / 100; }

  /* ---------- export ---------- */
  function cell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csv(entries) {
    var rows = [['Date', 'Type', 'Amount', 'Account', 'To account', 'Category', 'Note']];
    sorted(entries).reverse().forEach(function (t) {
      rows.push([t.d, KLABEL[kindOf(t)], t.a, acctName(t.acct), t.to ? acctName(t.to) : '', t.k === 'spend' || t.k === 'income' ? catName(t.cat) : '', t.n || '']);
    });
    return rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n';
  }

  g.CASH = {
    KEY: KEY, MAX: MAX, CUR: CUR, TYPES: TYPES, TYPE_ORDER: TYPE_ORDER, KLABEL: KLABEL,
    load: load, save: save, get: get, reset: reset, norm: norm,
    cur: cur, fmt: fmt, num: num, compact: compact, parse: parse, input: input, approx: approx, r2: r2,
    today: today, ym: ymOf, daysIn: daysIn, lastKey: lastKey, addMonths: addMonths, monthName: monthName, dayLabel: dayLabel, realDate: realDate,
    acctOf: acctOf, acctName: acctName, accts: accts, uses: uses, addAcct: addAcct, editAcct: editAcct, delAcct: delAcct,
    txOf: txOf, kindOf: kindOf, add: add, update: update, remove: remove, restore: restore, balances: balances, have: have, setBalance: setBalance,
    catOf: catOf, catName: catName, cats: cats, addCat: addCat, renameCat: renameCat, delCat: delCat,
    setBudget: setBudget, budget: budget, setCur: setCur, setFlag: setFlag, setRem: setRem,
    month: month, series: series, pace: pace, list: list, byDay: byDay, total: total, csv: csv
  };
})(window);
