/* Cash: the sheet for adding and editing one entry (spent, income, invest, move). Needs TS, CASH and CU (ui.js). */
(function (g) {
  'use strict';
  var T = g.TS, K = g.CASH, U = g.CU, esc = T.esc, E = null, armed = 0, armT = 0, CE = {};
  var KINDS = [['spend', 'Spent'], ['income', 'Income'], ['invest', 'Invest'], ['move', 'Move']];

  /* ---------- what can be picked ---------- */
  function listFor(role) {
    var l = K.accts({ live: true });
    if (E.id) [E.acct, E.from, E.to].forEach(function (id) { var a = id && K.acctOf(id); if (a && a.arch && l.indexOf(a) < 0) l.push(a); });   /* an old entry may sit on an archived account */
    if (E.kind === 'invest') {
      var inv = E.dir === 'in' ? role === 'to' : role === 'from';
      l = l.filter(function (a) { return (a.type === 'invest') === inv; });
    } else if (E.kind === 'move' && role === 'to') l = l.filter(function (a) { return a.id !== E.from; });
    return l;
  }
  function choose(list, cur, pref, spare) {
    var ids = list.map(function (a) { return a.id; });
    if (cur && ids.indexOf(cur) >= 0) return cur;
    if (pref && ids.indexOf(pref) >= 0) return pref;
    var n = spare ? list.filter(function (a) { return a.type !== 'invest'; }) : list;
    return (n[0] || list[0] || {}).id || '';
  }
  /* make every account and category choice valid for the kind that is showing */
  function fix() {
    var L = K.get().last, xl = L[E.kind === 'invest' ? 'invest' : 'move'] || {};
    if (E.kind === 'spend' || E.kind === 'income') {
      E.acct = choose(listFor('acct'), E.acct, (L[E.kind] || {}).acct, true);
      if (E.cat && !K.cats(E.kind).some(function (c) { return c.id === E.cat; })) E.cat = '';
    } else {
      var out = E.kind === 'invest' && E.dir === 'out';
      E.from = choose(listFor('from'), E.from, out ? '' : xl.from, true);
      E.to = choose(listFor('to'), E.to, out ? '' : xl.to, false);
    }
  }
  function blank(kind) { return { id: '', kind: kind, dir: 'in', acct: '', from: '', to: '', cat: '', d: K.today(), n: '' }; }
  function fromTx(t) {
    var k = K.kindOf(t), e = { id: t.id, kind: k, dir: 'in', acct: '', from: '', to: '', cat: t.cat || '', d: t.d, n: t.n || '' };
    if (k === 'cashout') { e.kind = 'invest'; e.dir = 'out'; }
    if (t.k === 'xfer') { e.from = t.acct; e.to = t.to; } else e.acct = t.acct;
    return e;
  }

  /* ---------- markup ---------- */
  function chips(group, items, cur) {
    return '<div class="chips">' + items.map(function (c) {
      return '<button type="button" class="c2' + (c[0] === cur ? ' on' : '') + '" data-g="' + group + '" data-v="' + esc(c[0]) + '" aria-pressed="' + (c[0] === cur) + '">' + esc(c[1]) + '</button>';
    }).join('') + '</div>';
  }
  function acctChips(role) {
    var by = K.balances(), cur = role === 'acct' ? E.acct : E[role], l = listFor(role);
    return '<div class="ag">' + l.map(function (a) {
      return '<button type="button" class="ac' + (a.id === cur ? ' on' : '') + '" data-g="' + role + '" data-v="' + esc(a.id) + '" aria-pressed="' + (a.id === cur) + '"><b>' + esc(a.name) + '</b><i>' + esc(U.money(by[a.id])) + '</i></button>';
    }).join('') + '</div>';
  }
  function dateHtml() {
    var td = K.today(), yd = T.dkey(T.addDays(new Date(), -1));
    return '<div class="lbl">Date</div><div class="drow"><button type="button" class="c2' + (E.d === td ? ' on' : '') + '" data-g="date" data-v="' + td + '">Today</button>'
      + '<button type="button" class="c2' + (E.d === yd ? ' on' : '') + '" data-g="date" data-v="' + yd + '">Yesterday</button>'
      + '<input type="date" id="e-date" class="in dt" value="' + esc(E.d) + '" max="' + td + '" aria-label="Date"></div>';
  }
  function body() {
    var h = '', k = E.kind;
    if (k === 'spend' || k === 'income') {
      h += '<div class="lbl">Category <span class="opt">optional</span></div>' + chips('cat', K.cats(k).map(function (c) { return [c.id, c.name]; }), E.cat);
      h += '<div class="lbl">' + (k === 'spend' ? 'Paid from' : 'Received in') + '</div>' + acctChips('acct');
    } else {
      if (k === 'invest') {
        h += '<div class="seg dir" role="group" aria-label="Direction"><button type="button" class="' + (E.dir === 'in' ? 'on' : '') + '" data-g="dir" data-v="in">Put in</button><button type="button" class="' + (E.dir === 'out' ? 'on' : '') + '" data-g="dir" data-v="out">Take out</button></div>';
      }
      if (k === 'invest' && !listFor(E.dir === 'in' ? 'to' : 'from').length) {
        h += '<p class="note">You have no investment account yet. Add one to see what you invest and what it is worth.</p><button type="button" class="btn ghost" data-do="mkinv">Add an investment account</button>';
      } else {
        h += '<div class="lbl">From</div>' + acctChips('from') + '<div class="lbl">To</div>' + acctChips('to');
      }
    }
    return h + dateHtml() + '<div class="lbl">Note <span class="opt">optional</span></div><input class="in" id="e-note" maxlength="140" placeholder="What was it for?" autocomplete="off" value="' + esc(E.n) + '">';
  }
  function html(amt) {
    var edit = !!E.id;
    return '<div class="sh-h"><h2>' + (edit ? 'Edit entry' : 'New entry') + '</h2><button type="button" class="ic" data-x aria-label="Close">' + U.icon('close') + '</button></div>'
      + '<div class="sh-b"><div class="seg kinds" role="tablist">' + KINDS.map(function (x) { return '<button type="button" role="tab" data-k="' + x[0] + '" aria-selected="' + (E.kind === x[0]) + '" class="' + (E.kind === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>'
      + '<div class="amt"><span class="sy">' + esc(K.cur().sym) + '</span><input id="e-amt" class="amt-in" placeholder="0" aria-label="Amount" enterkeyhint="done" value="' + esc(amt || '') + '"></div>'
      + (K.cur().dec ? '' : '<div class="quick"><button type="button" class="c2" data-do="zeros" aria-label="Add three zeros">000</button></div>')
      + '<div id="e-body">' + body() + '</div></div>'
      + '<div class="sh-f">' + (edit ? '<button type="button" class="btn ghost sm" data-do="del">Delete</button><button type="button" class="btn ghost sm" data-do="dup">Copy to today</button>' : '')
      + '<button type="button" class="btn go" data-do="save">' + (edit ? 'Save changes' : 'Save') + '</button></div>';
  }
  function renderBody() { var b = U.$('#e-body'); if (b) b.innerHTML = body(); var kb = U.$$('[data-k]'); kb.forEach(function (x) { var on = x.dataset.k === E.kind; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); }); }
  function sync() { var n = U.$('#e-note'), d = U.$('#e-date'); if (n) E.n = n.value; if (d && K.realDate(d.value)) E.d = d.value; }

  /* ---------- actions ---------- */
  function setKind(k) {
    sync();
    if (k === E.kind) return;
    if ((k === 'invest' || k === 'move') && !E.from && E.acct) E.from = E.acct;
    if ((k === 'spend' || k === 'income') && !E.acct && E.from) E.acct = E.from;
    E.kind = k; if (k === 'invest') { E.dir = 'in'; if (!K.accts({ live: true }).some(function (a) { return a.id === E.from && a.type !== 'invest'; })) E.from = ''; }
    fix(); renderBody();
  }
  function pick(grp, v) {
    sync();
    if (grp === 'cat') E.cat = E.cat === v ? '' : v;
    else if (grp === 'acct') E.acct = v;
    else if (grp === 'from') { E.from = v; if (E.to === v) E.to = ''; fix(); }
    else if (grp === 'to') E.to = v;
    else if (grp === 'dir') { if (E.dir !== v) { E.dir = v; E.from = ''; E.to = ''; fix(); } }
    else if (grp === 'date') E.d = v;
    renderBody();
  }
  function title(t) {
    var k = K.kindOf(t);
    return k === 'spend' || k === 'income' ? K.catName(t.cat) : K.KLABEL[k];
  }
  function save() {
    sync();
    var inp = U.$('#e-amt'), v = U.amountValue(inp), k = E.kind, o;
    if (!(v > 0)) { U.shake(inp.parentNode); inp.focus(); T.toast('Type an amount first.'); return; }
    if (v > K.MAX) { U.shake(inp.parentNode); T.toast('That amount is too big.'); return; }
    if (k === 'spend' || k === 'income') {
      if (!E.acct) { T.toast('Pick an account first.'); return; }
      o = { k: k, a: v, acct: E.acct, cat: E.cat, d: E.d, n: E.n };
    } else {
      if (!E.from || !E.to) { T.toast(k === 'invest' ? 'Pick the accounts, or add an investment account first.' : 'Pick two different accounts.'); return; }
      if (E.from === E.to) { T.toast('Pick two different accounts.'); return; }
      o = { k: 'xfer', a: v, acct: E.from, to: E.to, d: E.d, n: E.n };
    }
    if (o.d > K.today()) o.d = K.today();
    var edit = !!E.id, t = edit ? K.update(E.id, o) : K.add(o);
    if (!t) { T.toast('This entry could not be saved.'); return; }
    U.closeSheet(true); T.haptic(10);
    var what = U.money(t.a) + ' · ' + title(t);
    if (edit) U.snack('Changes saved · ' + what); else U.snack('Saved ' + what, 'Undo', function () { K.remove(t.id); CE.changed(); });
    CE.changed();
  }
  function disarm() { armed = 0; clearTimeout(armT); var b = U.$('[data-do=del]'); if (b) { b.textContent = 'Delete'; b.classList.remove('warn'); } }
  function del() {
    var b = U.$('[data-do=del]');
    if (!armed) { armed = 1; if (b) { b.textContent = 'Tap again to delete'; b.classList.add('warn'); } armT = setTimeout(disarm, 3500); return; }
    var r = K.remove(E.id); U.closeSheet(true); armed = 0;
    if (r) U.snack('Entry deleted', 'Undo', function () { K.restore(r); CE.changed(); });
    CE.changed();
  }
  function copy() {
    var t = K.txOf(E.id); if (!t) return;
    var n = K.add({ k: t.k, a: t.a, acct: t.acct, to: t.to, cat: t.cat, n: t.n, d: K.today() });
    U.closeSheet(true);
    if (n) U.snack('Copied to today · ' + U.money(n.a), 'Undo', function () { K.remove(n.id); CE.changed(); });
    CE.changed();
  }
  function mkinv() {
    sync();
    var a = K.addAcct({ name: 'Investments', type: 'invest' });
    if (!a) return;
    E.from = ''; E.to = ''; E.dir = 'in'; fix(); renderBody(); CE.changed();
  }

  /* ---------- opening ---------- */
  /* CE.open() adds a new entry; CE.open({kind, from, to, acct}) starts with those choices; CE.open({id}) edits an entry */
  CE.open = function (o) {
    o = o || {}; armed = 0; clearTimeout(armT);
    if (o.id) {
      var t = K.txOf(o.id); if (!t) return;
      if (t.k === 'adj') return openAdj(t);
      E = fromTx(t); fix();
    } else {
      E = blank(KINDS.some(function (x) { return x[0] === o.kind; }) ? o.kind : 'spend');
      ['acct', 'from', 'to'].forEach(function (f) { if (o[f]) E[f] = o[f]; });
      fix();
    }
    var sh = U.sheet(html(E.id ? K.input(K.txOf(E.id).a) : ''), { label: E.id ? 'Edit entry' : 'New entry' });
    var amt = U.$('#e-amt', sh); U.bindAmount(amt);
    sh.addEventListener('pointerdown', function (e) { var b = e.target.closest ? e.target.closest('[data-g],[data-k],[data-do=zeros]') : null; if (b && document.activeElement === amt) e.preventDefault(); });
    sh.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !sh.contains(b)) return;
      var d = b.dataset;
      if (d.k) setKind(d.k); else if (d.g) pick(d.g, d.v);
      else if (d.do === 'save') save(); else if (d.do === 'del') del(); else if (d.do === 'dup') copy(); else if (d.do === 'zeros') U.addZeros(amt); else if (d.do === 'mkinv') mkinv();
    });
    sh.addEventListener('change', function (e) { if (e.target.id === 'e-date') { sync(); renderBody(); } });
    sh.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'e-amt') { e.preventDefault(); amt.blur(); } else if (e.key === 'Enter' && e.target.id === 'e-note') { e.preventDefault(); save(); } });
    if (!E.id) setTimeout(function () { if (U.sheetOpen() && !E.id) { var i = U.$('#e-amt'); if (i) i.focus(); } }, 260);
  };
  /* a balance update made from an account cannot be edited, only looked at and deleted */
  function openAdj(t) {
    E = { id: t.id }; armed = 0;
    var sh = U.sheet('<div class="sh-h"><h2>' + esc(t.n || 'Balance update') + '</h2><button type="button" class="ic" data-x aria-label="Close">' + U.icon('close') + '</button></div>'
      + '<div class="sh-b"><p class="dim">' + esc(K.acctName(t.acct)) + ' · ' + esc(K.dayLabel(t.d)) + '</p><div class="big tn" style="margin:6px 0 12px">' + esc(U.money(t.a, { plus: true })) + '</div>'
      + '<p class="note">Made when you updated the balance of this account. Deleting it puts the balance back to what it was before.</p></div>'
      + '<div class="sh-f"><button type="button" class="btn ghost" data-do="del">Delete</button></div>', { label: 'Balance update' });
    sh.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && b.dataset.do === 'del') del(); });
  }
  CE.changed = function () { };
  g.CEntry = CE;
})(window);
