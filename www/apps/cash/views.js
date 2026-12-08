/* Cash screens: Month, Entries, Accounts and Settings, plus the account and budget sheets. Needs TS, CASH, CU (ui.js) and CEntry (entry.js). */
(function (g) {
  'use strict';
  var T = g.TS, K = g.CASH, U = g.CU, CE = g.CEntry, esc = T.esc, V = {}, $ = U.$, money = U.money;
  var S = { tab: 'month', ym: '', kind: 'all', cat: '', acct: '', q: '', lim: 200, open: {}, erase: 0 };
  var TABS = [['month', 'Month'], ['list', 'Entries'], ['accts', 'Accounts'], ['more', 'Settings']];
  var plural = function (n, a, b) { return n + ' ' + (n === 1 ? a : b); };
  var timers = {};

  /* ---------- parts used by several screens ---------- */
  function head() {
    var hide = K.get().hide;
    return '<div class="top"><h1>Cash</h1><button type="button" class="ic" data-act="eye" aria-label="' + (hide ? 'Show amounts' : 'Hide amounts') + '" aria-pressed="' + hide + '">' + U.icon(hide ? 'eyeoff' : 'eye') + '</button></div>'
      + '<div class="tabs" role="tablist">' + TABS.map(function (t) {
        return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '" class="' + (S.tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>';
      }).join('') + '</div>';
  }
  function monthBar() {
    var isNow = S.ym === K.ym(K.today());
    return '<div class="mon"><button type="button" class="nv" data-act="prev" aria-label="Previous month">' + U.icon('left') + '</button><b>' + esc(K.monthName(S.ym)) + '</b>'
      + '<button type="button" class="nv" data-act="next" aria-label="Next month"' + (isNow ? ' disabled' : '') + '>' + U.icon('right') + '</button></div>'
      + (isNow ? '' : '<button type="button" class="chip back" data-act="now">Back to this month</button>');
  }
  function line(label, val, sub) {
    return '<div class="line"><span>' + label + '</span><b class="tn">' + esc(val) + '</b></div>' + (sub ? '<p class="sub2">' + sub + '</p>' : '');
  }
  function dayText(k) { return K.dayLabel(k) + (k.slice(0, 4) !== K.today().slice(0, 4) ? ' ' + k.slice(0, 4) : ''); }
  function needSetup() { var c = K.get(); return !c.setup && c.tx.length === 0 && K.have().total === 0; }
  function setupCard() {
    var h = '<section class="card"><div class="ch"><h2>Start here</h2></div><p class="dim sm" style="margin:-6px 0 6px">How much do you have in each place right now? You can change it later.</p>';
    K.accts({ live: true }).forEach(function (a) {
      h += '<label class="sf"><span class="av">' + U.icon(a.type) + '</span><span class="tx"><b>' + esc(a.name) + '</b></span><input class="in amt-in" data-sa="' + esc(a.id) + '" placeholder="0" aria-label="' + esc(a.name) + ' now"></label>';
    });
    return h + '<div class="acts"><button type="button" class="btn ghost" data-act="skipsetup">Skip</button><button type="button" class="btn" data-act="savesetup">Save</button></div></section>';
  }

  /* ---------- Month ---------- */
  function monthsChart(ym) {
    var ser = K.series(ym, 6), mx = 1;
    ser.forEach(function (s) { if (s.spent > mx) mx = s.spent; });
    return '<div class="ms">' + ser.map(function (s) {
      var h = s.spent > 0 ? Math.max(4, Math.round(s.spent / mx * 100)) : 0;
      return '<button type="button" class="mc' + (s.ym === ym ? ' now' : '') + '" data-act="goto" data-v="' + s.ym + '" aria-label="' + esc(K.monthName(s.ym) + ', spent ' + K.fmt(s.spent)) + '"><em>' + esc(s.spent > 0 ? U.short(s.spent) : '') + '</em><span class="mt"><i style="height:' + h + '%"></i></span><span>' + K.monthName(s.ym, true) + '</span></button>';
    }).join('') + '</div>';
  }
  function daysChart(st, ym, isNow) {
    var dim = K.daysIn(ym), tdy = K.today(), mx = 0, cells = '', i, k, v;
    for (var d in st.days) if (st.days[d] > mx) mx = st.days[d];
    for (i = 1; i <= dim; i++) {
      k = ym + '-' + T.p2(i); v = st.days[k] || 0;
      cells += '<i class="' + (k === tdy ? 't' : (isNow && k > tdy) ? 'z' : '') + '" style="height:' + (v && mx ? Math.max(6, Math.round(v / mx * 100)) : 3) + '%"></i>';
    }
    return '<div class="dy" aria-hidden="true">' + cells + '</div><div class="dl"><span>1</span><span>' + Math.ceil(dim / 2) + '</span><span>' + dim + '</span></div>';
  }
  function vMonth() {
    var ym = S.ym, isNow = ym === K.ym(K.today()), st = K.month(ym), hv = K.have(isNow ? null : K.lastKey(ym)), P = K.pace(ym), B = K.budget(), h = monthBar();
    if (needSetup()) h += setupCard();
    h += '<section class="card hero"><div class="ch"><h2>' + (isNow ? 'You have now' : 'You had on ' + esc(K.dayLabel(K.lastKey(ym)))) + '</h2><button type="button" class="lk" data-act="tab" data-v="accts">Accounts</button></div>'
      + '<div class="big tn">' + esc(money(hv.total)) + '</div>'
      + '<div class="split"><div><span>Ready to use</span><b>' + esc(money(hv.use)) + '</b></div><div><span>Invested</span><b>' + esc(money(hv.keep)) + '</b></div></div></section>';
    /* spent this month */
    h += '<section class="card"><div class="ch"><h2>Spent in ' + esc(K.monthName(ym, true)) + '</h2><button type="button" class="lk" data-act="budget">' + (B.total > 0 ? 'Budget' : 'Set a budget') + '</button></div><div class="big tn">' + esc(money(st.spent)) + '</div>';
    if (B.total > 0) {
      var over = st.spent > B.total, pct = Math.min(100, Math.round(st.spent / B.total * 100));
      h += '<div class="bar bud' + (over ? ' over' : '') + '" role="img" aria-label="' + pct + ' percent of the budget"><b style="width:' + pct + '%"></b></div>'
        + '<p class="sub">' + (over ? '<b>Over budget by ' + esc(money(st.spent - B.total)) + '</b> (budget ' + esc(money(B.total)) + ')' : esc(money(B.total - st.spent)) + ' left of ' + esc(money(B.total))) + '</p>';
      if (isNow && P.perDay > 0) h += '<p class="sub">About ' + esc(money(K.approx(P.perDay))) + ' a day for the next ' + plural(P.daysLeft, 'day', 'days') + '.</p>';
    }
    h += '<div class="rows">';
    if (isNow) h += line('Today', money(st.days[K.today()] || 0));
    h += line('Income', money(st.income, { plus: true }));
    h += line('Invested', money(st.net), st.out > 0 ? 'Put in ' + esc(money(st.inn)) + ', took out ' + esc(money(st.out)) + '.' : '');
    if (st.gain) h += line('Value change', money(st.gain, { plus: true }), 'From updates to what your investments are worth.');
    if (st.income > 0) h += line('Left from income', money(st.left), 'Income minus what you spent and invested.');
    h += '</div></section>';
    /* where it went */
    if (st.cats.length) {
      h += '<section class="card"><div class="ch"><h2>Where it went</h2><span class="tag">' + plural(st.cats.length, 'category', 'categories') + '</span></div>';
      st.cats.forEach(function (c) {
        var ov = c.bud > 0 && c.amt > c.bud, w = c.bud > 0 ? Math.min(100, Math.round(c.amt / c.bud * 100)) : c.pct;
        h += '<button type="button" class="cr" data-act="cat" data-v="' + esc(c.id) + '"><span class="cr-t"><span>' + esc(c.name) + '</span><b class="tn">' + esc(money(c.amt)) + '</b></span>'
          + '<span class="bar' + (ov ? ' over' : '') + '"><b style="width:' + w + '%"></b></span>'
          + '<span class="cr-s">' + (c.pct < 1 ? '<1' : c.pct) + '% \u00b7 ' + plural(c.n, 'entry', 'entries') + (c.bud > 0 ? ' \u00b7 ' + (ov ? '<b>over by ' + esc(money(c.amt - c.bud)) + '</b>' : esc(money(c.bud - c.amt)) + ' left of ' + esc(money(c.bud))) : '') + '</span></button>';
      });
      h += '</section>';
    }
    /* the last six months, and the days of this one */
    h += '<section class="card"><div class="ch"><h2>Last 6 months</h2><span class="tag">spent</span></div>' + monthsChart(ym) + '</section>';
    if (st.spent > 0) {
      h += '<section class="card"><div class="ch"><h2>Day by day</h2><span class="tag">about ' + esc(money(K.approx(P.avg))) + ' a day</span></div>' + daysChart(st, ym, isNow);
      if (st.big) h += '<p class="sub">Biggest day: ' + esc(K.dayLabel(st.big.d)) + ', ' + esc(money(st.big.amt)) + '.</p>';
      var ins = [];
      if (isNow && P.el >= 3) ins.push('At this pace you will spend about <b>' + esc(money(K.approx(P.proj))) + '</b> this month.');
      if (isNow && P.prevSame > 0) {
        var dp = Math.round((st.spent - P.prevSame) / P.prevSame * 100);
        ins.push('By day ' + P.el + ' last month you had spent ' + esc(money(P.prevSame)) + '. This month is ' + (dp === 0 ? 'about the same' : Math.abs(dp) + '% ' + (dp < 0 ? 'less' : 'more')) + '.');
      } else if (!isNow && P.prevAll > 0) {
        var dq = Math.round((st.spent - P.prevAll) / P.prevAll * 100);
        ins.push('The month before you spent ' + esc(money(P.prevAll)) + '. This month is ' + (dq === 0 ? 'about the same' : Math.abs(dq) + '% ' + (dq < 0 ? 'less' : 'more')) + '.');
      }
      ins.forEach(function (x) { h += '<p class="sub">' + x + '</p>'; });
      h += '</section>';
    }
    if (!st.n && !needSetup()) h += '<section class="card"><p class="empty">Nothing logged in ' + esc(K.monthName(ym)) + ' yet. Tap <b>Add</b> when you spend or earn something.</p></section>';
    return h;
  }

  /* ---------- Entries ---------- */
  function entryRow(t) {
    var k = K.kindOf(t), title, sub, am, av, cls = '';
    if (k === 'spend' || k === 'income') {
      title = K.catName(t.cat); sub = [t.n, K.acctName(t.acct)].filter(Boolean).join(' \u00b7 ');
      am = k === 'spend' ? money(-t.a) : money(t.a, { plus: true }); av = esc(title.charAt(0).toUpperCase()); cls = k === 'income' ? ' pos' : '';
    } else if (k === 'adj') {
      title = t.n || 'Balance update'; sub = K.acctName(t.acct); am = money(t.a, { plus: true }); av = U.icon('adj', 18); cls = ' mv';
    } else {
      title = K.KLABEL[k]; sub = K.acctName(t.acct) + ' \u2192 ' + K.acctName(t.to) + (t.n ? ' \u00b7 ' + t.n : ''); am = money(t.a); av = U.icon(k === 'move' ? 'swap' : 'invest', 18); cls = ' mv';
    }
    return '<button type="button" class="en" data-act="edit" data-v="' + esc(t.id) + '"><span class="av">' + av + '</span><span class="tx"><b>' + esc(title) + '</b><i>' + esc(sub) + '</i></span><span class="am' + cls + '">' + esc(am) + '</span></button>';
  }
  function filterChips() {
    var h = '';
    if (S.cat) h += '<button type="button" class="chip fl" data-act="clr" data-v="cat">' + esc(K.catName(S.cat)) + ' ' + U.icon('close', 12) + '</button>';
    if (S.acct) h += '<button type="button" class="chip fl" data-act="clr" data-v="acct">' + esc(K.acctName(S.acct)) + ' ' + U.icon('close', 12) + '</button>';
    return h ? '<div class="flt">' + h + '</div>' : '';
  }
  function listHtml() {
    var q = S.q.trim(), rows = K.list({ ym: S.ym, kind: S.kind, cat: S.cat, acct: S.acct, q: q });
    if (!rows.length) {
      var on = q || S.cat || S.acct || S.kind !== 'all';
      return '<section class="card"><p class="empty">' + (q ? 'Nothing matches \u201c' + esc(q) + '\u201d.' : on ? 'Nothing here with these filters.' : 'No entries in ' + esc(K.monthName(S.ym)) + ' yet.') + '</p></section>';
    }
    var sp = K.total(rows, 'spend'), inc = K.total(rows, 'income'), inv = K.total(rows, 'invest'), parts = [plural(rows.length, 'entry', 'entries')];
    if (sp) parts.push('Spent ' + money(sp)); if (inc) parts.push('Income ' + money(inc)); if (inv) parts.push('Invested ' + money(inv));
    var h = '<p class="sum">' + esc(parts.join(' \u00b7 ')) + '</p>';
    K.byDay(rows.slice(0, S.lim)).forEach(function (d) {
      h += '<div class="dh"><span>' + esc(dayText(d.d)) + '</span><span class="tn">' + (d.spent ? esc(money(-d.spent)) : d.income ? esc(money(d.income, { plus: true })) : '') + '</span></div><section class="card flush">' + d.items.map(entryRow).join('') + '</section>';
    });
    if (rows.length > S.lim) h += '<button type="button" class="btn ghost wide" data-act="more">Show more</button>';
    return h;
  }
  function mbHtml() { return S.q.trim() ? '<p class="sum top0">Searching every month</p>' : monthBar(); }
  function vList() {
    var kinds = [['all', 'All'], ['spend', 'Spent'], ['income', 'Income'], ['invest', 'Invest'], ['move', 'Move']];
    return '<div id="mb">' + mbHtml() + '</div>'
      + '<div class="seg full" role="group" aria-label="Show">' + kinds.map(function (x) { return '<button type="button" data-act="kind" data-v="' + x[0] + '" class="' + (S.kind === x[0] ? 'on' : '') + '" aria-pressed="' + (S.kind === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>'
      + '<label class="srch">' + U.icon('search', 18) + '<input id="q" type="search" placeholder="Search every month" value="' + esc(S.q) + '" autocomplete="off" enterkeyhint="search" aria-label="Search entries"></label>'
      + filterChips() + '<div id="list">' + listHtml() + '</div>';
  }

  /* ---------- Accounts ---------- */
  function acctGroup(title, list, total, by) {
    if (!list.length) return '';
    var h = '<section class="card flush"><div class="ch gh"><h2>' + title + '</h2>' + (total == null ? '' : '<span class="tag">' + esc(money(total)) + '</span>') + '</div>';
    list.forEach(function (a) {
      var b = by[a.id], n = K.uses(a.id);
      h += '<button type="button" class="en" data-act="acct" data-v="' + esc(a.id) + '"><span class="av">' + U.icon(a.type, 18) + '</span><span class="tx"><b>' + esc(a.name) + '</b><i>' + esc(K.TYPES[a.type]) + (a.type === 'card' && b < 0 ? ' \u00b7 you owe' : '') + (n ? ' \u00b7 ' + plural(n, 'entry', 'entries') : '') + '</i></span><span class="am">' + esc(money(b)) + '</span></button>';
    });
    return h + '</section>';
  }
  function vAccts() {
    var hv = K.have(), ac = K.accts(), live = ac.filter(function (a) { return !a.arch; }), arch = ac.filter(function (a) { return a.arch; });
    return acctGroup('Ready to use', live.filter(function (a) { return a.type !== 'invest'; }), hv.use, hv.by)
      + acctGroup('Invested', live.filter(function (a) { return a.type === 'invest'; }), hv.keep, hv.by)
      + '<button type="button" class="btn ghost wide" data-act="addacct">Add an account</button>'
      + (arch.length ? '<div class="dh"><span>Archived</span></div>' + acctGroup('Hidden from the pickers', arch, null, hv.by) : '')
      + '<p class="note pad">Tap an account to rename it, change its starting amount, or update its balance. Money in a credit or Paylater account counts as minus until you pay it back.</p>';
  }

  /* ---------- Settings ---------- */
  function sw(on, act, label, sub) {
    return '<div class="swr"><div class="tx"><b>' + esc(label) + '</b>' + (sub ? '<i>' + sub + '</i>' : '') + '</div><button type="button" class="sw' + (on ? ' on' : '') + '" role="switch" aria-checked="' + on + '" aria-label="' + esc(label) + '" data-act="' + act + '"><i></i></button></div>';
  }
  function catEditor(kind, title) {
    var cs = K.cats(kind);
    return '<details class="card cats" data-d="' + kind + '"' + (S.open[kind] ? ' open' : '') + '><summary><span>' + title + '</span><span class="tag">' + cs.length + '</span></summary>'
      + cs.map(function (c) {
        return '<div class="cedit"><input class="in" data-cn="' + esc(c.id) + '" value="' + esc(c.name) + '" maxlength="30" aria-label="Category name"><button type="button" class="ic sm" data-act="catdel" data-v="' + esc(c.id) + '" aria-label="Delete ' + esc(c.name) + '"' + (cs.length < 2 ? ' disabled' : '') + '>' + U.icon('close', 16) + '</button></div>';
      }).join('')
      + '<div class="cedit"><input class="in" id="nc-' + kind + '" placeholder="New category" maxlength="30" aria-label="New category name"><button type="button" class="btn ghost addb" data-act="catadd" data-v="' + kind + '">Add</button></div></details>';
  }
  function vMore() {
    var c = K.get(), B = K.budget(), phone = U.remind.available(), h = '';
    h += '<section class="card"><div class="ch"><h2>Currency</h2></div><div class="chips">' + Object.keys(K.CUR).map(function (k) {
      return '<button type="button" class="c2' + (c.cur === k ? ' on' : '') + '" data-act="cur" data-v="' + k + '" aria-pressed="' + (c.cur === k) + '">' + esc(K.CUR[k].sym) + ' ' + k + '</button>';
    }).join('') + '</div><p class="note">This only changes the symbol and the way numbers look. Your amounts are not converted.</p></section>';
    h += '<section class="card">' + sw(c.hide, 'hidesw', 'Hide amounts', 'Shows dots instead of numbers, for when others can see your screen. The eye button at the top does the same.')
      + '<div class="rsep"></div>' + sw(c.rem.on, 'remsw', 'Daily reminder', phone ? 'A nudge to log what you spent today.' : 'Works in the Android app.')
      + (c.rem.on ? '<div class="rtime"><label for="rem-t">Remind me at</label><input type="time" id="rem-t" class="in dt" value="' + esc(c.rem.t) + '"></div>' : '') + '</section>';
    h += '<section class="card"><div class="ch"><h2>Monthly budget</h2></div><p class="dim sm" style="margin:-6px 0 10px">' + (B.total > 0 ? esc(money(B.total)) + ' a month' + (B.set ? '' : ' (the categories added together)') : 'No budget set.') + '</p><button type="button" class="btn ghost wide" data-act="budget">' + (B.total > 0 ? 'Change budget' : 'Set a budget') + '</button></section>';
    h += catEditor('spend', 'Spending categories') + catEditor('income', 'Income categories');
    h += '<section class="card"><div class="ch"><h2>Export</h2></div><p class="dim sm" style="margin:-6px 0 10px">A CSV file you can open in a spreadsheet.</p><div class="acts" style="margin-top:0"><button type="button" class="btn ghost" data-act="exp" data-v="month">' + esc(K.monthName(S.ym, true)) + '</button><button type="button" class="btn ghost" data-act="exp" data-v="all">Everything</button></div></section>';
    h += '<section class="card"><div class="ch"><h2>Your data</h2></div><p class="dim sm" style="margin:-6px 0 10px">Cash stays on this phone. It is part of the TS backup (Today, then Backup and tools), so back up now and then.</p><button type="button" class="btn ghost wide danger' + (S.erase ? ' warn' : '') + '" data-act="erase">' + (S.erase ? 'Tap again to erase everything' : 'Erase all Cash data') + '</button></section>';
    return h;
  }

  /* ---------- rendering ---------- */
  V.render = function () {
    var root = $('#v'); if (!root) return;
    var y = root.scrollTop;
    var body = S.tab === 'list' ? vList() : S.tab === 'accts' ? vAccts() : S.tab === 'more' ? vMore() : vMonth();
    root.innerHTML = head() + body;
    U.bindAmounts(root);
    root.scrollTop = y;
  };
  function renderList() { var l = $('#list'), m = $('#mb'); if (l) { l.innerHTML = listHtml(); if (m) m.innerHTML = mbHtml(); } else V.render(); }
  function setTab(t) {
    if (S.tab === t) return;
    S.tab = t; S.erase = 0; V.render(); var root = $('#v'); if (root) root.scrollTop = 0;
  }
  function go(tab, o) { for (var k in o) S[k] = o[k]; S.tab = tab; S.erase = 0; V.render(); $('#v').scrollTop = 0; }
  function changed() { V.render(); }
  CE.changed = changed;

  /* ---------- sheets: budget and accounts ---------- */
  function sheetHead(title) { return '<div class="sh-h"><h2>' + esc(title) + '</h2><button type="button" class="ic" data-x aria-label="Close">' + U.icon('close') + '</button></div>'; }
  function openBudget() {
    var b = K.get().budget, cs = K.cats('spend');
    var sh = U.sheet(sheetHead('Monthly budget') + '<div class="sh-b"><p class="dim sm">The most you want to spend in a month. Cash shows how much is left. Leave a field empty for no limit.</p>'
      + '<div class="lbl">Whole month</div><input class="in amt-in" id="b-total" placeholder="No limit" value="' + esc(K.input(b.total)) + '" aria-label="Whole month budget">'
      + '<div class="lbl">By category <span class="opt">optional</span></div>'
      + cs.map(function (c) { return '<label class="sf"><span class="tx"><b>' + esc(c.name) + '</b></span><input class="in amt-in" data-bc="' + esc(c.id) + '" placeholder="No limit" value="' + esc(K.input(b.cats[c.id] || 0)) + '" aria-label="' + esc(c.name) + ' budget"></label>'; }).join('')
      + '<p class="note">If you only fill in categories, the whole-month budget is their total.</p></div>'
      + '<div class="sh-f"><button type="button" class="btn ghost" data-do="clear">Clear</button><button type="button" class="btn go" data-do="save">Save</button></div>', { label: 'Monthly budget' });
    U.bindAmounts(sh);
    sh.addEventListener('click', function (e) {
      var d = e.target.closest('[data-do]'); if (!d) return;
      if (d.dataset.do === 'clear') { K.setBudget(0, {}); U.closeSheet(true); U.snack('Budget cleared'); changed(); return; }
      var by = {}; U.$$('[data-bc]', sh).forEach(function (i) { var v = U.amountValue(i); if (v > 0) by[i.dataset.bc] = v; });
      K.setBudget(U.amountValue($('#b-total', sh)), by); U.closeSheet(true); U.snack('Budget saved'); T.haptic(10); changed();
    });
  }
  function openAcct(id) {
    var a = id ? K.acctOf(id) : null; if (id && !a) return;
    var A = { name: a ? a.name : '', type: a ? a.type : 'bank', neg: a ? a.open < 0 : false, open: a ? Math.abs(a.open) : 0, mode: 'edit', armed: 0, bneg: false };
    var seg = function (neg, cls) { return '<div class="seg sm" role="group" aria-label="Have or owe"><button type="button" data-sg="0" class="' + (!neg ? 'on' : '') + '">Have</button><button type="button" data-sg="1" class="' + (neg ? 'on' : '') + '">Owe</button></div>'; };
    function grab(sh) {
      var n = $('#a-name', sh), o = $('#a-open', sh);
      if (n) A.name = n.value; if (o) A.open = U.amountValue(o);
      var s = U.$$('[data-sg]', sh).filter(function (b) { return b.classList.contains('on'); })[0];
      if (s && A.mode === 'edit') A.neg = s.dataset.sg === '1';
    }
    function draw() {
      var by = a ? K.balances()[id] : 0, h, sh;
      if (A.mode === 'bal') {
        h = sheetHead('Update balance') + '<div class="sh-b"><p class="dim">What is in <b>' + esc(a.name) + '</b> right now?</p><div class="sgrow">' + seg(A.bneg) + '<input class="in amt-in big" id="a-bal" placeholder="0" aria-label="Balance now" value="' + esc(K.input(Math.abs(by))) + '"></div><p class="note" id="a-diff"></p>'
          + '<p class="note">The difference is saved as an entry, so your history still adds up.</p></div><div class="sh-f"><button type="button" class="btn ghost" data-do="back">Back</button><button type="button" class="btn go" data-do="savebal">Save balance</button></div>';
      } else {
        h = sheetHead(a ? a.name : 'New account') + '<div class="sh-b"><div class="lbl">Name</div><input class="in" id="a-name" maxlength="30" value="' + esc(A.name) + '" placeholder="For example GoPay" autocomplete="off">'
          + '<div class="lbl">Type</div><div class="chips">' + K.TYPE_ORDER.map(function (t) { return '<button type="button" class="c2' + (A.type === t ? ' on' : '') + '" data-ty="' + t + '" aria-pressed="' + (A.type === t) + '">' + esc(K.TYPES[t]) + '</button>'; }).join('') + '</div>'
          + '<div class="lbl">Starting amount</div><div class="sgrow">' + seg(A.neg) + '<input class="in amt-in" id="a-open" placeholder="0" aria-label="Starting amount" value="' + esc(K.input(A.open)) + '"></div>'
          + '<p class="note">What was in it when you started with Cash. Your entries are added on top.</p>'
          + (a ? '<div class="line"><span>Balance now</span><b class="tn">' + esc(money(by)) + '</b></div><div class="acts"><button type="button" class="btn ghost sm" data-do="bal">Update balance</button><button type="button" class="btn ghost sm" data-do="see">See entries</button></div>'
            + '<div class="acts"><button type="button" class="btn ghost sm" data-do="arch">' + (a.arch ? 'Restore' : 'Archive') + '</button><button type="button" class="btn ghost sm" data-do="del">Delete</button></div>' : '')
          + '</div><div class="sh-f"><button type="button" class="btn go" data-do="save">' + (a ? 'Save' : 'Add account') + '</button></div>';
      }
      sh = U.sheet(h, { label: a ? a.name : 'New account' });
      U.bindAmounts(sh);
      if (A.mode === 'bal') {
        var inp = $('#a-bal', sh), upd = function () { var v = (A.bneg ? -1 : 1) * U.amountValue(inp), d = K.r2(v - by); $('#a-diff', sh).textContent = d === 0 ? 'No change.' : 'Change: ' + K.fmt(d, { plus: true }); };
        inp.addEventListener('input', upd); upd();
      }
      sh.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b || !sh.contains(b)) return;
        var d = b.dataset;
        if (d.ty) { grab(sh); A.type = d.ty; U.$$('[data-ty]', sh).forEach(function (x) { var on = x.dataset.ty === A.type; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); return; }
        if (d.sg != null) { U.$$('[data-sg]', sh).forEach(function (x) { x.classList.toggle('on', x === b); }); if (A.mode === 'bal') { A.bneg = d.sg === '1'; var i2 = $('#a-bal', sh); if (i2) i2.dispatchEvent(new Event('input')); } return; }
        if (d.do === 'bal') { grab(sh); A.mode = 'bal'; A.bneg = by < 0; draw(); }
        else if (d.do === 'back') { A.mode = 'edit'; draw(); }
        else if (d.do === 'savebal') {
          var v = (A.bneg ? -1 : 1) * U.amountValue($('#a-bal', sh)), t = K.setBalance(id, v, K.today());
          U.closeSheet(true);
          if (t) { U.snack('Balance updated \u00b7 ' + money(t.a, { plus: true }), 'Undo', function () { K.remove(t.id); changed(); }); T.haptic(10); } else U.snack('Nothing changed');
          changed();
        }
        else if (d.do === 'save') {
          grab(sh); var name = A.name.trim(), open = (A.neg ? -1 : 1) * A.open;
          if (!name) { U.shake($('#a-name', sh)); T.toast('Give the account a name.'); return; }
          if (a) K.editAcct(id, { name: name, type: A.type, open: open }); else K.addAcct({ name: name, type: A.type, open: open });
          U.closeSheet(true); T.haptic(10); U.snack(a ? 'Account saved' : 'Account added'); changed();
        }
        else if (d.do === 'see') { U.closeSheet(true); go('list', { acct: id, cat: '', kind: 'all', q: '', lim: 200 }); }
        else if (d.do === 'arch') { K.editAcct(id, { arch: !a.arch }); U.closeSheet(true); U.snack(a.arch ? 'Account restored' : 'Account archived. Its money still counts.'); changed(); }
        else if (d.do === 'del') {
          if (K.uses(id)) { T.toast('This account has entries. Archive it instead.'); return; }
          if (!A.armed) { A.armed = 1; b.textContent = 'Tap again to delete'; b.classList.add('warn'); setTimeout(function () { A.armed = 0; if (b.isConnected) { b.textContent = 'Delete'; b.classList.remove('warn'); } }, 3500); return; }
          if (K.delAcct(id)) { U.closeSheet(true); U.snack('Account deleted'); changed(); } else T.toast('Keep at least one account.');
        }
      });
      sh.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'a-name') { e.preventDefault(); var s = $('[data-do=save]', sh); if (s) s.click(); } });
    }
    draw();
  }

  /* ---------- export ---------- */
  function exportCsv(all) {
    var rows = all ? K.list({}) : K.list({ ym: S.ym });
    if (!rows.length) { T.toast(all ? 'Nothing to export yet.' : 'Nothing to export for this month.'); return; }
    var text = K.csv(rows), name = 'cash-' + (all ? 'all' : S.ym) + '.csv', FS = T.plug('Filesystem'), SH = T.plug('Share');
    if (FS && SH) {
      FS.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' })
        .then(function (r) { return SH.share({ title: 'Cash entries', text: 'Cash entries', url: r.uri, dialogTitle: 'Save your Cash entries' }); })
        .catch(function () { T.toast('Could not export the file.'); });
    } else {
      try { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); T.toast('Exported ' + plural(rows.length, 'entry', 'entries') + '.'); }
      catch (e) { T.toast('Could not export the file.'); }
    }
  }

  /* ---------- events ---------- */
  function onClick(e) {
    var b = e.target.closest ? e.target.closest('[data-act],[data-tab]') : null; if (!b) return;
    var act = b.dataset.act, v = b.dataset.v;
    if (b.dataset.tab) { setTab(b.dataset.tab); return; }
    switch (act) {
      case 'eye': case 'hidesw': K.setFlag('hide', !K.get().hide); V.render(); break;
      case 'tab': setTab(v); break;
      case 'prev': S.ym = K.addMonths(S.ym, -1); V.render(); break;
      case 'next': if (S.ym < K.ym(K.today())) { S.ym = K.addMonths(S.ym, 1); V.render(); } break;
      case 'now': S.ym = K.ym(K.today()); V.render(); break;
      case 'goto': S.ym = v; if (S.tab !== 'month') S.tab = 'month'; V.render(); break;
      case 'cat': go('list', { cat: v, acct: '', kind: 'all', q: '', lim: 200 }); break;
      case 'budget': openBudget(); break;
      case 'savesetup':
        U.$$('[data-sa]').forEach(function (i) { var n = U.amountValue(i); if (n > 0) K.editAcct(i.dataset.sa, { open: n }); });
        K.setFlag('setup', true); T.haptic(10); U.snack('Saved. Now log what you spend with Add.'); V.render(); break;
      case 'skipsetup': K.setFlag('setup', true); V.render(); break;
      case 'edit': CE.open({ id: v }); break;
      case 'kind': S.kind = v; S.lim = 200; V.render(); break;
      case 'clr': S[v] = ''; V.render(); break;
      case 'more': S.lim += 200; renderList(); break;
      case 'acct': openAcct(v); break;
      case 'addacct': openAcct(''); break;
      case 'cur': K.setCur(v); V.render(); break;
      case 'remsw': toggleRemind(); break;
      case 'catadd': addCat(v); break;
      case 'catdel': delCat(v); break;
      case 'exp': exportCsv(v === 'all'); break;
      case 'erase':
        if (!S.erase) { S.erase = 1; V.render(); clearTimeout(timers.erase); timers.erase = setTimeout(function () { S.erase = 0; if (S.tab === 'more') V.render(); }, 4000); }
        else { clearTimeout(timers.erase); S.erase = 0; K.reset(); S.ym = K.ym(K.today()); S.kind = 'all'; S.cat = ''; S.acct = ''; S.q = ''; V.render(); U.snack('All Cash data erased'); }
        break;
    }
  }
  function toggleRemind() {
    var c = K.get(), on = !c.rem.on;
    if (!on) { K.setRem(false); U.remind.apply(false); V.render(); return; }
    if (!U.remind.available()) { T.toast('Reminders work in the Android app.'); return; }
    U.remind.apply(true, c.rem.t).then(function (r) {
      if (r.ok) { K.setRem(true, c.rem.t); U.snack('Reminder set for ' + c.rem.t); }
      else T.toast(r.why === 'denied' ? 'Notifications are blocked for TS. Allow them in Android settings.' : 'Could not set the reminder.');
      V.render();
    });
  }
  function addCat(kind) {
    var i = $('#nc-' + kind); if (!i || !i.value.trim()) { if (i) i.focus(); return; }
    var c = K.addCat(kind, i.value); S.open[kind] = true;
    if (c) T.haptic(8); V.render(); var n = $('#nc-' + kind); if (n) n.focus();
  }
  function delCat(id) {
    var c = K.catOf(id), n = 0; if (!c) return;
    K.get().tx.forEach(function (t) { if (t.cat === id) n++; });
    if (K.delCat(id)) U.snack('Deleted \u201c' + c.name + '\u201d.' + (n ? ' ' + plural(n, 'entry is', 'entries are') + ' now Other.' : ''));
    else T.toast('Keep at least one category.');
    S.open[c.k] = true; V.render();
  }
  function onInput(e) {
    var t = e.target;
    if (t.id === 'q') { S.q = t.value; S.lim = 200; clearTimeout(timers.q); timers.q = setTimeout(renderList, 180); }
  }
  function onChange(e) {
    var t = e.target;
    if (t.dataset && t.dataset.cn) { var name = t.value.trim(), c = K.catOf(t.dataset.cn); if (name && c) K.renameCat(c.id, name); else if (c) t.value = c.name; }
    else if (t.id === 'rem-t' && /^\d\d:\d\d$/.test(t.value)) { K.setRem(true, t.value); U.remind.apply(true, t.value).then(function (r) { if (r.ok) U.snack('Reminder moved to ' + t.value); }); }
  }

  V.init = function () {
    K.load(); S.ym = K.ym(K.today());
    var root = $('#v');
    root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('change', onChange);
    root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id && e.target.id.indexOf('nc-') === 0) { e.preventDefault(); addCat(e.target.id.slice(3)); } });
    root.addEventListener('toggle', function (e) { var d = e.target; if (d && d.dataset && d.dataset.d) S.open[d.dataset.d] = d.open; }, true);
    V.render();
  };
  V.state = S; V.openBudget = openBudget; V.openAcct = openAcct;
  g.CV = V;
})(window);
