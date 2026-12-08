// Tests for the Tri-Wheel engine (TS_PILLARS in shared/ts.js). Plain Node, no dependencies.
// A fake clock, a fake localStorage that can fill up or fail, and two "frames" sharing one storage.
// Run: node scripts/test-pillars.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const www = path.join(root, 'www');
let passed = 0, failed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.error('FAIL  ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + '  (got ' + JSON.stringify(a) + ', wanted ' + JSON.stringify(b) + ')');
const near = (a, b, m, eps = 0.011) => ok(Math.abs(a - b) <= eps, m + '  (got ' + a + ', wanted ' + b + ')');
const DAY = 864e5;
const T0 = new Date(2026, 11, 1, 12, 0, 0).getTime();   /* local noon: stays on the same date through a DST shift */

/* one "frame": its own window and its own copy of ts.js, over a storage that frames can share */
function frame(o = {}) {
  const store = o.store || new Map();
  const clock = o.clock || { t: T0 };
  const posted = [], handlers = {};
  const ls = {
    __quota: Infinity, __fail: null,
    get length() { return store.size; }, key(i) { return [...store.keys()][i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      v = String(v);
      if (ls.__fail && ls.__fail(k, v)) throw new Error('QuotaExceededError');
      let n = 0; for (const [a, b] of store) if (a !== k) n += a.length + b.length;
      if (n + k.length + v.length > ls.__quota) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
    removeItem(k) { store.delete(k); },
  };
  if (o.minimal) { delete ls.length; delete ls.key; }
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(clock.t); } static now() { return clock.t; } }
  const win = { console, Math, JSON, Object, Array, Number, String, Promise, parseInt, RegExp, Error, Set, Map, Date: FakeDate, localStorage: ls,
    setTimeout, clearTimeout, TS_BUILD: 'test' };
  if (!o.minimal) { win.postMessage = (m) => posted.push(m); win.addEventListener = (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); }; }
  win.window = win; win.parent = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(www, 'shared/ts.js'), 'utf8'), win, { filename: 'ts.js' });
  if (o.safe) vm.runInContext(fs.readFileSync(path.join(www, 'shared/safe.js'), 'utf8'), win, { filename: 'safe.js' });
  const P = win.TS_PILLARS;
  const j = (x) => JSON.parse(JSON.stringify(x));    /* bring objects out of the vm realm so deep comparisons are honest */
  return { win, ls, store, clock, posted, handlers, P, TS: win.TS, S: win.TSSafe, j,
    day: (n) => { clock.t += n * DAY; },
    raw: () => JSON.parse(store.get('pillars.v1') || 'null'),
    put: (obj) => store.set('pillars.v1', JSON.stringify(obj)),
    val: (id) => P.getState().traits[id].val };
}
const ids = (P) => P.TRAITS.map((t) => t.id);

/* ---------- 1. the registry: 21 traits, real opposites, no dead nodes, and your mapping encoded exactly ---------- */
{
  const F = frame(), P = F.P;
  eq(P._validate(), [], 'the registry passes its own self-check');
  eq(P.TRAITS.length, 21, '21 traits');
  for (const c of ['virtue', 'sin', 'factor']) eq(P.TRAITS.filter((t) => t.c === c).length, 7, '7 in the ' + c + ' circle');
  eq(P.TRAITS.filter((t) => t.c === 'virtue').map((t) => t.name), ['Humility', 'Charity', 'Chastity', 'Gratitude', 'Temperance', 'Patience', 'Diligence'], 'the 7 Virtues, in your order');
  eq(P.TRAITS.filter((t) => t.c === 'sin').map((t) => t.name), ['Pride', 'Greed', 'Lust', 'Envy', 'Gluttony', 'Wrath', 'Sloth'], 'the 7 Sins, in your order');
  eq(P.TRAITS.filter((t) => t.c === 'factor').map((t) => t.name), ['Talent', 'Luck', 'Ego', 'Motivation', 'Adaptability', 'Obsession', 'Discipline'], 'the 7 Human Factors, in your order');
  const pairs = { humility: 'pride', charity: 'greed', chastity: 'lust', gratitude: 'envy', temperance: 'gluttony', patience: 'wrath', diligence: 'sloth' };
  for (const [v, s] of Object.entries(pairs)) {
    const V = P.TRAITS.find((t) => t.id === v), S = P.TRAITS.find((t) => t.id === s);
    ok(V.opp === s && S.opp === v, v + ' and ' + s + ' are each other\u2019s opposite (the boss weakness)');
  }
  /* what you specified, verbatim */
  const fx = (t) => P.EVENTS[t].fx;
  eq(Object.keys(fx('focus.complete')).sort(), ['chastity', 'discipline'], 'completing a focus/lock timer boosts Discipline and Chastity');
  eq(Object.keys(fx('lock.bypass')).sort(), ['lust', 'sloth'], 'bypassing a lock spikes Sloth and Lust');
  for (const t of ['budget.kept', 'rule.followed']) eq(Object.keys(fx(t)).sort(), ['patience', 'temperance'], t + ' boosts Temperance and Patience');
  for (const t of ['risk.broken', 'budget.broken']) ok('greed' in fx(t) && 'ego' in fx(t), t + ' spikes Greed and Ego');
  for (const t of ['lesson.done', 'workout.done']) eq(Object.keys(fx(t)).sort(), ['adaptability', 'diligence', 'obsession'], t + ' boosts Diligence, Adaptability and Obsession');
  eq(Object.keys(fx('priority.skipped')), ['sloth'], 'skipping a Today priority increases Sloth');
  ok(P.EVENTS['lesson.done'].app === 'goals' && P.EVENTS['workout.done'].app === 'berserker' && P.EVENTS['priority.skipped'].app === 'today' && P.EVENTS['focus.complete'].app === 'forge', 'each of those events belongs to the app you named');
  const spec = Object.keys(P.EVENTS).filter((t) => P.EVENTS[t].spec), touched = new Set();
  spec.forEach((t) => Object.keys(fx(t)).forEach((i) => touched.add(i)));
  eq(touched.size, 11, 'your mapping covers 11 of the 21 traits');
  const rest = ids(P).filter((i) => !touched.has(i));
  ok(rest.every((i) => Object.values(P.EVENTS).some((e) => !e.spec && i in e.fx)), 'the other ' + rest.length + ' are each moved by at least one proposed event, so no node stays dark');
  ok(Object.values(P.EVENTS).every((e) => e.cap > 0 && e.from && e.label), 'every event has a daily cap, a label and a stated signal source');
  ok(Object.isFrozen(P.TRAITS) && Object.isFrozen(P.EVENTS) && Object.isFrozen(P.K), 'the registry cannot be edited by a screen');
}

/* ---------- 2. recording an event ---------- */
{
  const F = frame(), P = F.P;
  const r = F.j(P.recordEvent('lesson.done', { uid: 'lesson:Economics#1', note: 'first lesson', src: 'goals' }));
  ok(r.ok && !r.capped && !r.dup, 'a known event is recorded');
  eq(r.applied.map((a) => [a.id, a.d]), [['diligence', 2], ['adaptability', 1], ['obsession', 1]], 'the first lesson gives exactly the base points (no diminishing yet)');
  eq(F.val('diligence'), 2, 'the score is stored');
  eq(F.raw().t.diligence.xp, 20, 'xp is 10 per base point');
  eq(F.raw().log.length, 1, 'one log row');
  eq(F.raw().log[0].slice(1, 3), ['lesson.done', 'goals'], 'the log row names the event and its app');
  eq(F.store.get('ts.rev'), '1', 'it saved through TS.wr (the revision counter moved)');
  eq(P.say(r), '+2.0 Diligence \u00b7 +1.0 Adaptability \u00b7 +1.0 Obsession', 'say() writes a one-line toast');
  const s = F.j(P.recordEvent('lock.bypass')); eq(P.say(s), 'Sloth +4.0 \u00b7 Lust +3.0', 'a sin reads "Sloth +4.0"');
  eq(frame().j(frame().P.recordEvent('lesson.done', { w: 2 })).applied[0].d, 4, 'a weight of 2 doubles the points (a longer lesson can count for more)');
  ok(F.posted.some((m) => m.hubPillars && m.hubPillars.type === 'lock.bypass'), 'the hub is told, so the node can pulse');
  let seen = 0; P.onChange(() => seen++); P.recordEvent('workout.done'); eq(seen, 1, 'onChange fires in the frame that recorded');
  ok(F.handlers.storage && F.handlers.storage.length === 1, 'onChange also listens for other frames writing the key');
  eq(F.j(P.getTrait('diligence')).name, 'Diligence', 'getTrait works'); ok(P.getTrait('nope') === null, '... and is null for a made-up id');
}

/* ---------- 3. a strong start, then slower: never past 100 ---------- */
{
  const F = frame(), P = F.P; const gains = [];
  let last = 0;
  for (let i = 0; i < 40; i++) { for (let k = 0; k < 8; k++) P.recordEvent('lesson.done'); const v = F.val('diligence'); gains.push(v - last); last = v; F.day(1); }
  ok(gains[0] > gains[10] && gains[10] > gains[30], 'each day of the same effort gains less than the day before');
  ok(F.val('diligence') <= 100 && F.val('diligence') > 80, 'after 40 hard days it is high but never over 100 (' + F.val('diligence') + ')');
  ok(Object.keys(F.raw().t).every((k) => F.raw().t[k].val >= 0 && F.raw().t[k].val <= 100), 'every stored score stays inside 0..100');
  const G = frame(); G.put({ v: 1, day: '2026-12-01', t: { diligence: { val: 99.9, xp: 5, at: T0, n: 1 } }, cnt: {}, log: [], seen: {} });
  G.P.recordEvent('lesson.done'); ok(G.val('diligence') === 100, 'a score near the top clamps at exactly 100');
}

/* ---------- 4. odd input never breaks it ---------- */
{
  const F = frame(), P = F.P;
  ok(P.recordEvent('nope').ok === false && F.store.get('pillars.v1') === undefined, 'an unknown event is refused and writes nothing');
  for (const bad of [null, undefined, 7, 'text', [], true]) ok(P.recordEvent('lesson.done', bad).ok === true, 'payload ' + JSON.stringify(bad) + ' is treated as empty');
  const n0 = F.raw().log.length;
  P.recordEvent('lesson.done', { w: NaN }); P.recordEvent('lesson.done', { w: -5 }); P.recordEvent('lesson.done', { w: 1e9 });
  const rows = F.raw().log.slice(n0);
  ok(rows.every((r) => r[3].every((f) => isFinite(f[1]) && f[1] >= 0 && f[1] <= 3 * 2 + 0.01)), 'a silly weight is clamped to between 0.25x and 3x');
  P.recordEvent('lock.bypass', { note: 'x'.repeat(500) + '\n\u0001tab\t' }); const last = F.raw().log.at(-1);
  ok(last[4].length <= 80 && !/[\u0000-\u001f]/.test(last[4]), 'a long note is cut to 80 characters and control characters are removed');
  const huge = 'u'.repeat(500); P.recordEvent('lesson.done', { uid: huge }); ok(Object.keys(F.raw().seen).every((k) => k.length <= 80), 'a long uid is cut to 80 characters');
  const view = F.j(P.getState()); view.traits.diligence.val = 99; view.order.virtue.length = 0;
  ok(P.getState().traits.diligence.val !== 99 && P.getState().order.virtue.length === 7, 'getState() hands out copies: changing one does not change the next');
}

/* ---------- 5. the same event counted once: uid ---------- */
{
  const F = frame(), P = F.P;
  P.recordEvent('lesson.done', { uid: 'lesson:A#1' }); const v = F.val('diligence'); const rev = F.store.get('ts.rev');
  const r = F.j(P.recordEvent('lesson.done', { uid: 'lesson:A#1' }));
  ok(r.ok && r.dup === true && r.applied.length === 0, 'the same uid a second time is a harmless duplicate');
  ok(F.val('diligence') === v && F.store.get('ts.rev') === rev && F.raw().log.length === 1, '... and nothing changed, not even a write');
  P.recordEvent('lesson.done', { uid: 'lesson:A#2' }); ok(F.val('diligence') > v, 'a different uid counts');
  F.day(22); P.recordEvent('lock.bypass'); ok(!('lesson:A#1' in F.raw().seen), 'a uid is forgotten after 21 days, so storage stays small');
  const G = frame(); for (let i = 0; i < 700; i++) { G.P.recordEvent('lesson.done', { uid: 'u' + i }); if (i % 8 === 7) G.day(0.02); }
  ok(Object.keys(G.raw().seen).length <= 600, 'at most 600 uids are remembered (' + Object.keys(G.raw().seen).length + ')');
}

/* ---------- 6. a daily limit, so one tap cannot farm a virtue ---------- */
{
  const F = frame(), P = F.P; const cap = P.EVENTS['lesson.done'].cap; let done = 0, capped = 0;
  for (let i = 0; i < cap + 4; i++) { const r = P.recordEvent('lesson.done'); if (r.capped) capped++; else done++; }
  eq([done, capped], [cap, 4], 'a lesson counts ' + cap + ' times a day, then is capped');
  const v = F.val('diligence'), n = F.raw().log.length;
  const r = F.j(P.recordEvent('lesson.done')); ok(r.capped && r.applied.length === 0 && F.val('diligence') === v && F.raw().log.length === n, 'a capped event changes nothing and adds no log row');
  eq(P.say(r), 'Daily limit reached for this one.', 'and say() tells the person why');
  F.day(1); ok(P.recordEvent('lesson.done').capped === false, 'the limit resets the next day');
  eq(F.j(P.getState().today.counts), { 'lesson.done': 1 }, 'today.counts shows only today');
}

/* ---------- 7. a virtue pays down its sin ---------- */
{
  const F = frame(), P = F.P;
  P.recordEvent('lock.bypass'); P.recordEvent('lock.bypass');                                  /* sloth 4 + ~3.9 */
  const sloth0 = F.val('sloth'); ok(sloth0 > 7, 'setup: sloth is high (' + sloth0 + ')');
  const r = F.j(P.recordEvent('lesson.done'));
  const paid = r.applied.find((a) => a.id === 'sloth');
  ok(paid && paid.d < 0, 'finishing a lesson (Diligence) pays Sloth down');
  near(sloth0 - F.val('sloth'), 2 * P.K.REPAY, 'by half of Diligence\u2019s gain (' + (sloth0 - F.val('sloth')) + ')');
  for (let i = 0; i < 8; i++) P.recordEvent('lesson.done'); ok(F.val('sloth') >= 0, 'a sin never goes below 0');
  const row = F.raw().log.find((e) => e[1] === 'lesson.done'); ok(row[3].some((f) => f[0] === 'sloth' && f[1] < 0), 'the log row shows the negative change to Sloth');
  const H = frame(); H.P.recordEvent('lesson.done'); ok(!('sloth' in H.raw().log[0][3].reduce((o, f) => (o[f[0]] = 1, o), {})), 'with no sloth to pay down, nothing is logged for it');
}

/* ---------- 8. time: sins fade, idle virtues slowly fade, nothing is written by looking ---------- */
{
  const F = frame(), P = F.P;
  P.recordEvent('lock.bypass');                                                                /* sloth 4, lust 3 */
  const before = JSON.stringify([...F.store]);
  F.day(1); eq([F.val('sloth'), F.val('lust')], [3.84, 2.88], 'a sin loses 4% a day: 4 -> 3.84, 3 -> 2.88');
  F.day(9); near(F.val('sloth'), 4 * Math.pow(0.96, 10), 'after 10 days: 4 x 0.96^10 (' + F.val('sloth') + ')');
  eq(JSON.stringify([...F.store]), before, 'getState() only looks: the stored data did not change');

  const G = frame(); G.P.recordEvent('lesson.done');                                           /* diligence 2 */
  G.day(3); eq(G.val('diligence'), 2, 'a virtue holds for 3 days');
  G.day(1); eq(G.val('diligence'), 1.98, 'then loses 1% a day: day 4 -> 1.98');
  G.day(6); near(G.val('diligence'), 2 * Math.pow(0.99, 7), 'day 10: 2 x 0.99^7 (' + G.val('diligence') + ')');

  /* settling is stored once per day: a second event the same day must not fade things again */
  const H = frame(); H.P.recordEvent('lock.bypass'); H.day(5);
  H.P.recordEvent('lesson.done');                                                              /* settles 5 days, then pays Sloth down by 1.0 */
  near(H.raw().t.sloth.val, Math.round(4 * Math.pow(0.96, 5) * 100) / 100 - 1, 'the event settled 5 days of fading first, then paid Sloth down by half the gain (' + H.raw().t.sloth.val + ')', 0.02);
  eq(H.raw().day, new Date(H.clock.t).getFullYear() + '-' + String(new Date(H.clock.t).getMonth() + 1).padStart(2, '0') + '-' + String(new Date(H.clock.t).getDate()).padStart(2, '0'), 'the stored "settled on" day is today');
  const s1 = H.raw().t.sloth.val, gain2 = 2 * (0.25 + 0.75 * (1 - H.raw().t.diligence.val / 100));
  H.P.recordEvent('lesson.done');
  near(H.raw().t.sloth.val, s1 - gain2 * 0.5, 'a second event the same day only pays Sloth down: it is not faded again (' + s1 + ' -> ' + H.raw().t.sloth.val + ')', 0.02);

  const D = frame(); D.P.recordEvent('lock.bypass'); const v0 = D.val('sloth'); D.clock.t -= 3 * DAY; eq(D.val('sloth'), v0, 'a clock that goes backwards changes nothing');
  const L = frame(); L.P.recordEvent('lock.bypass'); L.day(400); near(L.val('sloth'), 4 * Math.pow(0.96, 90), 'a 400 day gap fades only 90 days: 4 x 0.96^90 (' + L.val('sloth') + ')');
  const Z = frame(); Z.put({ v: 1, day: '2026-12-01', t: { lust: { val: 0.06, xp: 0, at: T0, n: 1 } }, cnt: {}, log: [], seen: {} });
  eq(Z.val('lust'), 0.06, 'setup: a tiny score of 0.06'); Z.day(5); eq(Z.val('lust'), 0, 'a score that fades below 0.05 snaps to 0 instead of lingering');
}

/* ---------- 9. net alignment ---------- */
{
  const F = frame(), P = F.P;
  eq(P.getNetAlignment(), 0, 'a new wheel is at 0'); eq(P.getState().alignment.band, 'Balanced', '... and Balanced');
  const t = {}; ids(P).forEach((i) => { t[i] = { val: 0, xp: 0, at: T0, n: 0 }; });
  for (const i of ['humility', 'charity', 'chastity', 'gratitude', 'temperance', 'patience', 'diligence']) t[i].val = 50;
  for (const i of ['pride', 'greed', 'lust', 'envy', 'gluttony', 'wrath', 'sloth']) t[i].val = 20;
  Object.assign(t.talent, { val: 40 }); Object.assign(t.luck, { val: 90 }); Object.assign(t.ego, { val: 10 }); Object.assign(t.motivation, { val: 60 });
  Object.assign(t.adaptability, { val: 30 }); Object.assign(t.obsession, { val: 70 }); Object.assign(t.discipline, { val: 80 });
  F.put({ v: 1, day: '2026-12-01', t, cnt: {}, log: [], seen: {} });
  const pos = (7 * 50 + 0.5 * 40 + 0.5 * 60 + 0.5 * 30 + 0.25 * 70 + 1 * 80) / 9.75, neg = (7 * 20 + 0.75 * 10) / 7.75;
  near(P.getNetAlignment(), pos - neg, 'the net alignment is the weighted good minus the weighted bad (' + (pos - neg).toFixed(1) + ')', 0.06);
  eq(P.getState().alignment.band, 'Ascendant', '33.5 reads as Ascendant');
  t.luck.val = 0; F.put({ v: 1, day: '2026-12-01', t, cnt: {}, log: [], seen: {} }); near(P.getNetAlignment(), pos - neg, 'Luck has no weight: moving it changes nothing', 0.06);
  const hi = {}; ids(P).forEach((i) => { hi[i] = { val: P.TRAITS.find((x) => x.id === i).w > 0 ? 100 : 0, xp: 0, at: T0, n: 0 }; });
  F.put({ v: 1, day: '2026-12-01', t: hi, cnt: {}, log: [], seen: {} }); eq(P.getNetAlignment(), 100, 'every good trait at 100 and every bad one at 0 is +100'); eq(P.getState().alignment.band, 'Radiant', '... Radiant');
  const lo = {}; ids(P).forEach((i) => { lo[i] = { val: P.TRAITS.find((x) => x.id === i).w < 0 ? 100 : 0, xp: 0, at: T0, n: 0 }; });
  F.put({ v: 1, day: '2026-12-01', t: lo, cnt: {}, log: [], seen: {} }); eq(P.getNetAlignment(), -100, 'the reverse is -100'); eq(P.getState().alignment.band, 'Consumed', '... Consumed');
  /* every band edge: put every good trait at v and every bad one (the sins and Ego) at s, so the score is exactly v - s */
  const at = (v, s2) => { const q = {}; ids(P).forEach((i) => { const w = P.TRAITS.find((x) => x.id === i).w; q[i] = { val: w > 0 ? v : w < 0 ? s2 : 0, xp: 0, at: T0, n: 0 }; }); F.put({ v: 1, day: '2026-12-01', t: q, cnt: {}, log: [], seen: {} }); return P.getState().alignment; };
  const edges = [[60, 0, 'Radiant'], [59.9, 0, 'Ascendant'], [30, 0, 'Ascendant'], [29.9, 0, 'Tempered'], [10, 0, 'Tempered'], [9.9, 0, 'Balanced'], [0, 0, 'Balanced'],
    [0, 9.9, 'Balanced'], [0, 10, 'Balanced'], [0, 10.1, 'Tempted'], [0, 30, 'Tempted'], [0, 30.1, 'Fallen'], [0, 60, 'Fallen'], [0, 60.1, 'Consumed'], [0, 100, 'Consumed'], [100, 0, 'Radiant']];
  for (const [v, s2, want] of edges) { const a = at(v, s2); ok(a.band === want && Math.abs(a.score - (v - s2)) < 0.06, 'good ' + v + ' / bad ' + s2 + ' -> ' + want + ' (got ' + a.band + ' at ' + a.score + ')'); }
}

/* ---------- 10. when storage misbehaves ---------- */
{
  const F = frame(), P = F.P; P.recordEvent('lesson.done'); const good = F.store.get('pillars.v1');
  F.ls.__quota = [...F.store].reduce((n, [a, b]) => n + a.length + b.length, 0) + 5;
  const r = F.j(P.recordEvent('lock.bypass')); ok(r.ok === false && /save/.test(r.why), 'a full phone: the event reports it could not save');
  eq(F.store.get('pillars.v1'), good, '... and the stored state is exactly as it was');
  ok(F.posted.some((m) => m.hubStore === 'fail' && m.key === 'pillars.v1'), '... and the hub is told, so its bar appears');
  F.ls.__quota = Infinity; ok(P.recordEvent('lock.bypass').ok, 'once there is room it records again');
  F.store.set('ts.restoring', String(F.clock.t)); const before = F.store.get('pillars.v1');
  ok(P.recordEvent('lesson.done').ok === false && F.store.get('pillars.v1') === before, 'during a restore, nothing can write over the restored data');
  F.store.delete('ts.restoring');
  F.store.set('pillars.v1', '{"v":1,"t":{"diligence":{"val":55'); const g = P.getState();
  eq(g.traits.diligence.val, 0, 'unreadable data reads as a fresh wheel, without throwing');
  ok([...F.store.keys()].some((k) => k.startsWith('ts.q.pillars.v1.')), '... after keeping a copy of the unreadable text');
  ok(P.recordEvent('lesson.done').ok, 'and recording works again straight away');
  const G = frame(); G.put({ v: 2, day: '2026-12-01', t: { diligence: { val: 42, xp: 1, at: T0, n: 1 } }, cnt: {}, log: [], seen: {}, shiny: true }); const keep = G.store.get('pillars.v1');
  eq(G.val('diligence'), 42, 'data from a newer version can still be read');
  ok(G.P.recordEvent('lesson.done').ok === false && G.store.get('pillars.v1') === keep, '... but is never overwritten by this older version');
  const H = frame(); H.put({ v: 1, day: 'garbage', t: { diligence: { val: 'NaN', xp: -4, at: 'x', n: 1.9 }, ghost: { val: 50 } }, cnt: { 'lesson.done': 'x', nope: 4 }, log: [1, [1], [1, 'a', 'b', 'c'], [5, 'lesson.done', 'goals', []]], seen: { a: 'x', b: 5 } });
  const sH = H.P.getState(); ok(sH.traits.diligence.val === 0 && !('ghost' in sH.traits) && sH.log.length === 1, 'junk fields are coerced or dropped, not trusted');
}

/* ---------- 11. seven screens, one key ---------- */
{
  const shared = new Map(), clock = { t: T0 };
  const a = frame({ store: shared, clock }), b = frame({ store: shared, clock });
  a.P.recordEvent('lesson.done', { uid: 'a1' }); b.P.recordEvent('workout.done', { uid: 'b1' }); a.P.recordEvent('lock.bypass'); b.P.recordEvent('focus.complete');
  const s = b.P.getState(); const log = a.raw().log.map((e) => e[1]);
  eq(log, ['lesson.done', 'workout.done', 'lock.bypass', 'focus.complete'], 'two frames recording in turn: all four events are there, none overwritten');
  near(s.traits.diligence.val, a.P.getState().traits.diligence.val, 'both frames read the same state');
  b.P.recordEvent('lesson.done', { uid: 'a1' }); ok(b.raw().log.length === 4, 'and the other frame\u2019s uid is honoured too');
}

/* ---------- 12. it cannot grow without limit ---------- */
{
  const F = frame(), P = F.P; const types = Object.keys(P.EVENTS);
  for (let d = 0; d < 400; d++) { for (let i = 0; i < 12; i++) P.recordEvent(types[(d + i) % types.length], { uid: 'd' + d + 'e' + i, note: 'a note about what happened on day ' + d }); F.day(1); }
  const raw = F.store.get('pillars.v1'); ok(raw.length < 90000, '400 busy days: the stored state is ' + Math.round(raw.length / 1024) + ' KB (limit 90)');
  ok(F.raw().log.length <= 300 && Object.keys(F.raw().seen).length <= 600, 'the log keeps 300 rows and the uid list 600');
}

/* ---------- 13. what the screens will read ---------- */
{
  const F = frame(), P = F.P; P.recordEvent('lesson.done'); P.recordEvent('lock.bypass'); F.day(0.001);
  const s = F.j(P.getState());
  eq(Object.keys(s).sort(), ['alignment', 'at', 'circles', 'day', 'log', 'order', 'today', 'traits', 'v'], 'getState() has the documented top-level keys');
  eq(Object.keys(s.traits).length, 21, '21 traits'); eq(s.order.virtue.length + s.order.sin.length + s.order.factor.length, 21, 'order lists all 21');
  eq(Object.keys(s.traits.sloth).sort(), ['app', 'circle', 'glow', 'id', 'kind', 'last', 'level', 'lore', 'n', 'name', 'opp', 'tier', 'tierName', 'val', 'w', 'xp'], 'a trait has the documented fields');
  ok(Object.values(s.traits).every((x) => x.glow >= 0 && x.glow <= 1 && x.tier >= 0 && x.tier <= 4 && x.level === Math.floor(x.val)), 'glow is 0..1, tier is 0..4, level is the whole part of val');
  eq([s.traits.sloth.kind, s.traits.diligence.kind, s.traits.talent.kind], ['debt', 'level', 'level'], 'sins are "debt", everything else "level"');
  eq([s.traits.sloth.tierName, s.traits.diligence.tierName], ['Quiet', 'Dormant'], 'low scores have quiet names');
  eq(s.circles.sin.kind, 'debt', 'the sin circle is a debt'); ok(typeof s.circles.virtue.avg === 'number' && s.circles.virtue.traits.length === 7, 'each circle has an average and its seven ids');
  eq(s.log.map((r) => r.type), ['lock.bypass', 'lesson.done'], 'the log is newest first'); ok(s.log[0].label === 'Ended a lock early', '... with readable labels');
  const rec = F.j(P.recent('sloth', 5)); eq(rec.map((r) => r.type), ['lock.bypass'], 'recent(id) lists only the rows that touched that trait'); ok(rec[0].d > 0, '... with that trait\u2019s change');
  eq(F.j(P.recent('luck', 5)), [], 'a trait nothing has touched has an empty log'); eq(F.j(P.recent('nope', 5)), [], 'a made-up id has an empty log');
  const src = F.j(P.sources('sloth')); ok(src.some((x) => x.type === 'lock.bypass' && x.dir === 'up') && src.some((x) => x.type === 'lesson.done' && x.dir === 'down'), 'sources(sloth): raised by bypassing a lock, paid down by finishing lessons');
  const dSrc = F.j(P.sources('diligence')); ok(dSrc.every((x) => x.dir === 'up') && dSrc.length >= 3, 'sources(diligence): only things that raise it');
}

/* ---------- 14. erase goes through the one door ---------- */
{
  const F = frame(), P = F.P; P.recordEvent('lesson.done'); P.erase();
  ok(F.store.get('pillars.v1') === undefined, 'erase removes the wheel'); ok(JSON.parse(F.store.get('ts.purge')).some((x) => x.k === 'pillars.v1'), '... and asks the safety copies to forget it');
  eq(P.getState().traits.diligence.val, 0, 'afterwards the wheel starts fresh');
}

/* ---------- 15. it works inside the old, minimal test sandboxes (no postMessage, no key(), no listeners) ---------- */
{
  const F = frame({ minimal: true }), P = F.P;
  ok(P.recordEvent('lesson.done').ok && F.val('diligence') === 2, 'records in a bare sandbox'); ok(P.recordEvent('lesson.done', { uid: 'x' }).ok && P.recordEvent('lesson.done', { uid: 'x' }).dup, 'uids work there too');
  P.onChange(() => { }); ok(true, 'onChange does not throw without addEventListener');
}

/* ---------- 16. it rides on the safety net ---------- */
{
  const F = frame({ safe: true }), P = F.P, S = F.S; const mem = S._t.mem(); S._t.useAdapter(mem);
  for (let i = 0; i < 6; i++) P.recordEvent('lesson.done'); P.recordEvent('lock.bypass');
  F.store.set('cash.v1', JSON.stringify({ v: 1, tx: [] }));                          /* some other data so there is something to copy */
  const want = JSON.stringify(F.j(P.getState().traits));
  S._t.st.started = false; await S.start({ reload() { } }); const r = await S.take('test');
  ok(r.name, 'a safety copy is made'); const snap = S._t.parseSnap(mem.store[Object.keys(mem.store).find((n) => n.startsWith('s-'))]);
  ok(snap && 'pillars.v1' in snap.keys, 'the copy contains pillars.v1');
  const b = await S.buildBackup(); ok('pillars.v1' in b.data, 'a backup contains pillars.v1');
  F.store.set('pillars.v1', '{"v":1,"t":{"dil'); P.getState();                        /* damaged */
  const name = Object.keys(mem.store).find((n) => n.startsWith('s-'));
  const rs = await S.restoreSnapshot(name, { only: ['pillars.v1'] }); ok(rs.ok, 'restoring just the wheel from the copy works');
  F.store.delete('ts.restoring'); eq(JSON.stringify(F.j(P.getState().traits)), want, 'and the wheel is exactly as it was');
  /* a normal week of use must not trip the shrink guard */
  const G = frame({ safe: true }); const gm = G.S._t.mem(); G.S._t.useAdapter(gm); G.store.set('cash.v1', JSON.stringify({ v: 1, tx: [] }));
  G.S._t.st.started = false; await G.S.start({ reload() { } });
  for (let d = 0; d < 20; d++) { for (let i = 0; i < 6; i++) G.P.recordEvent('lesson.done', { uid: d + ':' + i, note: 'n' }); G.day(1); await G.S._t.take('d'); }
  ok(!G.S.alerts().some((a) => a.id === 'shrink'), 'normal use never looks like "data suddenly shrank"');
}

console.log(`${passed + failed} checks, ${failed} problems`);
process.exit(failed ? 1 : 0);
