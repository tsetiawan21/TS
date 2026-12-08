/* TS safety net (v2.8). The hub runs it; Today shows it.
   What it does
   - keeps rolling copies of your data in the app's private files (or in IndexedDB where there is no file plugin)
   - notices the ways data goes missing: the phone lost the last writes, the storage came back empty,
     a value shrank suddenly, a value could not be read
   - restores from a copy or from a backup file. It saves what is there now first, and it blocks every screen from
     writing while it works, so a screen holding old data cannot save it over the restored data
   It never deletes your data. The only thing that deletes copies is TS.erase(), on purpose, so "erase" really erases.
   Plain local storage keeps working exactly as before; this layer only adds copies and warnings. */
(function (g) {
  'use strict';
  var T = g.TS;
  if (!T) return;

  var DIR = 'snapshots';
  var NEWEST = 4, DAYS = 14, PIN_DAYS = 30, PINS_MAX = 6, DEBOUNCE = 5000, MIN_GAP = 20000, BUDGET = 5000000, LOCKMS = 15000;
  var st = { ad: null, cache: null, busy: false, again: false, lastAt: 0, lastErr: '', timer: 0, started: false, fails: {}, subs: [], reload: null };

  /* ---------- tiny helpers ---------- */
  function lget(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function ldel(k) { try { localStorage.removeItem(k); } catch (e) { } }
  function lkeys() { var a = []; try { for (var i = 0; i < localStorage.length; i++) a.push(localStorage.key(i)); } catch (e) { } return a; }
  function jget(k, d) { try { var v = JSON.parse(lget(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }
  function jset(k, v) { return lset(k, JSON.stringify(v)); }
  function now() { return Date.now(); }
  function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
  function userKeys() { return lkeys().filter(function (k) { return k.indexOf('ts.') !== 0; }); }
  function dataKeys() { return userKeys().filter(function (k) { return k.indexOf('hub.') !== 0; }); }
  function volatile(k) { return /^hub\.(tab|celebrated|lastBackup)$/.test(k) || /\.tab$/.test(k); }
  function looksJSON(s) { return /^\s*[\[{]/.test(s); }
  function newEpoch() { return now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function revNow() { return parseInt(lget('ts.rev'), 10) || 0; }
  function locked() { var t = Number(lget('ts.restoring')); return !!t && now() - t <= LOCKMS; }
  async function quiet(fn) { try { return await fn(); } catch (e) { return null; } }
  function count(v) {
    if (Array.isArray(v)) return v.length;
    var n = 0;
    if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { if (Array.isArray(v[k])) n += v[k].length; });
    return n;
  }
  /* a 53-bit hash: not security, just "is this file whole and unedited" */
  function hash(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  function sumOf(map) {
    var parts = [];
    Object.keys(map).sort().forEach(function (k) { var v = map[k]; parts.push(k.length + ':' + k + v.length + ':' + v); });
    return hash(parts.join('|'));
  }

  /* ---------- where copies live ---------- */
  function fsAdapter(FS) {
    var d = 'DATA';
    return {
      name: 'file',
      list: async function () {
        try { await FS.mkdir({ path: DIR, directory: d, recursive: true }); } catch (e) { }
        var r = await FS.readdir({ path: DIR, directory: d });
        return (r.files || []).map(function (f) { return typeof f === 'string' ? { name: f, size: 0 } : { name: f.name, size: f.size || 0 }; });
      },
      read: async function (n) { var r = await FS.readFile({ path: DIR + '/' + n, directory: d, encoding: 'utf8' }); return typeof r.data === 'string' ? r.data : String(r.data); },
      write: async function (n, t) { await FS.writeFile({ path: DIR + '/' + n, data: t, directory: d, encoding: 'utf8', recursive: true }); },
      remove: async function (n) { await FS.deleteFile({ path: DIR + '/' + n, directory: d }); }
    };
  }
  function idbAdapter() {
    var dbp = null;
    function open() {
      return dbp || (dbp = new Promise(function (res, rej) {
        var q = indexedDB.open('ts-safe', 1);
        q.onupgradeneeded = function () { q.result.createObjectStore('f'); };
        q.onsuccess = function () { res(q.result); };
        q.onerror = function () { rej(q.error); };
      }));
    }
    function run(mode, fn) {
      return open().then(function (db) {
        return new Promise(function (res, rej) {
          var t = db.transaction('f', mode), r = fn(t.objectStore('f'));
          t.oncomplete = function () { res(r && r.result); };
          t.onerror = t.onabort = function () { rej(t.error || new Error('abort')); };
        });
      });
    }
    return {
      name: 'browser',
      list: async function () { var ks = await run('readonly', function (s) { return s.getAllKeys(); }); return (ks || []).map(function (n) { return { name: n, size: 0 }; }); },
      read: async function (n) { var v = await run('readonly', function (s) { return s.get(n); }); if (typeof v !== 'string') throw new Error('missing'); return v; },
      write: function (n, t) { return run('readwrite', function (s) { return s.put(t, n); }); },
      remove: function (n) { return run('readwrite', function (s) { return s.delete(n); }); }
    };
  }
  function memAdapter(store) {
    store = store || {};
    return {
      name: 'memory', store: store,
      list: async function () { return Object.keys(store).map(function (n) { return { name: n, size: store[n].length }; }); },
      read: async function (n) { if (!(n in store)) throw new Error('missing'); return store[n]; },
      write: async function (n, t) { store[n] = t; },
      remove: async function (n) { delete store[n]; }
    };
  }
  async function ad() {
    if (st.ad) return st.ad;
    var FS = T.plug && T.plug('Filesystem');
    if (FS) { try { var a = fsAdapter(FS); await a.list(); st.ad = a; return a; } catch (e) { } }
    st.ad = idbAdapter();
    return st.ad;
  }

  /* ---------- copies ---------- */
  function isSnap(n) { return /^s-\d{13}\.json$/.test(n); }
  function isPin(n) { return /^pin-\d{13}-[a-z]+\.json$/.test(n); }
  function msOf(n) { return Number(n.replace(/^(s|pin)-/, '').slice(0, 13)); }
  function dayOf(ms) { var d = new Date(ms); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }

  function collect(prev) {
    var keys = {}, carried = [], damaged = [], records = 0, bytes = 0;
    userKeys().forEach(function (k) {
      var raw = lget(k);
      if (raw == null || volatile(k)) return;
      if (looksJSON(raw)) {
        var v;
        try { v = JSON.parse(raw); } catch (e) {
          damaged.push(k);
          if (prev && prev.keys && typeof prev.keys[k] === 'string') { keys[k] = prev.keys[k]; carried.push(k); }
          return;
        }
        records += count(v);
      }
      keys[k] = raw; bytes += raw.length;
    });
    return { keys: keys, carried: carried, damaged: damaged, records: records, bytes: bytes };
  }
  function frame(C, ms) {
    var o = {
      app: 'ts-snap', v: 1, build: g.TS_BUILD || 'dev', at: new Date(ms || now()).toISOString(), ms: ms || now(),
      epoch: lget('ts.epoch') || '', rev: revNow(), keys: C.keys,
      meta: { keys: Object.keys(C.keys).length, bytes: C.bytes, records: C.records }
    };
    if (C.carried && C.carried.length) o.carried = C.carried;
    o.sum = sumOf(C.keys);
    return o;
  }
  function parseSnap(text) {
    if (typeof text !== 'string') return null;
    try {
      var o = JSON.parse(text);
      if (!o || o.app !== 'ts-snap' || !o.keys || typeof o.keys !== 'object') return null;
      for (var k in o.keys) if (typeof o.keys[k] !== 'string') return null;
      if (o.sum !== sumOf(o.keys)) return null;
      return o;
    } catch (e) { return null; }
  }
  function same(a, b) {
    var ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (var i = 0; i < ka.length; i++) if (a[ka[i]] !== b[ka[i]]) return false;
    return true;
  }
  /* keys whose value dropped to under 30% of what it was (and was not tiny): a bug or a bad write, not a normal edit */
  function shrunk(before, after) {
    var out = [];
    Object.keys(before).forEach(function (k) {
      if (volatile(k) || before[k].length < 2000) return;
      if (!(k in after) || after[k].length < before[k].length * 0.3) out.push(k);
    });
    return out;
  }
  async function listNames(A) { return (await A.list()).map(function (f) { return f.name; }); }
  async function latest(A, before) {
    var names = (await listNames(A)).filter(isSnap).sort().reverse();
    for (var i = 0, tried = 0; i < names.length && tried < 6; i++) {
      if (before && msOf(names[i]) >= before) continue;
      if (!before && st.cache && st.cache.name === names[i] && st.cache.ad === A) return st.cache.hit;
      tried++;
      var s = parseSnap(await quiet(function () { return A.read(names[i]); }));
      if (s) {
        var hit = { name: names[i], snap: s };
        if (!before) st.cache = { name: names[i], ad: A, hit: hit };
        return hit;
      }
    }
    return null;
  }
  async function pin(A, L, why) {
    if (!L) return '';
    var name = 'pin-' + pad(L.snap.ms, 13) + '-' + why + '.json';
    if ((await listNames(A)).indexOf(name) < 0) await A.write(name, await A.read(L.name));
    return name;
  }
  async function writePin(A, keysMap, why) {
    var C = { keys: {}, carried: [], bytes: 0, records: 0 };
    Object.keys(keysMap).forEach(function (k) { C.keys[k] = keysMap[k]; C.bytes += keysMap[k].length; });
    var snap = frame(C), name = 'pin-' + pad(snap.ms, 13) + '-' + why + '.json';
    await A.write(name, JSON.stringify(snap));
    return name;
  }
  async function prune(A) {
    var names = await listNames(A), keep = {}, days = {};
    var snaps = names.filter(isSnap).sort().reverse();
    snaps.slice(0, NEWEST).forEach(function (n) { keep[n] = 1; });
    snaps.forEach(function (n) {
      var ms = msOf(n), d = dayOf(ms);
      if ((now() - ms) / 864e5 <= DAYS && !days[d]) { days[d] = 1; keep[n] = 1; }
    });
    for (var i = 0; i < snaps.length; i++) if (!keep[snaps[i]]) await quiet(function () { return A.remove(snaps[i]); });
    var pins = names.filter(isPin).sort().reverse();
    for (var j = 0; j < pins.length; j++) {
      if (j >= PINS_MAX || (now() - msOf(pins[j])) / 864e5 > PIN_DAYS) await quiet(function () { return A.remove(pins[j]); });
    }
  }
  /* erase asked the copies to forget: drop every copy, then the next one is written without the erased data */
  async function runPurge(A) {
    var p = jget('ts.purge', []);
    if (!Array.isArray(p) || !p.length) return false;
    var names = await listNames(A);
    for (var i = 0; i < names.length; i++) if (isSnap(names[i]) || isPin(names[i])) await quiet(function () { return A.remove(names[i]); });
    ldel('ts.purge'); st.cache = null;
    drop('shrink'); drop('behind'); drop('empty');
    return true;
  }

  async function take(why) {
    if (locked()) return { skipped: 'restoring' };
    if (!dataKeys().length) return { skipped: 'empty' };
    if (!lget('ts.epoch')) return { skipped: 'waiting' };
    if (st.busy) { st.again = true; return { skipped: 'busy' }; }
    st.busy = true;
    try {
      var A = await ad();
      await runPurge(A);
      var L = await latest(A), epoch = lget('ts.epoch');
      var prev = L && L.snap.epoch === epoch ? L.snap : null;
      var C = collect(prev);
      if (prev && same(prev.keys, C.keys)) { st.lastAt = now(); st.lastErr = ''; return { unchanged: true }; }
      var sus = prev ? shrunk(prev.keys, C.keys) : [], pinned = '';
      if (sus.length) pinned = await pin(A, L, 'shrink');
      var snap = frame(C);
      if (sus.length) snap.suspect = sus;
      var name = 's-' + pad(snap.ms, 13) + '.json';
      await A.write(name, JSON.stringify(snap));
      if (!parseSnap(await A.read(name))) throw new Error('the copy did not verify');
      st.lastAt = now(); st.lastErr = '';
      await prune(A);
      if (sus.length) raise({ id: 'shrink', keys: sus, snap: pinned, ms: L.snap.ms });
      return { name: name, records: snap.meta.records, why: why || '' };
    } catch (e) {
      st.lastErr = String((e && e.message) || e);
      return { error: st.lastErr };
    } finally {
      st.busy = false;
      if (st.again) { st.again = false; schedule(); }
    }
  }
  function schedule(soon) {
    if (g.__DEMO__) return;
    clearTimeout(st.timer);
    var wait = soon ? 800 : Math.max(DEBOUNCE, MIN_GAP - (now() - st.lastAt));
    st.timer = setTimeout(function () { take('change'); }, wait);
  }
  function flush() { clearTimeout(st.timer); return take('hidden'); }

  /* ---------- alerts: what the person should know about ---------- */
  function emit() { var a = alerts(); st.subs.forEach(function (f) { try { f(a); } catch (e) { } }); }
  function raise(a) {
    var list = jget('ts.alerts', []).filter(function (x) { return x.id !== a.id; });
    a.at = now(); list.push(a); jset('ts.alerts', list); emit();
  }
  function drop(id) {
    var list = jget('ts.alerts', []), left = list.filter(function (x) { return x.id !== id; });
    if (left.length !== list.length) { if (left.length) jset('ts.alerts', left); else ldel('ts.alerts'); emit(); }
  }
  function hubInst() { try { var p = g.parent; if (p && p !== g && p.TSSafe && p.TSSafe !== api) return p.TSSafe; } catch (e) { } return null; }
  function alerts() {
    var h = hubInst();
    if (h) return h.alerts();
    var out = jget('ts.alerts', []).slice();
    Object.keys(st.fails).forEach(function (k) { out.push({ id: 'fail', key: k, at: st.fails[k] }); });
    return out;
  }
  function dismiss(id) {
    var h = hubInst();
    if (h) return h.dismiss(id);
    if (id === 'damaged') lset('ts.damage.ack', String(now()));
    if (id === 'empty' && !lget('ts.epoch')) lset('ts.epoch', newEpoch());
    if (id === 'fail') st.fails = {};
    drop(id);
  }
  function report(d) {
    var h = hubInst();
    if (h) return h.report(d);
    if (!d || !d.hubStore) return;
    if (d.hubStore === 'fail') st.fails[d.key] = now();
    else if (d.hubStore === 'ok') delete st.fails[d.key];
    else if (d.hubStore === 'damaged') { handleDamage(); return; }
    else if (d.hubStore === 'purge') { schedule(true); return; }
    emit();
  }
  /* a value that would not parse: keep the newest copy from BEFORE the damage, because later copies may already hold defaults */
  async function handleDamage() {
    var log = jget('ts.damage', []), ack = Number(lget('ts.damage.ack')) || 0;
    var fresh = log.filter(function (x) { return x.at > ack; });
    if (!fresh.length) { drop('damaged'); return; }
    var ks = [], first = fresh[0].at;
    fresh.forEach(function (x) { if (ks.indexOf(x.k) < 0) ks.push(x.k); if (x.at < first) first = x.at; });
    var cur = jget('ts.alerts', []).filter(function (x) { return x.id === 'damaged'; })[0];
    if (cur && cur.keys.join() === ks.join()) return;
    var nm = '';
    try { var A = await ad(), L = await latest(A, first); nm = L ? await pin(A, L, 'damaged') : ''; } catch (e) { }
    raise({ id: 'damaged', keys: ks, snap: nm });
  }

  /* ---------- restore ---------- */
  async function applyRestore(plan) {
    var before = {};
    userKeys().forEach(function (k) { var v = lget(k); if (v != null) before[k] = v; });
    var pinned = ''; st.cache = null;
    try { pinned = await writePin(await ad(), before, 'prerestore'); } catch (e) { }
    if (!lset('ts.restoring', String(now()))) return { ok: false, why: 'The phone has no free storage left. Free some space and try again.' };
    var only = plan.only && plan.only.length ? plan.only : null;
    try {
      if (!only) Object.keys(before).forEach(function (k) { if (!(k in plan.keys)) ldel(k); });
      (only || Object.keys(plan.keys)).forEach(function (k) {
        if (!(k in plan.keys) || lget(k) === plan.keys[k]) return;
        if (!lset(k, plan.keys[k])) throw new Error('write failed');
      });
    } catch (e) {
      /* put back exactly what was there, touching only what differs, so one stubborn key cannot cost the others */
      var cur = {};
      userKeys().forEach(function (k) { cur[k] = lget(k); });
      Object.keys(cur).forEach(function (k) { if (!(k in before)) ldel(k); });
      Object.keys(before).forEach(function (k) { if (cur[k] !== before[k]) lset(k, before[k]); });
      ldel('ts.restoring');
      return { ok: false, why: 'The restore could not finish, so nothing was changed.' };
    }
    if (!only) { lset('ts.epoch', newEpoch()); ldel('ts.alerts'); }
    else { drop('damaged'); }
    lset('ts.damage.ack', String(now()));
    lset('ts.rev', String(revNow() + 1));
    var warn = '';
    if (plan.idb) { try { await loadShots(plan.idb); } catch (e) { warn = 'Screenshots could not be restored.'; } }
    var go = st.reload || function () { try { (g.parent !== g ? g.parent : g).location.reload(); } catch (e) { try { g.location.reload(); } catch (e2) { } } };
    setTimeout(go, 200);
    return { ok: true, keys: only ? only.length : Object.keys(plan.keys).length, pin: pinned, warn: warn };
  }
  async function restoreSnapshot(name, opts) {
    try {
      var A = await ad(), s = parseSnap(await A.read(name));
      if (!s) return { ok: false, why: 'That copy is damaged, so it was not used.' };
      var only = opts && opts.only ? opts.only.filter(function (k) { return k in s.keys; }) : null;
      if (opts && opts.only && !only.length) return { ok: false, why: 'That copy does not hold this data.' };
      return await applyRestore({ keys: s.keys, only: only });
    } catch (e) { return { ok: false, why: 'That copy could not be read.' }; }
  }
  /* "delete all copies": for when something should be gone from the copies too. The data itself is not touched. */
  async function forgetAll() {
    try {
      var A = await ad(), names = await listNames(A);
      for (var i = 0; i < names.length; i++) if (isSnap(names[i]) || isPin(names[i])) await quiet(function () { return A.remove(names[i]); });
      st.cache = null; ldel('ts.alerts'); ldel('ts.purge');
      if (!lget('ts.epoch')) lset('ts.epoch', newEpoch());
      emit();
      var r = await take('forgot');
      return { ok: true, fresh: !!(r && r.name) };
    } catch (e) { return { ok: false, why: String((e && e.message) || e) }; }
  }
  async function list() {
    var A = await ad();
    return (await A.list()).filter(function (f) { return isSnap(f.name) || isPin(f.name); }).map(function (f) {
      return { name: f.name, ms: msOf(f.name), size: f.size || 0, kind: isPin(f.name) ? 'pin' : 'copy', why: isPin(f.name) ? f.name.replace(/^pin-\d{13}-/, '').replace(/\.json$/, '') : '' };
    }).sort(function (a, b) { return b.ms - a.ms; });
  }

  /* ---------- trade screenshots live in IndexedDB; backups carry them, rolling copies do not (too big) ---------- */
  function shotsDB() {
    return new Promise(function (res, rej) {
      var q = indexedDB.open('trc-shots', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('s'); };
      q.onsuccess = function () { res(q.result); };
      q.onerror = function () { rej(q.error); };
    });
  }
  function blobToURL(b) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsDataURL(b); }); }
  function urlToBlob(u) {
    var m = /^data:([^;,]*)(;base64)?,(.*)$/.exec(u);
    if (!m) throw new Error('bad image');
    var bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: m[1] || 'application/octet-stream' });
  }
  async function dumpShots() {
    if (typeof indexedDB === 'undefined') return {};
    try {
      var db = await shotsDB();
      var pair = await new Promise(function (res, rej) {
        var t = db.transaction('s', 'readonly'), s = t.objectStore('s'), k = s.getAllKeys(), v = s.getAll();
        t.oncomplete = function () { res([k.result, v.result]); };
        t.onerror = function () { rej(t.error); };
      });
      var out = {};
      for (var i = 0; i < pair[0].length; i++) { var b = pair[1][i]; if (b && typeof b !== 'string') out[String(pair[0][i])] = await blobToURL(b); else if (typeof b === 'string') out[String(pair[0][i])] = b; }
      return out;
    } catch (e) { return {}; }
  }
  async function loadShots(map) {
    if (typeof indexedDB === 'undefined') return;
    var db = await shotsDB(), ks = Object.keys(map), blobs = ks.map(function (k) { return urlToBlob(map[k]); });
    await new Promise(function (res, rej) {
      var t = db.transaction('s', 'readwrite'), s = t.objectStore('s');
      s.clear();
      ks.forEach(function (k, i) { s.put(blobs[i], k); });
      t.oncomplete = res; t.onerror = t.onabort = function () { rej(t.error); };
    });
  }

  /* ---------- backup files (v2: same shape as v1, plus screenshots and a checksum; v1 files still restore) ---------- */
  async function buildBackup() {
    var data = {};
    userKeys().forEach(function (k) { var v = lget(k); if (v != null) data[k] = v; });
    var shots = await dumpShots();
    return { app: 'ts-backup', v: 2, build: g.TS_BUILD || 'dev', at: new Date().toISOString(), data: data, idb: { 'trc-shots': shots }, sum: sumOf(data) + '.' + sumOf(shots) };
  }
  function parseBackup(text) {
    var o;
    try { o = JSON.parse(text); } catch (e) { return { ok: false, why: 'That file is not a TS backup.' }; }
    if (!o || o.app !== 'ts-backup' || !o.data || typeof o.data !== 'object') return { ok: false, why: 'That file is not a TS backup.' };
    var keys = {}, records = 0, bytes = 0, bad = '';
    Object.keys(o.data).forEach(function (k) {
      if (k.indexOf('ts.') === 0) return;
      var raw = o.data[k];
      if (typeof raw !== 'string') { bad = bad || k; return; }
      if (looksJSON(raw)) { try { records += count(JSON.parse(raw)); } catch (e) { bad = bad || k; return; } }
      keys[k] = raw; bytes += raw.length;
    });
    if (bad) return { ok: false, why: 'This backup has damaged data (' + bad + '), so it was not used.' };
    var shots = (o.idb && o.idb['trc-shots'] && typeof o.idb['trc-shots'] === 'object') ? o.idb['trc-shots'] : null;
    if (o.v >= 2 && o.sum) {
      var allData = {}; Object.keys(o.data).forEach(function (k) { allData[k] = o.data[k]; });
      if (o.sum !== sumOf(allData) + '.' + sumOf(shots || {})) return { ok: false, why: 'This backup file is incomplete or was changed, so it was not used.' };
    }
    if (!Object.keys(keys).length) return { ok: false, why: 'This backup holds no data.' };
    return { ok: true, v: o.v || 1, at: o.at || '', build: o.build || '', keys: keys, idb: shots, items: Object.keys(keys).length, records: records, kb: Math.round(bytes / 1024), shots: shots ? Object.keys(shots).length : 0 };
  }
  function restoreBackup(p) { return applyRestore({ keys: p.keys, idb: p.idb || null }); }

  /* ---------- how full is the phone's storage for this app ---------- */
  function usage() {
    var n = 0, big = [];
    lkeys().forEach(function (k) { var c = k.length + (lget(k) || '').length; n += c; big.push([k, c]); });
    big.sort(function (a, b) { return b[1] - a[1]; });
    return { chars: n, budget: BUDGET, pct: Math.round(n / BUDGET * 100), top: big.slice(0, 3) };
  }

  /* ---------- start (hub only) ---------- */
  async function start(opts) {
    if (st.started || g.__DEMO__) return;
    st.started = true;
    st.reload = opts && opts.reload || null;
    ldel('ts.restoring'); /* a restore that finished (or died) before this launch is over */
    var hadData = dataKeys().length > 0, epoch = lget('ts.epoch');
    try {
      var A = await ad(), L = await latest(A);
      if (!epoch) {
        if (hadData || !L) lset('ts.epoch', newEpoch());
        else { raise({ id: 'empty', snap: await pin(A, L, 'empty'), ms: L.snap.ms, records: L.snap.meta && L.snap.meta.records }); }
      } else if (L && L.snap.epoch === epoch && L.snap.rev > revNow()) {
        raise({ id: 'behind', snap: await pin(A, L, 'behind'), ms: L.snap.ms, records: L.snap.meta && L.snap.meta.records });
      }
    } catch (e) { st.lastErr = String((e && e.message) || e); if (!lget('ts.epoch') && hadData) lset('ts.epoch', newEpoch()); }
    handleDamage();
    try {
      g.addEventListener('storage', function (e) {
        if (e.key === 'ts.purge') { schedule(true); return; }
        if (e.key === 'ts.damage') { handleDamage(); return; }
        if (e.key && e.key.indexOf('ts.') === 0) return;
        if (e.key && volatile(e.key)) return;
        schedule();
      });
      g.document.addEventListener('visibilitychange', function () { if (g.document.visibilityState === 'hidden') flush(); });
      g.addEventListener('pagehide', flush);
      var AP = T.plug && T.plug('App');
      if (AP && AP.addListener) AP.addListener('appStateChange', function (s) { if (s && s.isActive === false) flush(); });
    } catch (e) { }
    st.timer = setTimeout(function () { take('start'); }, 3000);
    emit();
  }

  var api = {
    start: start, list: list, restoreSnapshot: restoreSnapshot,
    take: function (why) { var h = hubInst(); return h ? h.take(why) : take(why); },
    forgetAll: function () { var h = hubInst(); return h ? h.forgetAll() : forgetAll(); },
    flush: function () { var h = hubInst(); return h ? h.flush() : flush(); },
    buildBackup: buildBackup, parseBackup: parseBackup, restoreBackup: restoreBackup, usage: usage,
    alerts: alerts, dismiss: dismiss, report: report, onChange: function (f) { st.subs.push(f); },
    status: function () { var h = hubInst(); return h ? h.status() : { adapter: st.ad ? st.ad.name : '', lastAt: st.lastAt, lastErr: st.lastErr }; },
    _t: { st: st, take: take, forgetAll: forgetAll, mem: memAdapter, fs: fsAdapter, useAdapter: function (a) { st.ad = a; }, hash: hash, sumOf: sumOf, collect: collect, parseSnap: parseSnap, latest: latest, handleDamage: handleDamage, dumpShots: dumpShots, loadShots: loadShots, schedule: schedule }
  };
  g.TSSafe = api;
})(window);
