// UI smoke test for the data-safety screens (dev tool, not part of the CI gate).
// It loads the real hub and the real Today page in jsdom and clicks through the safety card and the alert bar.
// Needs jsdom, which the app itself does not use:   npm i --no-save jsdom      (or: JSDOM_PATH=/path/to/node_modules/jsdom)
// Run: node scripts/ui-smoke.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const www = path.join(root, 'www');
const require = createRequire(import.meta.url);
let jsdom;
try { jsdom = require(process.env.JSDOM_PATH || 'jsdom'); } catch (e) { console.error('jsdom is not installed. Run: npm i --no-save jsdom'); process.exit(2); }
const { JSDOM, ResourceLoader, VirtualConsole } = jsdom;

let passed = 0, failed = 0;
const ok = (c, m) => { if (c) passed++; else { failed++; console.error('FAIL  ' + m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 1500) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await wait(15); } return false; };

class Loader extends ResourceLoader {
  constructor(blockApps) { super(); this.blockApps = blockApps; }
  fetch(url) {
    const u = new URL(url);
    if (u.origin !== 'https://localhost') return Promise.reject(new Error('blocked ' + url));
    if (this.blockApps && u.pathname.startsWith('/apps/')) return Promise.resolve(Buffer.from('<!doctype html><title>x</title>'));
    const p = path.join(www, decodeURIComponent(u.pathname));
    return fs.existsSync(p) ? Promise.resolve(fs.readFileSync(p)) : Promise.reject(new Error('404 ' + u.pathname));
  }
}
async function open(page, o = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) errors.push(e.message); });
  vc.on('error', (...a) => errors.push(a.join(' ')));
  const dom = new JSDOM(fs.readFileSync(path.join(www, page), 'utf8'), {
    url: 'https://localhost/' + page, runScripts: 'dangerously', resources: new Loader(!!o.blockApps), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.confirm = () => true; w.scrollTo = () => { }; w.Element.prototype.scrollIntoView = () => { };
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() { }, addListener() { } }));
      w.__confirms = [];
      w.confirm = (m) => { w.__confirms.push(m); return true; };
      for (const [k, v] of Object.entries(o.seed || {})) w.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      if (o.plugins) w.Capacitor = { Plugins: o.plugins };
    },
  });
  await new Promise((r) => (dom.window.document.readyState === 'complete' ? r() : dom.window.addEventListener('load', r)));
  await wait(30);
  return { dom, w: dom.window, d: dom.window.document, errors };
}
const click = (w, sel) => { const el = w.document.querySelector(sel); if (!el) return false; el.click(); return true; };
const text = (w, sel) => (w.document.querySelector(sel) || {}).textContent || '';

/* ------------------------------------------------------------------ Today: the Data safety card */
{
  const written = [];
  const plugins = {
    Filesystem: {
      writeFile: async (o) => { written.push(o); return { uri: 'file:///cache/' + o.path }; },
      mkdir: async () => { throw new Error('no folder plugin in this test'); }, readdir: async () => { throw new Error('x'); },
    },
    Share: { share: async (o) => { written.push({ shared: o }); } },
  };
  const T = await open('apps/today/index.html', { plugins, seed: { 'futuregoals.v1': { sessions: [] }, 'cash.v1': { v: 1 } } });
  const { w, d } = T;
  ok(T.errors.length === 0, 'Today loads without script errors: ' + T.errors.join(' | ').slice(0, 300));
  const S = w.TSSafe;
  ok(!!S, 'Today loads the safety layer');
  S._t.useAdapter(S._t.mem());
  const reloads = { n: 0 }; S._t.st.reload = () => reloads.n++;
  await S.start({ reload: () => reloads.n++ });
  w.dispatchEvent(new w.MessageEvent('message', { data: { hubRefresh: 1 } }));
  ok(await until(() => d.getElementById('safety')), 'the Data safety card is on Today');
  ok(/Data safety/.test(text(w, '#safety')) && /No copy yet|none yet/.test(text(w, '#safety')), 'it starts with "No copy yet" ');

  /* make a copy from the button */
  ok(click(w, '[data-do="snap"]'), 'the "Make a copy now" button exists');
  ok(await until(() => Object.keys(S._t.st.ad.store).some((n) => /^s-\d{13}\.json$/.test(n))), 'clicking it writes a safety copy');
  ok(await until(() => /Last copy/.test(text(w, '#safety'))), 'the card now says when the last copy was made');
  const copies0 = Object.keys(S._t.st.ad.store).length;

  /* the list of copies and a restore */
  w.TS.wr('cash.v1', { v: 2, changed: true });
  click(w, '[data-do="copies"]');
  ok(await until(() => d.querySelector('#safety .cp')), 'the copies list opens');
  const name = d.querySelector('#safety [data-do="rs"]').getAttribute('data-n');
  d.querySelector('#safety [data-do="rs"]').click();
  ok(await until(() => reloads.n >= 1, 2000), 'restoring a copy asks to confirm, restores, and reloads');
  ok(w.__confirms.some((m) => /Replace ALL current data/.test(m) && /saved first/.test(m)), 'the confirm tells the person the current data is saved first');
  ok(JSON.parse(w.localStorage.getItem('cash.v1')).v === 1, 'the data is back as it was in the copy');
  ok(Object.keys(S._t.st.ad.store).some((n) => /-prerestore\.json$/.test(n)), 'what was there before is pinned');
  w.localStorage.removeItem('ts.restoring');

  /* alerts: damaged -> restore just that key */
  S._t.st.ad.store = S._t.st.ad.store; const real = Object.keys(S._t.st.ad.store).find((n) => /^s-/.test(n));
  w.localStorage.setItem('cash.v1', '{"v":9,"x":'); w.TS.rd('cash.v1'); w.localStorage.setItem('cash.v1', '{"v":3}');
  const before = reloads.n;
  w.localStorage.setItem('ts.alerts', JSON.stringify([{ id: 'damaged', keys: ['cash.v1'], snap: real, at: Date.now() }]));
  w.dispatchEvent(new w.StorageEvent('storage', { key: 'ts.alerts' }));
  ok(await until(() => /could not be read/.test(text(w, '#safety'))), 'a damaged-data alert shows on the card');
  ok(/Restore Cash/.test(text(w, '#safety')), '... naming the data in plain words (Cash), not the storage key');
  click(w, '#safety [data-do="rk"]');
  ok(await until(() => reloads.n > before, 2000), 'restoring just that data works');
  ok(JSON.parse(w.localStorage.getItem('cash.v1')).v === 1, '... and put the old value back');
  w.localStorage.removeItem('ts.restoring');

  /* delete all copies */
  ok(Object.keys(S._t.st.ad.store).length > 1, 'setup: more than one copy exists');
  ok(click(w, '#safety [data-do="forget"]'), 'the "Delete all copies" button exists');
  ok(await until(() => Object.keys(S._t.st.ad.store).length === 1), 'deleting all copies leaves one fresh copy');
  ok(w.__confirms.some((m) => /Delete every safety copy/.test(m)), 'and it asked first');
  /* write failure alert (in memory, from the hub) and dismiss */
  S.report({ hubStore: 'fail', key: 'futuregoals.v1' });
  w.dispatchEvent(new w.MessageEvent('message', { data: { hubRefresh: 1 } }));
  ok(await until(() => /could not save a change/.test(text(w, '#safety'))), 'a failed save shows on the card');
  ok(/Export backup/.test(text(w, '#safety')), '... with an Export backup button');
  click(w, '#safety [data-do="dis"][data-id="fail"]');
  ok(await until(() => !/could not save a change/.test(text(w, '#safety'))), 'and it can be dismissed');

  /* export: through the file + share plugins, and what it writes must be a backup that parses */
  written.length = 0;
  ok(click(w, '[data-do="export"]'), 'the Export backup button exists');
  ok(await until(() => written.some((x) => x.shared)), 'export writes a file and opens the share sheet');
  const file = written.find((x) => x.data);
  const parsed = S.parseBackup(file.data);
  ok(parsed.ok && parsed.v === 2 && /^ts-backup-\d{4}-\d{2}-\d{2}\.json$/.test(file.path), 'the file is a v2 backup named by date: ' + file.path);
  ok(w.localStorage.getItem('hub.lastBackup') != null, 'the "last backup" time is recorded');

  /* import: a v1 file from the old version */
  const v1 = JSON.stringify({ app: 'ts-backup', v: 1, build: '2.7.0', at: '2026-11-01T10:00:00Z', data: { 'cash.v1': '{"v":77}' } });
  const input = d.getElementById('imp');
  ok(!!input, 'the import input exists');
  Object.defineProperty(input, 'files', { value: [new w.File([v1], 'old.json', { type: 'application/json' })], configurable: true });
  const rb = reloads.n; input.dispatchEvent(new w.Event('change', { bubbles: true }));
  ok(await until(() => reloads.n > rb, 2500), 'importing an old (v1) backup restores it');
  ok(JSON.parse(w.localStorage.getItem('cash.v1')).v === 77, '... with its data');
  w.localStorage.removeItem('ts.restoring');
  ok(T.errors.length === 0, 'no script errors during the whole Today session: ' + T.errors.join(' | ').slice(0, 300));
  T.dom.window.close();
}

/* ------------------------------------------------------------------ the hub: alert bar */
{
  const H = await open('index.html', { blockApps: true, seed: { 'cash.v1': { v: 1 } } });
  const { w, d } = H;
  ok(H.errors.length === 0, 'the hub loads without script errors: ' + H.errors.join(' | ').slice(0, 300));
  ok(d.querySelectorAll('nav button[data-t], #nav button[data-t], button[data-t]').length === 7, 'the hub still has its 7 tabs');
  const bar = d.getElementById('alert');
  ok(!!bar && !bar.classList.contains('on'), 'the alert bar is hidden when all is well');
  w.dispatchEvent(new w.MessageEvent('message', { data: { hubStore: 'fail', key: 'cash.v1' } }));
  ok(bar.classList.contains('on') && /could not save/.test(text(w, '#alt')), 'a failed save from any screen shows the bar');
  w.dispatchEvent(new w.MessageEvent('message', { data: { hubStore: 'ok', key: 'cash.v1' } }));
  ok(!bar.classList.contains('on'), '... and it goes away when saving works again');
  w.localStorage.setItem('ts.alerts', JSON.stringify([{ id: 'behind', snap: 'x', at: Date.now() }]));
  w.TSSafe.report({ hubStore: 'ok', key: 'zz' });
  ok(bar.classList.contains('on') && /newer safety copy/.test(text(w, '#alt')), 'a "newer copy exists" alert shows the bar');
  ok(d.getElementById('alb').click() === undefined && w.localStorage.getItem('hub.tab') === 'today', 'tapping Review opens Today');
  ok(H.errors.length === 0, 'no script errors in the hub session: ' + H.errors.join(' | ').slice(0, 300));
  H.dom.window.close();
}

/* ------------------------------------------------------------------ Berserker: one unreadable key must not cost the others
   In 2.7 an unreadable profile stopped the workouts from loading, and the next save then replaced 40 stored workouts with 1. */
{
  const hist = JSON.stringify(Array.from({ length: 40 }, (_, i) => ({ id: i, date: '2026-10-' + String(1 + (i % 28)).padStart(2, '0'), name: 'Workout ' + i })));
  const B = await open('apps/berserker/index.html', { seed: { apex_profile: '{"xp":50', apex_history: hist, apex_prs: '{"squat":100}', apex_achievements: '["first"]' } });
  const { w } = B;
  await wait(120);
  ok(w.eval('AppState.history.length') === 40, 'Berserker: with an unreadable profile, all 40 workouts still load');
  ok(w.eval('AppState.prs.squat') === 100 && w.eval('AppState.unlocked.length') === 1, '... and so do PRs and achievements');
  const q = [...Array(w.localStorage.length).keys()].map((i) => w.localStorage.key(i)).filter((k) => k.startsWith('ts.q.apex_profile.'));
  ok(q.length === 1 && w.localStorage.getItem(q[0]) === '{"xp":50', '... and the unreadable profile text is kept');
  w.eval('AppState.history.push({id:99,date:"2026-12-01",name:"Today"}); saveHistory()');
  await wait(40);
  ok(JSON.parse(w.localStorage.getItem('apex_history')).length === 41, 'logging one workout makes it 41, not 1');
  ok(B.errors.length === 0, 'Berserker loads and saves without script errors: ' + B.errors.join(' | ').slice(0, 200));
  B.dom.window.close();
}

console.log(`${passed + failed} checks, ${failed} problems`);
process.exit(failed ? 1 : 0);
