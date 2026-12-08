// Fault-injection tests for the storage layer (shared/ts.js) and the safety net (shared/safe.js).
// Runs in plain Node: a fake localStorage that can fill up or fail, a fake clock and fake timers, a fake file plugin.
// Run: node scripts/test-safe.mjs
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const www = path.join(root, 'www');
let passed = 0, failed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.error('FAIL  ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + '  (got ' + JSON.stringify(a) + ', wanted ' + JSON.stringify(b) + ')');
const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);

function env(o = {}) {
  const store = new Map();
  const clock = { t: o.t || T0 };
  const timers = [];
  const posted = [];
  const handlers = {};
  const reloads = { n: 0 };
  const ls = {
    __quota: Infinity, __fail: null,
    get length() { return store.size; },
    key(i) { return [...store.keys()][i] ?? null; },
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      v = String(v);
      if (ls.__fail && ls.__fail(k, v)) throw new Error('QuotaExceededError');
      let total = 0; for (const [a, b] of store) if (a !== k) total += a.length + b.length;
      if (total + k.length + v.length > ls.__quota) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
    removeItem(k) { store.delete(k); },
    clear() { store.clear(); },
  };
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.t); }
    static now() { return clock.t; }
  }
  class FakeReader { readAsDataURL(b) { b.arrayBuffer().then((buf) => { this.result = 'data:' + (b.type || 'application/octet-stream') + ';base64,' + Buffer.from(buf).toString('base64'); this.onload && this.onload(); }); } }
  const win = {
    console, Math, JSON, Object, Array, Number, String, Promise, parseInt, Uint8Array, Blob, atob: (s) => Buffer.from(s, 'base64').toString('binary'), FileReader: FakeReader,
    decodeURIComponent, encodeURIComponent, Error, Set, Map, RegExp, crypto: webcrypto, queueMicrotask,
    Date: FakeDate, localStorage: ls,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; },
    postMessage: (m) => posted.push(m),
    addEventListener: (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); },
    document: { visibilityState: 'visible', addEventListener: (ev, fn) => { (handlers['doc:' + ev] = handlers['doc:' + ev] || []).push(fn); } },
    location: { reload: () => { reloads.n++; } },
    TS_BUILD: 'test',
  };
  win.window = win; win.parent = win; win.top = win; win.self = win;
  if (o.plugins) win.Capacitor = { Plugins: o.plugins };
  if (o.indexedDB) win.indexedDB = o.indexedDB;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(www, 'shared/ts.js'), 'utf8'), win, { filename: 'ts.js' });
  vm.runInContext(fs.readFileSync(path.join(www, 'shared/safe.js'), 'utf8'), win, { filename: 'safe.js' });
  const E = {
    win, ls, store, clock, posted, reloads, TS: win.TS, S: win.TSSafe,
    get: (k) => ls.getItem(k),
    set: (k, v) => ls.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)),
    fire: (ev, e) => (handlers[ev] || []).forEach((f) => f(e)),
    runTimers: () => { const t = timers.splice(0); t.forEach((x) => { if (!x.dead) x.fn(); }); },
    tick: (ms) => { clock.t += ms; },
    mem: win.TSSafe._t.mem(),
  };
  win.TSSafe._t.useAdapter(E.mem);
  return E;
}
const big = (n, tag = 'x') => Array.from({ length: n }, (_, i) => ({ id: i, t: tag + i, note: 'entry number ' + i + ' with some text to give it weight' }));
const settle = () => new Promise((r) => setImmediate(r));

/* ---------- 1. writes say when they fail; reads never destroy ---------- */
{
  const E = env();
  ok(E.TS.wr('a.v1', { x: 1 }) === true, 'wr returns true on success');
  eq(E.TS.rd('a.v1'), { x: 1 }, 'rd gives back what wr stored');
  eq(E.get('ts.rev'), '1', 'a good write bumps ts.rev');
  E.TS.wr('a.v1', { x: 2 }); eq(E.get('ts.rev'), '2', 'ts.rev counts every good write');

  E.ls.__quota = [...E.store].reduce((n, [a, b]) => n + a.length + b.length, 0) + 20;
  ok(E.TS.wr('b.v1', { s: 'y'.repeat(500) }) === false, 'wr returns false when storage is full');
  ok(E.get('b.v1') === null, 'a failed write leaves nothing half-written');
  ok(E.posted.some((m) => m.hubStore === 'fail' && m.key === 'b.v1'), 'a failed write tells the hub');
  E.ls.__quota = Infinity;
  ok(E.TS.wr('b.v1', { s: 'ok' }) === true, 'wr works again once there is room');
  ok(E.posted.some((m) => m.hubStore === 'ok' && m.key === 'b.v1'), 'the hub is told the problem cleared');

  E.ls.__fail = (k) => k === 'c.v1';
  ok(E.TS.wr('c.v1', { z: 1 }) === false, 'wr survives setItem throwing');
  E.ls.__fail = null;
  const cyc = {}; cyc.me = cyc;
  ok(E.TS.wr('d.v1', cyc) === false, 'wr refuses a value that cannot be serialised');
}
{
  const E = env();
  E.set('cash.v1', '{"tx":[1,2,');                                /* a truncated write */
  eq(E.TS.rd('cash.v1'), null, 'a damaged value reads as null (the app starts with defaults)');
  const q = [...E.store.keys()].filter((k) => k.startsWith('ts.q.cash.v1.'));
  eq(q.length, 1, 'the damaged text is kept in a quarantine copy');
  eq(E.get(q[0]), '{"tx":[1,2,', 'the quarantine copy is exact');
  eq(JSON.parse(E.get('ts.damage')).length, 1, 'the damage is logged');
  ok(E.posted.some((m) => m.hubStore === 'damaged' && m.key === 'cash.v1'), 'the hub is told about the damage');
  E.TS.rd('cash.v1'); E.TS.rd('cash.v1');
  eq([...E.store.keys()].filter((k) => k.startsWith('ts.q.')).length, 1, 'reading the same damage again does not pile up copies');
  eq(JSON.parse(E.get('ts.damage')).length, 1, '... or log lines');
  for (let i = 0; i < 3; i++) { E.tick(5); E.set('cash.v1', '{"v":' + i + ',"broken'); E.TS.rd('cash.v1'); }
  eq([...E.store.keys()].filter((k) => k.startsWith('ts.q.cash.v1.')).length, 2, 'only the 2 newest quarantine copies are kept');
  E.set('n.v1', 'null'); eq(E.TS.rd('n.v1'), null, 'the text "null" is not damage');
  E.set('e.v1', ''); eq(E.TS.rd('e.v1'), null, 'an empty value is not damage');
  ok(![...E.store.keys()].some((k) => k.startsWith('ts.q.n.v1') || k.startsWith('ts.q.e.v1')), '... and is not quarantined');
}
/* a restore in progress blocks every writer; a stuck lock cannot block saving for good */
{
  const E = env();
  E.set('ts.restoring', String(E.clock.t));
  ok(E.TS.wr('a.v1', { x: 1 }) === false && E.get('a.v1') === null, 'wr is refused while a restore holds the lock');
  E.tick(16000);
  ok(E.TS.wr('a.v1', { x: 1 }) === true && E.get('ts.restoring') === null, 'a lock older than 15 s is ignored and cleared');
}
/* erase takes the quarantine copies with it and asks the safety copies to forget */
{
  const E = env();
  E.set('k.v1', '{"a":1}'); E.set('ts.q.k.v1.123', '{"old'); E.set('keep.v1', '{"a":1}');
  E.TS.erase('k.v1');
  ok(E.get('k.v1') === null && E.get('ts.q.k.v1.123') === null, 'erase removes the key and its quarantine copies');
  ok(E.get('keep.v1') !== null, 'erase leaves other keys alone');
  eq(JSON.parse(E.get('ts.purge')).map((x) => x.k), ['k.v1'], 'erase records a purge request');
  ok(E.posted.some((m) => m.hubStore === 'purge'), 'erase tells the hub');
}

/* ---------- 2. rolling copies ---------- */
{
  const E = env();
  E.TS.wr('cash.v1', { tx: big(3) }); E.TS.wr('futuregoals.v1', { sessions: big(5) }); E.set('hub.tab', 'goals');
  await E.S.start({ reload: () => E.reloads.n++ });
  ok(!!E.get('ts.epoch'), 'an existing install gets an epoch on its first launch of 2.8');
  let r = await E.S.take('test');
  ok(r.name && /^s-\d{13}\.json$/.test(r.name), 'take() writes a copy: ' + JSON.stringify(r));
  const files = Object.keys(E.mem.store);
  eq(files.length, 1, 'one copy exists');
  const snap = E.S._t.parseSnap(E.mem.store[files[0]]);
  ok(!!snap, 'the copy parses and its checksum is right');
  eq(snap.meta.records, 8, 'the copy counts the records (3 + 5)');
  ok(!('hub.tab' in snap.keys), 'screen state such as the open tab is not copied');
  ok(!Object.keys(snap.keys).some((k) => k.startsWith('ts.')), 'bookkeeping keys are not copied');
  r = await E.S.take('again'); ok(r.unchanged === true, 'nothing changed, so no new copy');
  E.set('hub.tab', 'cash'); r = await E.S.take('tab'); ok(r.unchanged === true, 'changing only the open tab does not make a copy');
  E.tick(1000); E.TS.wr('cash.v1', { tx: big(4) });
  r = await E.S.take('changed'); ok(!!r.name, 'a change makes a new copy');
  eq(Object.keys(E.mem.store).length, 2, 'two copies now');
  for (let i = 0; i < 8; i++) { E.tick(1000); E.TS.wr('cash.v1', { tx: big(5 + i) }); await E.S.take('loop'); }
  eq(Object.keys(E.mem.store).filter((n) => n.startsWith('s-')).length, 4, 'on one day the 4 newest copies are kept');
}
/* retention over days: newest 4 + the newest of each of the last 14 days; older goes */
{
  const E = env(); E.TS.wr('cash.v1', { tx: big(2) });
  await E.S.start({ reload() { } });
  const A = E.mem;
  for (let d = 20; d >= 0; d--) { E.clock.t = T0 - d * 864e5; E.TS.wr('cash.v1', { tx: big(2 + (20 - d)) }); await E.S.take('day'); E.clock.t += 3600e3; E.TS.wr('cash.v1', { tx: big(30 + (20 - d)) }); await E.S.take('day2'); }
  const names = Object.keys(A.store).filter((n) => n.startsWith('s-'));
  const ages = names.map((n) => (T0 - Number(n.slice(2, 15))) / 864e5);
  ok(names.length <= 4 + 14 && names.length >= 14, 'about 14 daily copies plus the newest few are kept (' + names.length + ')');
  ok(Math.max(...ages) < 15, 'nothing older than 14 days is kept');
}
/* a value that cannot be read is not copied over a good copy */
{
  const E = env(); E.TS.wr('cash.v1', { tx: big(60) }); E.TS.wr('other.v1', { a: 1 });
  await E.S.start({ reload() { } }); await E.S.take('good');
  const before = Object.keys(E.mem.store).length;
  E.set('cash.v1', '{"tx":[{"id":1');
  E.tick(1000); const r = await E.S.take('damaged-live');
  ok(r.unchanged === true && Object.keys(E.mem.store).length === before, 'a damaged live value is not written into a new copy: the last good value is carried');
}
/* a sudden shrink pins the last good copy and warns */
{
  const E = env(); E.TS.wr('cash.v1', { tx: big(80) });
  await E.S.start({ reload() { } }); await E.S.take('full');
  E.tick(1000); E.TS.wr('cash.v1', { tx: [] });                       /* an app wrote defaults over real data */
  const r = await E.S.take('after');
  ok(!!r.name, 'the copy is still written');
  const pins = Object.keys(E.mem.store).filter((n) => n.startsWith('pin-'));
  eq(pins.length, 1, 'the copy from before the shrink is pinned');
  ok(JSON.parse(E.get('ts.alerts')).some((a) => a.id === 'shrink' && a.keys.includes('cash.v1')), 'a shrink alert is raised');
  const p = E.S._t.parseSnap(E.mem.store[pins[0]]);
  ok(p && JSON.parse(p.keys['cash.v1']).tx.length === 80, 'the pinned copy still holds all 80 entries');
  for (let i = 0; i < 8; i++) { E.tick(1000); E.TS.wr('cash.v1', { tx: big(i + 1) }); await E.S.take('more'); }
  ok(Object.keys(E.mem.store).filter((n) => n.startsWith('pin-')).length === 1, 'rotation never removes a pinned copy');
}
/* erase: every old copy goes, the next copy has no trace of the erased data */
{
  const E = env(); E.TS.wr('cash.v1', { tx: big(40) }); E.TS.wr('secret.v1', { note: 'private text ' + 'z'.repeat(3000) });
  await E.S.start({ reload() { } }); await E.S.take('a'); E.tick(1000); E.TS.wr('cash.v1', { tx: big(41) }); await E.S.take('b');
  ok(Object.values(E.mem.store).some((t) => t.includes('private text')), 'before erase, the copies hold the data');
  E.TS.erase('secret.v1'); E.tick(1000);
  const r = await E.S.take('after-erase');
  ok(!!r.name, 'a fresh copy is written after an erase');
  ok(!Object.values(E.mem.store).some((t) => t.includes('private text')), 'after erase, no copy holds the erased text');
  eq(Object.keys(E.mem.store).length, 1, 'only the fresh copy remains');
  ok(E.get('ts.purge') === null, 'the purge request is cleared');
}

/* ---------- 3. noticing loss at launch ---------- */
{
  /* storage came back empty but a copy exists */
  const A = env(); A.TS.wr('cash.v1', { tx: big(30) }); await A.S.start({ reload() { } }); await A.S.take('a');
  const keep = { ...A.mem.store };
  const E = env(); Object.assign(E.mem.store, keep);              /* new empty storage, the files survived */
  await E.S.start({ reload() { } });
  const al = E.S.alerts();
  ok(al.some((a) => a.id === 'empty'), 'empty storage plus an existing copy raises "empty"');
  ok(Object.keys(E.mem.store).some((n) => n.startsWith('pin-')), '... and pins that copy');
  ok(!E.get('ts.epoch'), '... without starting a new epoch');
  const filesBefore = Object.keys(E.mem.store).length;
  let t = await E.S.take('x'); ok(!!t.skipped, 'no copy is written while the phone is empty');
  E.TS.wr('cash.v1', { tx: [] });                                  /* an app starts over with defaults before anyone reacts */
  t = await E.S.take('y'); eq(t.skipped, 'waiting', 'no copy is written while "empty" is unresolved, so the good copy cannot be buried');
  eq(Object.keys(E.mem.store).length, filesBefore, '... the copies on disk are exactly as they were');
  E.S.dismiss('empty'); ok(!!E.get('ts.epoch') && !E.S.alerts().some((a) => a.id === 'empty'), 'dismissing "empty" starts a new epoch');
}
{
  const E = env(); await E.S.start({ reload() { } });
  ok(!!E.get('ts.epoch') && E.S.alerts().length === 0, 'a brand-new install just starts');
}
{
  /* the phone lost the last commits: storage is older than the newest copy */
  const E = env(); E.TS.wr('cash.v1', { tx: big(10) }); await E.S.start({ reload() { } });
  for (let i = 0; i < 6; i++) E.TS.wr('cash.v1', { tx: big(11 + i) });
  await E.S.take('newest');
  const rev = Number(E.get('ts.rev'));
  E.set('ts.rev', String(rev - 5)); E.set('cash.v1', { tx: big(10) });  /* what the phone kept after a kill */
  E.S._t.st.started = false; await E.S.start({ reload() { } });
  const b = E.S.alerts().filter((a) => a.id === 'behind');
  eq(b.length, 1, 'a copy newer than the stored data raises "behind"');
  ok(Object.keys(E.mem.store).some((n) => n.startsWith('pin-') && n.endsWith('-behind.json')), '... and is pinned');
  const r = await E.S.restoreSnapshot(b[0].snap);
  ok(r.ok === true, 'restoring from it works');
  eq(JSON.parse(E.get('cash.v1')).tx.length, 16, 'the newer data is back (16 entries)');
}
{
  const E = env(); E.TS.wr('cash.v1', { tx: big(10) }); await E.S.start({ reload() { } }); await E.S.take('a');
  E.S._t.st.started = false; await E.S.start({ reload() { } });
  ok(!E.S.alerts().some((a) => a.id === 'behind'), 'no false alarm when storage and copy agree');
}

/* ---------- 4. restore: pin first, lock writers, roll back on failure ---------- */
{
  const E = env(); E.TS.wr('cash.v1', { tx: big(20) }); E.TS.wr('futuregoals.v1', { sessions: big(7) });
  await E.S.start({ reload: () => E.reloads.n++ }); await E.S.take('base');
  const good = Object.keys(E.mem.store).find((n) => n.startsWith('s-'));
  E.tick(1000);
  E.TS.wr('cash.v1', { tx: big(2) }); E.TS.wr('extra.v1', { stray: true });
  const epoch0 = E.get('ts.epoch');
  const r = await E.S.restoreSnapshot(good);
  ok(r.ok === true, 'restoreSnapshot succeeds');
  eq(JSON.parse(E.get('cash.v1')).tx.length, 20, 'cash is back to the copy');
  ok(E.get('extra.v1') === null, 'a full restore removes keys the copy does not have');
  ok(E.get('ts.epoch') !== epoch0, 'a full restore starts a new epoch');
  ok(!!E.get('ts.restoring'), 'the write lock is on until the reload');
  ok(E.TS.wr('cash.v1', { tx: [] }) === false, 'a screen that still holds old data cannot save over the restored data');
  eq(JSON.parse(E.get('cash.v1')).tx.length, 20, '... and the restored data is untouched');
  const pin = Object.keys(E.mem.store).find((n) => n.endsWith('-prerestore.json'));
  ok(!!pin, 'what was there before the restore was pinned');
  ok(JSON.parse(E.S._t.parseSnap(E.mem.store[pin]).keys['cash.v1']).tx.length === 2, '... with the data as it was');
  E.runTimers(); ok(E.reloads.n >= 1, 'the app reloads after a restore');
  E.S._t.st.started = false; await E.S.start({ reload() { } });
  ok(E.get('ts.restoring') === null && E.TS.wr('cash.v1', { tx: big(3) }) === true, 'after the reload the lock is gone and saving works');
}
{
  const E = env(); E.TS.wr('a.v1', { n: 1 }); E.TS.wr('b.v1', { n: 2 }); E.TS.wr('k3.v1', { n: 3 });
  await E.S.start({ reload() { } }); await E.S.take('base');
  const good = Object.keys(E.mem.store).find((n) => n.startsWith('s-'));
  E.tick(1000); E.TS.wr('a.v1', { n: 100 }); E.TS.wr('b.v1', { n: 200 }); E.TS.wr('k3.v1', { n: 300 });
  const before = JSON.stringify([...E.store].filter(([k]) => !k.startsWith('ts.')));
  E.ls.__fail = (k) => k === 'k3.v1';
  const r = await E.S.restoreSnapshot(good);
  E.ls.__fail = null;
  ok(r.ok === false, 'a restore that cannot finish says so');
  eq(JSON.stringify([...E.store].filter(([k]) => !k.startsWith('ts.'))), before, 'and leaves everything exactly as it was');
  ok(E.get('ts.restoring') === null, '... with the lock released');
}
{
  /* one damaged value, restored on its own from the copy made before the damage */
  const E = env(); E.TS.wr('cash.v1', { tx: big(50) }); E.TS.wr('futuregoals.v1', { sessions: big(9) });
  await E.S.start({ reload() { } }); await E.S.take('good');
  E.tick(60000); E.set('cash.v1', '{"tx":[{"id":1,"t":"tr');
  E.TS.rd('cash.v1');                                             /* the app reads it: quarantine + message */
  E.set('cash.v1', { tx: [] });                                   /* then starts over with defaults */
  E.tick(1000); await E.S.take('after-defaults');                 /* the shrink guard fires too */
  await E.S._t.handleDamage();
  const d = E.S.alerts().find((a) => a.id === 'damaged');
  ok(d && d.keys.includes('cash.v1') && /^pin-\d{13}-damaged\.json$/.test(d.snap), 'a "damaged" alert names the key and a copy from before it');
  const r = await E.S.restoreSnapshot(d.snap, { only: ['cash.v1'] });
  ok(r.ok === true, 'restoring just that key works');
  eq(JSON.parse(E.get('cash.v1')).tx.length, 50, 'cash is back (50 entries)');
  eq(JSON.parse(E.get('futuregoals.v1')).sessions.length, 9, 'other data was not touched');
  ok(!E.S.alerts().some((a) => a.id === 'damaged'), 'the alert is cleared');
}

/* ---------- 5. backup files ---------- */
{
  const E = env();
  E.TS.wr('cash.v1', { tx: big(12) }); E.TS.wr('hub.notes.v1', { '2026-12-01': 'a note' }); E.set('hub.tab', 'cash');
  const b = await E.S.buildBackup();
  eq(b.v, 2, 'backups are v2'); ok(!Object.keys(b.data).some((k) => k.startsWith('ts.')), 'bookkeeping keys are not in a backup');
  ok('hub.notes.v1' in b.data, 'notes and settings are');
  const text = JSON.stringify(b);
  const p = E.S.parseBackup(text);
  ok(p.ok && p.items === 3 && p.records >= 12, 'a good backup parses: ' + JSON.stringify({ items: p.items, records: p.records }));
  const t2 = JSON.parse(text); t2.data['cash.v1'] = t2.data['cash.v1'].replace('entry number 3', 'entry number X');
  ok(!E.S.parseBackup(JSON.stringify(t2)).ok, 'an edited backup fails its checksum');
  const t3 = JSON.parse(text); t3.data['cash.v1'] = '{"tx":['; t3.sum = '';
  ok(!E.S.parseBackup(JSON.stringify(t3)).ok, 'a backup with unreadable data is refused');
  ok(!E.S.parseBackup('not json').ok && !E.S.parseBackup('{"app":"other"}').ok, 'other files are refused');
  const v1 = { app: 'ts-backup', v: 1, build: '2.7.0', at: '2026-11-01', data: { 'cash.v1': '{"tx":[1,2,3]}', 'apex_profile': '{"xp":5}', 'hub.tab': 'cash' } };
  const p1 = E.S.parseBackup(JSON.stringify(v1));
  ok(p1.ok && p1.v === 1 && p1.items === 3, 'a v1 backup from before this version still restores');
  const E2 = env(); E2.TS.wr('stale.v1', { a: 1 });
  await E2.S.start({ reload() { } });
  const r = await E2.S.restoreBackup(p1);
  ok(r.ok && E2.get('stale.v1') === null && E2.get('apex_profile') === '{"xp":5}', 'restoring a v1 backup replaces everything with it');
  ok(Object.keys(E2.mem.store).some((n) => n.endsWith('-prerestore.json')), '... after pinning what was there');
}

/* ---------- 6. screenshots live in IndexedDB; backups carry them ---------- */
{
  const dbs = {};
  const fakeIDB = { open(name) {
    const req = {};
    queueMicrotask(() => {
      let db = dbs[name], fresh = !db;
      if (fresh) {
        db = dbs[name] = { stores: {}, createObjectStore(n) { db.stores[n] = new Map(); return {}; },
          transaction(n) {
            const store = db.stores[n], tx = {};
            tx.objectStore = () => ({ getAllKeys: () => ({ result: [...store.keys()] }), getAll: () => ({ result: [...store.values()] }), clear: () => { store.clear(); return {}; }, put: (v, k) => { store.set(k, v); return {}; }, get: (k) => ({ result: store.get(k) }) });
            queueMicrotask(() => queueMicrotask(() => tx.oncomplete && tx.oncomplete()));
            return tx;
          } };
      }
      req.result = db; if (fresh) req.onupgradeneeded && req.onupgradeneeded(); req.onsuccess && req.onsuccess();
    });
    return req;
  } };
  const E = env({ indexedDB: fakeIDB });
  const png = new Blob([Uint8Array.from([137, 80, 78, 71, 1, 2, 3])], { type: 'image/png' });
  const db0 = await new Promise((res) => { const q = fakeIDB.open('trc-shots'); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => res(q.result); });
  db0.stores.s.set('shot1', png);
  E.TS.wr('trading-routine-tracker.v1', { trades: [{ id: 'shot1' }] });
  const b = await E.S.buildBackup();
  ok(typeof b.idb['trc-shots'].shot1 === 'string' && b.idb['trc-shots'].shot1.startsWith('data:image/png;base64,'), 'a backup carries trade screenshots as data URLs');
  const p = E.S.parseBackup(JSON.stringify(b)); ok(p.ok && p.shots === 1, 'and a backup with screenshots parses');
  db0.stores.s.clear();
  await E.S.restoreBackup(p);
  const back = db0.stores.s.get('shot1');
  ok(back && back.size === 7 && back.type === 'image/png', 'restoring puts the screenshots back as images');
}

/* ---------- 7. where copies are kept ---------- */
{
  const calls = [], files = {};
  const FS = {
    mkdir: async (o) => { calls.push(['mkdir', o]); },
    readdir: async (o) => { calls.push(['readdir', o]); return { files: Object.keys(files).map((n) => ({ name: n, size: files[n].length, type: 'file' })) }; },
    readFile: async (o) => { calls.push(['readFile', o]); return { data: files[o.path.split('/').pop()] }; },
    writeFile: async (o) => { calls.push(['writeFile', o]); files[o.path.split('/').pop()] = o.data; },
    deleteFile: async (o) => { calls.push(['deleteFile', o]); delete files[o.path.split('/').pop()]; },
  };
  const E = env({ plugins: { Filesystem: FS } });
  E.S._t.st.ad = null;
  E.TS.wr('cash.v1', { tx: big(5) }); await E.S.start({ reload() { } });
  const r = await E.S.take('fs');
  ok(r.name && Object.keys(files).length === 1, 'with the file plugin, copies are written as files');
  const w = calls.find((c) => c[0] === 'writeFile')[1];
  ok(w.directory === 'DATA' && w.encoding === 'utf8' && w.path.startsWith('snapshots/s-'), 'in the app-private DATA folder, utf8, under snapshots/');
  eq((await E.S.list()).length, 1, 'list() sees the file');
  const E2 = env({ plugins: { Filesystem: { mkdir: async () => { throw new Error('no'); }, readdir: async () => { throw new Error('no'); } } } });
  E2.S._t.st.ad = null; E2.TS.wr('cash.v1', { tx: big(2) });
  await E2.S.start({ reload() { } });
  const r2 = await E2.S.take('broken');
  ok(r2.error && true, 'a broken file plugin makes take() report an error instead of throwing: ' + JSON.stringify(r2));
}

/* ---------- 7b. delete all copies ---------- */
{
  const E = env(); E.TS.wr('cash.v1', { tx: big(60) }); E.TS.wr('secret.v1', { note: 'private ' + 'q'.repeat(3000) });
  await E.S.start({ reload() { } }); await E.S.take('a');
  E.tick(1000); E.TS.wr('cash.v1', { tx: [] }); await E.S.take('shrinks');          /* leaves a pin and an alert */
  ok(Object.keys(E.mem.store).some((n) => n.startsWith('pin-')) && E.S.alerts().length > 0, 'setup: a pin and an alert exist');
  const r = await E.S.forgetAll();
  ok(r.ok && r.fresh, 'forgetAll succeeds and makes a fresh copy');
  const names = Object.keys(E.mem.store);
  eq(names.length, 1, 'only the fresh copy is left'); ok(names[0].startsWith('s-'), '... and it is a normal copy, not a pin');
  eq(E.S.alerts().length, 0, 'alerts that pointed at deleted copies are cleared');
  ok(E.get('secret.v1') !== null && JSON.parse(E.get('cash.v1')).tx.length === 0, 'the live data is untouched');
}
/* ---------- 8. the meter ---------- */
{
  const E = env(); E.set('a', 'x'.repeat(250000));
  const u = E.S.usage(); eq(u.pct, 5, 'usage() reports 5% for 250 000 of 5 000 000 characters'); eq(u.top[0][0], 'a', '... and names the biggest key');
}

console.log(`${passed + failed} checks, ${failed} problems`);
process.exit(failed ? 1 : 0);
