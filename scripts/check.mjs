// Fast sanity check that runs in CI before the slow Android build. Catches the mistakes that would
// otherwise only show up as a blank screen on the phone: syntax errors, missing files, bad JSON.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { balanced, selfTest } from './add-android-lock.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const www = path.join(root, 'www');
let errors = 0, checked = 0;
const fail = (m) => { errors++; console.error('FAIL  ' + m); };

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}
const rel = (p) => path.relative(root, p);

for (const f of ['package.json', 'capacitor.config.json']) {
  try { JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); checked++; } catch (e) { fail(f + ': ' + e.message); }
}

for (const file of walk(www)) {
  if (file.endsWith('.js')) {
    try { new vm.Script(fs.readFileSync(file, 'utf8'), { filename: rel(file) }); checked++; }
    catch (e) { fail(rel(file) + ': ' + e.message); }
  }
  if (file.endsWith('.html')) {
    const html = fs.readFileSync(file, 'utf8');
    for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      try { new vm.Script(m[1], { filename: rel(file) + ' (inline script)' }); checked++; }
      catch (e) { fail(rel(file) + ' inline script: ' + e.message); }
    }
    for (const m of html.matchAll(/\b(?:src|href)=["']([^"'#?]+)["']/g)) {
      const ref = m[1];
      if (/^(https?:|data:|mailto:|tel:|\/\/)/.test(ref)) continue;
      const target = path.resolve(path.dirname(file), ref);
      if (!fs.existsSync(target)) fail(rel(file) + ' points to a missing file: ' + ref);
      else checked++;
    }
  }
}
// the hub must know every app it lists
const hub = fs.readFileSync(path.join(www, 'index.html'), 'utf8');
for (const m of hub.matchAll(/'(apps\/[^']+\.html)'/g)) {
  if (!fs.existsSync(path.join(www, m[1]))) fail('hub lists a missing app: ' + m[1]);
}

// ---- lessons: ids are saved inside your data (as "Subject#number"), so they may only grow at the end ----
// Loads the lesson files the way the Goals page does, then compares with the recorded list in scripts/lesson-ids.json.
// After you add lessons at the END of a subject (or a new subject), run: node scripts/check.mjs --write-ids
const goals = path.join(www, 'apps', 'goals');
{
  const ctx = vm.createContext({ console });
  const load = (f) => vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: rel(f) });
  try {
    load(path.join(goals, 'curriculum.js'));
    load(path.join(goals, 'learn.js'));
    for (const f of fs.readdirSync(path.join(goals, 'learn')).filter((x) => x.endsWith('.js')).sort()) load(path.join(goals, 'learn', f));
    const now = vm.runInContext('Object.keys(CURR).flatMap(k => CURR[k].map((l, i) => [k + "#" + i, l.t]))', ctx);
    const idsFile = path.join(root, 'scripts', 'lesson-ids.json');
    if (process.argv.includes('--write-ids')) {
      fs.writeFileSync(idsFile, JSON.stringify(Object.fromEntries(now), null, 1) + '\n');
      console.log(`wrote ${now.length} lesson ids to scripts/lesson-ids.json`);
    } else {
      const gold = JSON.parse(fs.readFileSync(idsFile, 'utf8')), cur = Object.fromEntries(now);
      for (const [id, title] of Object.entries(gold)) {
        if (!(id in cur)) fail('lesson ' + id + ' ("' + title + '") is gone. Saved progress would point at nothing');
        else if (cur[id] !== title) fail('lesson ' + id + ' changed from "' + title + '" to "' + cur[id] + '". Saved progress would move to another lesson');
        else checked++;
      }
      const fresh = now.filter(([id]) => !(id in gold)).length;
      if (fresh) console.log(`note: ${fresh} lessons are not in scripts/lesson-ids.json yet. Run: node scripts/check.mjs --write-ids`);
    }
    const eight = vm.runInContext('LEARN_ORDER', ctx);
    if (eight.length !== 8) fail('the Learning Path must have exactly eight categories, found ' + eight.length);
    for (const c of eight) if (!vm.runInContext('CURR[' + JSON.stringify(c) + ']', ctx)) fail('category "' + c + '" has no lesson file loaded');
  } catch (e) { fail('lesson files do not load together: ' + e.message); }
  // lesson content rules (lengths, three questions, evidence notes, art links...)
  try { execFileSync(process.execPath, [path.join(root, 'scripts', 'validate-learn.mjs')], { stdio: 'pipe' }); checked++; }
  catch (e) { fail('validate-learn.mjs found problems:\n' + String(e.stdout || '').trim().split('\n').slice(0, 12).join('\n')); }
  // every lesson file must be loaded by the Goals page, in the right order: learn.js, lesson files, learn-ui.js, app.js
  const html = fs.readFileSync(path.join(goals, 'index.html'), 'utf8');
  const at = (name) => html.indexOf('src="' + name + '"');
  for (const f of fs.readdirSync(path.join(goals, 'learn')).filter((x) => x.endsWith('.js'))) if (at('learn/' + f) < 0) fail('apps/goals/index.html does not load learn/' + f);
  const order = ['curriculum.js', 'learn.js', 'learn-ui.js', 'app.js'].map(at);
  if (order.some((x) => x < 0) || order.some((x, i) => i && x < order[i - 1])) fail('apps/goals/index.html must load curriculum.js, learn.js, the learn/ files, learn-ui.js, app.js in that order');
  const firstLesson = html.indexOf('src="learn/');
  if (firstLesson < at('learn.js') || firstLesson > at('learn-ui.js')) fail('the learn/ files must load after learn.js and before learn-ui.js');
}
// ---- Forge: the sixth item in the bottom bar. Its reminders use ids 700000 to 709999, which no other app may touch or reuse ----
{
  const forge = path.join(www, 'apps', 'forge');
  const read = (f) => fs.readFileSync(path.join(forge, f), 'utf8');
  try {
    // the page loads its files, in the order they depend on each other
    const html = read('index.html');
    const names = ['shared/ts.js', 'data.js', 'prompt.js', 'core.js', 'lock.js', 'ui.js', 'v-today.js', 'v-reset.js', 'v-stats.js', 'v-setup.js', 'v-lock.js', 'boot.js'];
    const pos = names.map((n) => html.indexOf('src="' + (n.includes('/') ? '../../' + n : n) + '"'));
    names.forEach((n, i) => { if (pos[i] < 0) fail('apps/forge/index.html does not load ' + n); });
    if (pos.some((x, i) => i && x < pos[i - 1])) fail('apps/forge/index.html must load ts.js, data.js, prompt.js, core.js, lock.js, ui.js, the v-*.js screens, boot.js in that order');
    else checked++;

    // the hub: one button per app, the grid and the sliding marker match the number of buttons, Forge is wired in
    const nav = [...hub.matchAll(/<button data-t="(\w+)"/g)].map((m) => m[1]);
    const order = (hub.match(/var ORDER=\[([^\]]*)\]/) || [])[1] || '';
    const cols = Number((hub.match(/grid-template-columns:repeat\((\d+),(?:minmax\(0,1fr\)|1fr)\)/) || [])[1]);
    const ind = parseFloat((hub.match(/#ind\{[^}]*width:([\d.]+)%/) || [])[1]);
    if (!nav.includes('forge')) fail('the hub bottom bar has no Forge button');
    if (cols !== nav.length) fail('the hub bottom bar has ' + nav.length + ' buttons but ' + cols + ' grid columns');
    if (Math.abs(ind * nav.length - 100) > 0.5) fail('the hub marker (#ind) is ' + ind + '% wide but there are ' + nav.length + ' buttons');
    if (order.replace(/['\s]/g, '') !== nav.join(',')) fail('the hub ORDER list does not match the buttons: ' + order);
    if (!/forge:'apps\/forge\/index\.html'/.test(hub)) fail('the hub APPS list does not point Forge at apps/forge/index.html');
    if (!/ensure\('forge',true\)/.test(hub)) fail('the hub should load Forge in the background (ensure(\'forge\',true)) so its reminders are planned at every launch');
    checked++;

    // static data: the structure the screens rely on
    const ctx = vm.createContext({ console, window: {} });
    ctx.window = ctx;
    vm.runInContext(read('data.js'), ctx, { filename: 'apps/forge/data.js' });
    vm.runInContext(read('prompt.js'), ctx, { filename: 'apps/forge/prompt.js' });
    const D = ctx.FD, P = ctx.FORGE_PROMPT;
    if (!D) fail('apps/forge/data.js does not define FD');
    else {
      if (D.RITUALS.length !== 7) fail('Forge needs 7 daily rituals, found ' + D.RITUALS.length);
      if (D.LIGHT.some((k) => !D.RITUALS.some((r) => r.k === k))) fail('Forge light-day list names a ritual that does not exist');
      if (D.PHASES.length !== 5) fail('Forge needs 5 phases, found ' + D.PHASES.length);
      if (Object.keys(D.MISSIONS).length !== 3) fail('Forge needs 3 mission types');
      if (D.REVIEW_Q.length !== 8) fail('The Forge weekly review needs 8 questions, found ' + D.REVIEW_Q.length);
      if (D.BANDS.length !== 5) fail('Forge needs 5 score bands');
      // every notification text fits the 120 character limit with its title
      const texts = [];
      const walkMsg = (x) => { if (typeof x === 'string') texts.push(x); else if (x && typeof x === 'object') Object.values(x).forEach(walkMsg); };
      walkMsg(D.MSG); walkMsg(D.REVIEW_MSG); walkMsg(D.DETOX_MSG);
      const titles = Object.values(D.TITLE || {}).map((t) => String(t).length);
      const tmax = Math.max(...titles);
      const long = texts.filter((t) => t.length + tmax + 1 > 120 && t.length > 120 - tmax - 1);
      if (!texts.length) fail('Forge has no reminder messages');
      if (long.length) fail(long.length + ' Forge reminder message(s) are too long for 120 characters with the title, e.g. "' + long[0] + '"');
      else checked++;
    }
    if (typeof P !== 'string' || P.length < 8000 || !/FORGE PROTOCOL/i.test(P)) fail('apps/forge/prompt.js should hold the full Forge Protocol master prompt');
    else checked++;

    // reminder ids: Forge plans 700000 to 700899 (+ 700900 detox, 700901 test); nobody else may use that block, and Goals must not cancel it
    const core = read('core.js');
    if (!/NID\s*[:=]\s*700000\b/.test(core)) fail('Forge reminder ids must start at 700000 (FG.NID)');
    for (const file of walk(www)) {
      if (!/\.(js|html)$/.test(file) || file.startsWith(forge + path.sep)) continue;
      const src = fs.readFileSync(file, 'utf8');
      if (/\b70\d{4}\b/.test(src.replace(/n\.id>=700000&&n\.id<710000/g, ''))) fail(rel(file) + ' mentions an id in the Forge block 700000 to 709999');
    }
    const goalsApp = fs.readFileSync(path.join(goals, 'app.js'), 'utf8');
    if (!/n\.id>=700000&&n\.id<710000/.test(goalsApp)) fail('Goals reminder clean-up must leave ids 700000 to 709999 (Forge) alone');
    else checked++;

    // Forge follows the work shifts planned in Goals: it only reads them, and its built-in shift hours are the same as Goals' defaults
    const gd = goalsApp.match(/const DEFAULT_CONFIG=\{morning:\['([\d:]+)','([\d:]+)'\],afternoon:\['([\d:]+)','([\d:]+)'\],wake:'([\d:]+)',sleep:'([\d:]+)',bufferMin:(\d+)/);
    const fd = core.match(/GDEF\s*=\s*\{\s*morning:\s*\['([\d:]+)',\s*'([\d:]+)'\],\s*afternoon:\s*\['([\d:]+)',\s*'([\d:]+)'\],\s*wake:\s*'([\d:]+)',\s*sleep:\s*'([\d:]+)',\s*buffer:\s*(\d+)/);
    if (!gd) fail('the Goals DEFAULT_CONFIG (shift hours) could not be read; update scripts/check.mjs if its format changed');
    else if (!fd) fail('apps/forge/core.js has no GDEF with the Goals shift defaults');
    else if (gd.slice(1).join(' ') !== fd.slice(1).join(' ')) fail('Forge GDEF (' + fd.slice(1).join(' ') + ') differs from the Goals DEFAULT_CONFIG (' + gd.slice(1).join(' ') + '): both must use the same shift hours');
    else checked++;
    if (!/\(src\(\)\.G \|\| \{\}\)\.shifts/.test(core)) fail('Forge should read the shifts from the Goals data (src().G.shifts)');
    else checked++;
    const forgeJs = fs.readdirSync(forge).filter((f) => f.endsWith('.js')).map(read).join('\n');
    if (/\b(?:wr|setItem)\(\s*['"]futuregoals/.test(forgeJs)) fail('Forge must never write to the Goals data (futuregoals.v1); it only reads the shifts');
    else checked++;
    // the "Open the Goals planner" button reaches the Goals planner through the hub
    if (!/hubGo:\s*'goals',\s*view:\s*'planner'/.test(read('ui.js'))) fail('Forge "Open the Goals planner" must post {hubGo:\'goals\', view:\'planner\'} to the hub');
    if (!/\['home','planner','learn','timer','stats'\]\.includes\(d\.goView\)/.test(goalsApp)) fail('Goals no longer accepts {goView:\'planner\'}, so the hub cannot open its planner from Forge');
    else checked++;
    // the screens that show the shifts exist
    if (!/FU\.regions\.shift\b/.test(read('v-today.js')) || !/Work shifts/.test(read('v-setup.js')) || !/Work days and days off/.test(read('v-stats.js'))) fail('Forge is missing a shift screen (Today card, Settings card or the Stats card)');
    else checked++;
  } catch (e) { fail('Forge checks could not run: ' + e.message); }
}
// ---- App Lock (Forge > Lock). The web part is in www/apps/forge, the native part in native/android. scripts/add-android-lock.mjs puts the native part into the android/ project that the build generates. ----
{
  const forge = path.join(www, 'apps', 'forge');
  const nat = path.join(root, 'native', 'android');
  const rd = (p) => fs.readFileSync(p, 'utf8');
  /* the Java text without comments and without the inside of strings; null when a bracket or a quote does not match (a cut-off or damaged file) */
  const javaCode = (t) => {
    let out = ''; const st = [], open = { ')': '(', ']': '[', '}': '{' };
    for (let i = 0; i < t.length; i++) {
      const c = t[i], n = t[i + 1];
      if (c === '/' && n === '/') { while (i < t.length && t[i] !== '\n') i++; out += '\n'; continue; }
      if (c === '/' && n === '*') { const j = t.indexOf('*/', i + 2); if (j < 0) return null; i = j + 1; out += ' '; continue; }
      if (c === '"' || c === "'") {
        let j = i + 1;
        while (j < t.length && t[j] !== c) { if (t[j] === '\\') j++; else if (t[j] === '\n') return null; j++; }
        if (j >= t.length) return null;
        i = j; out += c + c; continue;
      }
      if (c === '(' || c === '[' || c === '{') st.push(c);
      else if (c === ')' || c === ']' || c === '}') { if (st.pop() !== open[c]) return null; }
      out += c;
    }
    return st.length ? null : out;
  };
  try {
    // 1. every native file is there, plain ASCII, and the Java files take their package name from the project they are copied into
    const files = ['java/AppLockStore.java', 'java/AppLockService.java', 'java/AppLockPlugin.java', 'java/MainActivity.java', 'res/xml/applock_accessibility.xml', 'res/values/applock_strings.xml', 'manifest/queries.xml', 'manifest/service.xml'];
    const src = {}, code = {};
    for (const f of files) {
      const p = path.join(nat, f);
      if (!fs.existsSync(p)) { fail('native/android/' + f + ' is missing'); continue; }
      src[f] = rd(p);
      if (/[^\x00-\x7f]/.test(src[f])) fail('native/android/' + f + ' has a character outside plain ASCII');
      if (f.endsWith('.java')) {
        if (!/^package __PACKAGE__;/m.test(src[f])) fail('native/android/' + f + ' must have the line "package __PACKAGE__;"');
        code[f] = javaCode(src[f]);
        if (code[f] === null) fail('native/android/' + f + ' has brackets or quotes that do not match');
      } else if (!balanced(src[f])) fail('native/android/' + f + ' has tags that are not closed');
      checked++;
    }
    const java = Object.keys(code).map((f) => code[f] || '').join('\n');

    // 2. what the Lock screen promises must stay true in the code: it only learns which app opened, reads nothing on the screen, sends nothing anywhere
    const reads = java.match(/getRootInActiveWindow|\bgetWindows\s*\(|AccessibilityNodeInfo|\.getSource\s*\(|\.getText\s*\(|getContentDescription|takeScreenshot|dispatchGesture|java\.net\.|HttpURLConnection|okhttp|openConnection/g);
    if (reads) fail('the native App Lock code uses ' + [...new Set(reads)].join(', ') + ', but the app promises it never reads the screen and sends nothing anywhere');
    const cfgXml = src['res/xml/applock_accessibility.xml'] || '';
    if (!/android:canRetrieveWindowContent="false"/.test(cfgXml) || /canPerformGestures="true"|canTakeScreenshot="true"|canRequestFilterKeyEvents="true"/.test(cfgXml)) fail('applock_accessibility.xml must keep canRetrieveWindowContent="false" and ask for no gestures, screenshots or key events');
    if (!/android:notificationTimeout="0"/.test(cfgXml)) fail('applock_accessibility.xml must keep notificationTimeout="0": with a delay Android drops all but the last event of a kind, and the event that says which app opened can be lost');
    if (/typeWindowContentChanged/.test(cfgXml) || !/typeWindowStateChanged/.test(cfgXml) || !/typeViewScrolled/.test(cfgXml)) fail('applock_accessibility.xml must ask for typeWindowStateChanged and typeViewScrolled only (content-changed events cost battery and are not needed)');
    if (!/android\.view\.InputMethod/.test(src['manifest/queries.xml'] || '')) fail('queries.xml must let App Lock see the keyboards (action android.view.InputMethod), or it cannot tell a keyboard from an app');
    if (/android\.permission\.(INTERNET|READ_SMS|RECORD_AUDIO|CAMERA|READ_CONTACTS)/.test((src['manifest/service.xml'] || '') + (src['manifest/queries.xml'] || ''))) fail('the App Lock manifest parts ask for a permission it does not need');
    checked++;

    // 3. the web part only calls plugin methods that exist, and the plugin has the name the web part looks for
    const plugin = src['java/AppLockPlugin.java'] || '', lockJs = rd(path.join(forge, 'v-lock.js'));
    const methods = new Set([...plugin.matchAll(/@PluginMethod\(\)\s*public void (\w+)\(PluginCall/g)].map((m) => m[1]));
    const used = new Set([...lockJs.matchAll(/\b(?:call|openAndroid)\('(\w+)'/g)].map((m) => m[1]));
    for (const u of used) if (!methods.has(u)) fail('apps/forge/v-lock.js calls AppLock.' + u + '() but AppLockPlugin.java has no such method');
    for (const need of ['status', 'setConfig', 'getApps', 'getStats', 'openAccessibilitySettings', 'openAppInfo', 'openBatterySettings']) {
      if (!methods.has(need)) fail('AppLockPlugin.java has no method ' + need + '()');
      if (!used.has(need)) fail('apps/forge/v-lock.js never calls AppLock.' + need + '()');
    }
    if (!/@CapacitorPlugin\(name\s*=\s*"AppLock"\)/.test(plugin) || !/'AppLock'/.test(lockJs)) fail('the plugin name must be "AppLock" on both sides');
    if (!/registerPlugin\(AppLockPlugin\.class\);\s*super\.onCreate/.test(src['java/MainActivity.java'] || '')) fail('MainActivity.java must register AppLockPlugin before super.onCreate');
    checked++;

    // 4. the web part is wired in
    const boot = rd(path.join(forge, 'boot.js'));
    if (!/FU\.lock\.boot\(\)/.test(boot) || !/VIEWS\s*=\s*\[[^\]]*'lock'/.test(boot)) fail('apps/forge/boot.js must list the "lock" screen and start App Lock (FU.lock.boot())');
    if (!/FG\.lock\.frozen\(/.test(rd(path.join(forge, 'v-setup.js')))) fail('"Erase all Forge data" must be refused while a lock is running (FG.lock.frozen)');
    if (!/FU\.regions\.lock\b/.test(rd(path.join(forge, 'v-today.js'))) && !/FU\.regions\.lock\b/.test(rd(path.join(forge, 'v-reset.js')))) fail('the Lock card is not on the Today or the Reset screen');
    checked++;

    // 5. the lock logic itself, run on a made-up clock (Sunday 22 Nov 2026, 12:00, a day off): what is sent to the phone, and "while a lock runs, the rules can only get stricter"
    const fresh = (goals) => {
      const store = { 'futuregoals.v1': JSON.stringify(goals || { shifts: { '2026-11-22': 'off', '2026-11-23': 'morning' } }) }, w = {};
      w.window = w;
      w.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
      w.navigator = {}; w.document = { getElementById() { return null; }, addEventListener() { } }; w.addEventListener = () => { };
      const FIXED = new Date(2026, 10, 22, 12, 0).getTime();
      w.Date = class extends Date { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } };
      vm.createContext(w);
      for (const f of ['shared/ts.js', 'apps/forge/data.js', 'apps/forge/prompt.js', 'apps/forge/core.js', 'apps/forge/lock.js']) vm.runInContext(rd(path.join(www, f)), w, { filename: f });
      const F = w.FG.load(); F.since = '2026-10-01';
      return { FG: w.FG, L: w.FG.lock, now: new Date(FIXED) };
    };
    const IG = { p: 'com.instagram.android', n: 'Instagram' }, TT = { p: 'com.zhiliaoapp.musically', n: 'TikTok' };
    const expect = (c, m) => { if (!c) fail('App Lock rule: ' + m); };
    {
      const { L, now } = fresh();
      expect(L.windows(now.getTime(), now.getTime() + 8 * 864e5).length === 0, 'with no apps there is nothing to lock');
      L.addApps([IG, TT]);
      const pay = JSON.parse(L.payload(now)), storeKeys = new Set([...(src['java/AppLockStore.java'] || '').matchAll(/\.opt(?:JSONArray|JSONObject|Long|Int|String|Boolean)\("(\w+)"/g)].map((m) => m[1]));
      expect(pay.windows.length > 0 && Array.isArray(pay.packages) && pay.packages.length === 2, 'the plan sent to the phone must hold the apps and the lock windows');
      for (const k of Object.keys(pay).filter((k) => k !== 'v')) expect(storeKeys.has(k), 'the phone side (AppLockStore.java) does not read "' + k + '" from the plan the web part sends');
      for (const k of Object.keys(pay.windows[0] || {})) expect(storeKeys.has(k), 'the phone side (AppLockStore.java) does not read "' + k + '" of a lock window');
      expect(pay.windows.every((x) => x.e > x.s && x.s < now.getTime() + 8 * 864e5 + 864e5), 'the lock windows must be real stretches inside the next 8 days');
    }
    {
      const { L, now } = fresh();
      L.addApps([IG, TT]); L.set('work.on', true); L.set('focus.on', true); L.set('strict', true);
      expect(!L.frozen(now), 'nothing is locked at noon on a day off');
      L.start(60, false, now);
      expect(L.frozen(now), 'a lock you start is running');
      expect(L.set('night.on', false, now) === false && L.set('night.wind', 10, now) === false && L.set('night.morn', 0, now) === false, 'a lock is running, so the night rule cannot be switched off or shortened');
      expect(L.set('work.on', false, now) === false && L.set('focus.on', false, now) === false && L.set('strict', false, now) === false, 'a lock is running, so Work, Deep work and Strict cannot be switched off');
      expect(L.toggleApp(IG.p, IG.n, now) === false && L.hasApp(IG.p) && L.clearApps(now) === false && L.apps().length === 2, 'a lock is running, so apps cannot be taken off the list');
      expect(L.set('night.wind', 90, now) === true && L.toggleApp('com.whatsapp', 'WhatsApp', now) === true && L.hasApp('com.whatsapp'), 'a lock is running: a longer wind-down and one more app are allowed (stricter)');
      expect(L.breakNow(now) === true && !L.frozen(now), 'a lock that is not "hard" can be ended early, and then the rules are free again');
      expect(L.set('night.on', false, now) === true && L.toggleApp(IG.p, IG.n, now) === true, 'with no lock running the rules can be changed');
    }
    {
      const { L, now } = fresh();
      L.addApps([IG]);
      L.start(30, true, now);
      expect(L.breakNow(now) === false && L.frozen(now), 'a hard lock cannot be ended early');
      expect(L.undo(now) === true && !L.frozen(now), 'a hard lock can be cancelled in its first two minutes');
    }
    checked++;

    // 6. the build: App Lock goes in after the platform is added, before the build, and a native compile error still gives an APK
    const wf = rd(path.join(root, '.github', 'workflows', 'build-apk.yml'));
    const at = (re) => wf.search(re);
    const iAdd = at(/npx cap add android/), iLock = at(/add-android-lock\.mjs apply/), iBuild = at(/gradlew assembleDebug/);
    if (!(iAdd >= 0 && iLock > iAdd && iBuild > iLock)) fail('build-apk.yml must add App Lock (add-android-lock.mjs apply) after "npx cap add android" and before the Gradle build');
    const lockStep = wf.slice(wf.lastIndexOf('- name:', iLock), wf.indexOf('- name:', iLock));
    if (!/continue-on-error:\s*true/.test(lockStep)) fail('the "Add App Lock" step in build-apk.yml must have continue-on-error: true, so a problem there still gives an APK');
    if (!/add-android-lock\.mjs remove/.test(wf) || !/gradlew clean assembleDebug/.test(wf)) fail('build-apk.yml must remove App Lock and build again when the native code does not compile');
    if (!/App Lock[^\n]*included/.test(wf)) fail('the release text in build-apk.yml must say whether App Lock is included');
    checked++;

    // 7. the patch script, on a made-up Android project
    for (const m of selfTest()) fail('scripts/add-android-lock.mjs self-test: ' + m);
    checked++;
  } catch (e) { fail('App Lock checks could not run: ' + e.message); }
}
// ---- Cash: the seventh item in the bottom bar. One storage key that only Cash writes, one reminder id that Goals must leave alone, and the money rules ----
{
  const cash = path.join(www, 'apps', 'cash');
  const rd = (f) => fs.readFileSync(f, 'utf8');
  try {
    // 1. the page loads its files, in the order they depend on each other
    const html = rd(path.join(cash, 'index.html'));
    const names = ['shared/ts.js', 'core.js', 'ui.js', 'entry.js', 'views.js', 'boot.js'];
    const pos = names.map((n) => html.indexOf('src="' + (n.includes('/') ? '../../' + n : n) + '"'));
    names.forEach((n, i) => { if (pos[i] < 0) fail('apps/cash/index.html does not load ' + n); });
    if (pos.some((x, i) => i && x < pos[i - 1])) fail('apps/cash/index.html must load ts.js, core.js, ui.js, entry.js, views.js, boot.js in that order');
    else checked++;

    // 2. the hub knows Cash, and its Android back button lets an open sheet close first
    const nav = [...hub.matchAll(/<button data-t="(\w+)"/g)].map((m) => m[1]);
    if (!nav.includes('cash')) fail('the hub bottom bar has no Cash button');
    if (!/cash:'apps\/cash\/index\.html'/.test(hub)) fail('the hub APPS list does not point Cash at apps/cash/index.html');
    if (!/window\.TSBack\s*=|g\.TSBack\s*=/.test(rd(path.join(cash, 'boot.js')))) fail('apps/cash/boot.js must define TSBack, so the Android back button closes an open sheet before it leaves Cash');
    if (!/w\.TSBack\(\)/.test(hub)) fail('the hub back button must ask the open app (TSBack) before it leaves it');
    if (!/cash\.v1/.test(rd(path.join(www, 'apps', 'today', 'index.html')))) fail('Today must count the Cash data (cash.v1), or it would say "No backup yet" to someone who only uses Cash');
    checked++;

    // 3. one key, one writer: only Cash writes cash.v1, and Cash writes nothing else
    for (const file of walk(www)) {
      if (!/\.(js|html)$/.test(file)) continue;
      const src = rd(file), inCash = file.startsWith(cash + path.sep);
      if (!inCash && /\b(?:wr|setItem|removeItem)\(\s*['"]cash\.v1/.test(src)) fail(rel(file) + ' writes the Cash data (cash.v1); only apps/cash may');
      if (inCash && /\b(?:wr|setItem|removeItem)\(\s*['"](?!cash\.v1)/.test(src)) fail(rel(file) + ' writes a storage key other than cash.v1');
    }
    checked++;

    // 4. the daily reminder is id 720001. The block 720000 to 729999 is Cash's: nobody else uses it, and the Goals clean-up (which removes every reminder it does not know) leaves it alone
    if (!/\bRID\s*=\s*720001\b/.test(rd(path.join(cash, 'ui.js')))) fail('the Cash reminder id must be 720001 (RID in apps/cash/ui.js)');
    for (const file of walk(www)) {
      if (!/\.(js|html)$/.test(file) || file.startsWith(cash + path.sep)) continue;
      if (/\b72\d{4}\b/.test(rd(file).replace(/n\.id>=720000&&n\.id<730000/g, ''))) fail(rel(file) + ' mentions an id in the Cash block 720000 to 729999');
    }
    if (!/n\.id>=720000&&n\.id<730000/.test(rd(path.join(www, 'apps', 'goals', 'app.js')))) fail('the Goals reminder clean-up must leave ids 720000 to 729999 (Cash) alone, or the Cash daily reminder is deleted every time Goals starts');
    checked++;

    // 5. the money rules, on a made-up clock (Tuesday 24 Nov 2026, 14:00). Same code as the app, no screen.
    const FIXED = new Date(2026, 10, 24, 14, 0).getTime();
    const fresh = (stored) => {
      const store = {}, w = {};
      if (stored !== undefined) store['cash.v1'] = stored;
      w.window = w;
      w.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
      w.navigator = {}; w.document = { getElementById() { return null; }, addEventListener() { } }; w.addEventListener = () => { };
      w.Date = class extends Date { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } };
      vm.createContext(w);
      for (const f of ['shared/ts.js', 'apps/cash/core.js']) vm.runInContext(rd(path.join(www, f)), w, { filename: f });
      w.CASH.load();
      return { K: w.CASH, store };
    };
    const ex = (c, m) => { if (!c) fail('Cash rule: ' + m); };
    {
      const { K, store } = fresh();
      const by = {}; K.accts().forEach((a) => { by[a.type] = by[a.type] || a; });
      ex(K.accts().length === 4 && by.cash && by.bank && by.wallet && by.invest, 'a fresh start has Cash, Bank, E-wallet and Investments');
      ex(K.cats('spend').length >= 5 && K.cats('income').length >= 2, 'a fresh start has spending and income categories');
      K.editAcct(by.cash.id, { open: 100000 }); K.editAcct(by.invest.id, { open: 500000 });
      const day = '2026-11-24';
      K.add({ k: 'spend', a: 20000, acct: by.cash.id, cat: 's_food', d: day });
      ex(K.balances()[by.cash.id] === 80000, 'spending 20.000 from Cash leaves 80.000');
      const inv = K.add({ k: 'xfer', a: 30000, acct: by.cash.id, to: by.invest.id, d: day });
      ex(K.kindOf(inv) === 'invest' && K.balances()[by.cash.id] === 50000 && K.balances()[by.invest.id] === 530000, 'putting 30.000 into the investment account moves it, it is not lost');
      ex(K.month('2026-11').spent === 20000 && K.month('2026-11').inn === 30000, 'investing is not spending');
      const out = K.add({ k: 'xfer', a: 10000, acct: by.invest.id, to: by.cash.id, d: day });
      ex(K.kindOf(out) === 'cashout' && K.month('2026-11').out === 10000 && K.month('2026-11').net === 20000, 'taking money out of the investment account is counted as cash out');
      const mv = K.add({ k: 'xfer', a: 5000, acct: by.cash.id, to: by.bank.id, d: day });
      ex(K.kindOf(mv) === 'move' && K.month('2026-11').spent === 20000 && K.month('2026-11').net === 20000 && K.balances()[by.bank.id] === 5000, 'moving money between two accounts is neither spending nor investing');
      K.add({ k: 'income', a: 1000000, acct: by.bank.id, cat: 'i_salary', d: day });
      const m = K.month('2026-11');
      ex(m.income === 1000000 && m.left === 1000000 - 20000 - 20000, 'what is left from the income is income minus spent minus what stayed invested');
      const h = K.have();
      ex(h.total === 100000 + 500000 + 1000000 - 20000 && h.keep === 520000 && h.use === h.total - h.keep, 'what you have = everything you started with + income - spending; invested is the investment account only');
      const adj = K.setBalance(by.invest.id, 700000, day);
      ex(adj && adj.k === 'adj' && K.balances()[by.invest.id] === 700000 && K.month('2026-11').gain === 180000 && K.month('2026-11').spent === 20000 && K.month('2026-11').income === 1000000, 'a new value for an investment is a value change, not income and not spending');
      ex(K.setBalance(by.invest.id, 700000, day) === null, 'a balance update that changes nothing adds nothing');
      const bb = K.balances()[by.bank.id], r = K.remove(mv.id); ex(r && K.balances()[by.bank.id] === bb - 5000 && K.restore(r) && K.balances()[by.bank.id] === bb, 'delete and undo give the same balances');
      ex(K.add({ k: 'spend', a: 0, acct: by.cash.id, d: day }) === null && K.add({ k: 'spend', a: -5, acct: by.cash.id, d: day }) === null && K.add({ k: 'spend', a: 1e13, acct: by.cash.id, d: day }) === null, 'an amount of 0, a negative one or a huge one is refused');
      ex(K.add({ k: 'spend', a: 5, acct: 'nope', d: day }) === null && K.add({ k: 'spend', a: 5, acct: by.cash.id, d: '2026-02-31' }) === null, 'an unknown account or an impossible date is refused');
      ex(K.delAcct(by.cash.id) !== true && !!K.acctOf(by.cash.id), 'an account that has entries cannot be deleted');
      ex(K.parse('1.250.000') === 1250000 && K.fmt(1250000).replace(/\s/g, ' ') === 'Rp 1.250.000', 'rupiah are typed and shown with dots');
      K.setCur('USD'); const u = K.accts().find((a) => a.type === 'wallet'); K.add({ k: 'spend', a: 0.1, acct: u.id, d: day }); K.add({ k: 'spend', a: 0.2, acct: u.id, d: day });
      ex(K.month('2026-11').spent === 20000.3 && K.balances()[u.id] === -0.3, 'sums run in whole cents: 0.10 + 0.20 is exactly 0.30');
      ex(K.csv(K.get().tx).startsWith('Date,Type,Amount,Account,To account,Category,Note'), 'the CSV export starts with a header line');
      ex(store['cash.v1'] && JSON.parse(store['cash.v1']).tx.length === K.get().tx.length, 'every change is saved under cash.v1');
    }
    for (const bad of ['{not json', '[1,2]', 'null', '"text"', '{"tx":"x","accts":5,"cats":"y","budget":[],"cur":{}}', '{"tx":[null,1,"a",{"k":"spend","a":"x"},{"k":"spend","a":5,"acct":"zz","d":"nope"}],"accts":[{"id":"a1","name":"X","open":"abc"}]}']) {
      try { const { K } = fresh(bad); K.month('2026-11'); K.have(); K.list({ ym: '2026-11', kind: 'all' }); ex(K.accts().length >= 1 && K.cats('spend').length >= 1 && K.cats('income').length >= 1, 'damaged data (' + bad.slice(0, 14) + ') still gives a working start: at least one account and the categories'); }
      catch (e) { fail('Cash rule: damaged data (' + bad.slice(0, 14) + ') makes the core throw: ' + e.message); }
    }
    checked++;
  } catch (e) { fail('Cash checks could not run: ' + e.message); }
}
// ---- Forge > Battle (v2.6): the stand-firm screen, Bible verses, the seven sins. One key that only Battle writes, reminder ids 700910 to 700919, nothing in the coaching brief, and the rules on a made-up clock ----
{
  const forge = path.join(www, 'apps', 'forge');
  const rd = (f) => fs.readFileSync(path.join(forge, f), 'utf8');
  try {
    // 1. the page loads Battle's files in the order they depend on each other, and the top bar has the Battle button
    const html = rd('index.html');
    const names = ['shared/ts.js', 'data.js', 'prompt.js', 'core.js', 'lock.js', 'battle-data.js', 'battle.js', 'ui.js', 'v-today.js', 'v-setup.js', 'v-lock.js', 'v-battle.js', 'boot.js'];
    const pos = names.map((n) => html.indexOf('src="' + (n.includes('/') ? '../../' + n : n) + '"'));
    names.forEach((n, i) => { if (pos[i] < 0) fail('apps/forge/index.html does not load ' + n); });
    if (pos.some((x, i) => i && x < pos[i - 1])) fail('apps/forge/index.html must load core.js, lock.js, battle-data.js, battle.js, ui.js, the v-*.js screens (v-battle.js after the other screens) and boot.js in that order');
    else checked++;
    const top = (html.match(/<div id="top">([\s\S]*?)<\/div>/) || [])[1] || '';
    const tabs = [...top.matchAll(/<button data-v="(\w+)"/g)].map((m) => m[1]);
    if (tabs.join(',') !== 'today,battle,reset,mission,stats,review') fail('the Forge top bar must be Today, Battle, Reset, Mission, Stats, Review (found: ' + tabs.join(',') + ')');
    if (!/id="ov"/.test(html)) fail('apps/forge/index.html has no #ov layer for the Battle screens');
    checked++;

    // 2. one key, one writer: only battle.js knows forge.battle.v1, and it writes nothing else
    const bjs = rd('battle.js'), vb = rd('v-battle.js'), ui = rd('ui.js'), core = rd('core.js'), prompt = rd('prompt.js');
    for (const file of walk(www)) {
      if (!/\.(js|html)$/.test(file) || file === path.join(forge, 'battle.js')) continue;
      const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      if (!/forge\.battle\.v1/.test(code)) continue;
      /* v2.7: the hub (www/index.html) may READ the key, to load Forge at launch when the stand-firm screen can be due. Nothing else may name it, and nothing may write it but battle.js */
      if (file === path.join(www, 'index.html')) { if (/\b(?:setItem|removeItem|wr)\(\s*['"]forge\.battle\.v1/.test(code) || !/getItem\(\s*'forge\.battle\.v1'\s*\)/.test(code)) fail('the hub may only read forge.battle.v1 (getItem), never write it'); continue; }
      fail(rel(file) + ' names the Battle storage key (forge.battle.v1); only apps/forge/battle.js may (the hub may read it)');
    }
    if (!/KEY\s*=\s*'forge\.battle\.v1'/.test(bjs)) fail('battle.js must keep its data under forge.battle.v1');
    if (/\b(?:setItem|removeItem)\(\s*(?!KEY\b)/.test(bjs) || /\bT\.wr\(\s*(?!KEY\b)/.test(bjs)) fail('battle.js writes a storage key other than KEY (forge.battle.v1)');
    for (const f of ['battle.js', 'v-battle.js']) if (/\b(?:wr|setItem|removeItem)\(\s*['"](?!forge\.battle\.v1)/.test(rd(f))) fail(f + ' writes a storage key by name; Battle must go through FB');
    checked++;

    // 3. Battle never reaches the coaching brief or Forge's own data, and Forge's erase also clears it
    if (/battle|\bFBD\b|\bFB\./i.test(core) || /battle|\bFBD\b/i.test(prompt)) fail('the Forge core and the coaching prompt must not mention Battle: its data stays out of the brief');
    if (!/FB\.erase\(\)/.test(rd('v-setup.js')) || !/also erases Battle/i.test(rd('v-setup.js'))) fail('"Erase all Forge data" must also erase Battle, and the screen must say so');
    if (!/FU\.ui\.confirm\s*=\s*null/.test(ui)) fail('leaving a screen (FU.go) must disarm a half-finished two-tap erase button');
    checked++;

    // 4. the words from the request, and a frame that is not on screen must not use up the reminder
    if (!/Stop PMO\.<br>Stand firm today\./.test(vb)) fail('the stand-firm screen must say "Stop PMO. Stand firm today."');
    if (/innerWidth/.test(vb)) fail('v-battle.js must not use window.innerWidth to tell whether Forge is on screen: a hidden hub frame keeps its old width. Use the page box.');
    if (!/getBoundingClientRect\(\)\.width\s*>\s*0/.test(vb)) fail('v-battle.js visible() must look at the page box (body.getBoundingClientRect().width), so a Forge tab that is not open never shows or uses up the reminder');
    if (!/FU\.battle\.back\(\)/.test(rd('boot.js'))) fail('Forge TSBack must ask Battle first, so the Android back button closes the Battle screen before it leaves Forge');
    if (!/\.goView|goView/.test(rd('boot.js')) || !/FU\.battle\.skip\(\)/.test(rd('boot.js'))) fail('a tap on the Battle reminder (goView) must cancel the stand-firm screen (FU.battle.skip())');
    checked++;

    // 5. reminder ids: Battle's night verse is 700910 to 700919. Forge cancels 700000 to 700899 only, and Battle cancels its own ten ids only
    if (!/NID\s*=\s*700910\b/.test(bjs)) fail('Battle night-verse ids must start at 700910 (NID in battle.js)');
    if (!/FG\.NID\s*\+\s*900\b/.test(ui)) fail('Forge re-planning must touch ids below FG.NID + 900 (700900) only, or it would delete the detox alarm and the Battle night verses');
    if (!/n\.id\s*>=\s*B\.NID\s*&&\s*n\.id\s*<\s*B\.NID\s*\+\s*10\b/.test(ui)) fail('the Battle re-plan must cancel only ids B.NID to B.NID + 9 (700910 to 700919)');
    for (const file of walk(forge)) if (/\.(js|html)$/.test(file) && path.basename(file) !== 'battle.js' && !['ui.js', 'v-battle.js', 'v-setup.js'].includes(path.basename(file)) && /\b70091\d\b/.test(fs.readFileSync(file, 'utf8'))) fail(rel(file) + ' uses an id in the Battle block 700910 to 700919');
    checked++;

    // 6. the rules, on a made-up clock (Thursday 26 Nov 2026, 20:30). Same code as the app, no screen.
    const fresh = (stored) => {
      const store = {}, w = {};
      if (stored !== undefined) store['forge.battle.v1'] = stored;
      w.window = w;
      w.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
      w.navigator = {}; w.document = { getElementById() { return null; }, addEventListener() { } }; w.addEventListener = () => { };
      const FIXED = new Date(2026, 10, 26, 20, 30).getTime();
      w.Date = class extends Date { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } };
      vm.createContext(w);
      for (const f of ['shared/ts.js', 'apps/forge/data.js', 'apps/forge/prompt.js', 'apps/forge/core.js', 'apps/forge/battle-data.js', 'apps/forge/battle.js']) vm.runInContext(fs.readFileSync(path.join(www, f), 'utf8'), w, { filename: f });
      w.FG.load();
      return { FB: w.FB, FBD: w.FBD, store, w };
    };
    const ex = (c, m) => { if (!c) fail('Battle rule: ' + m); };
    const D = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi), MIN = 60000;
    {
      const { FBD, FB, store } = fresh();
      const ids = FBD.VS.map((v) => v.id), have = new Set(ids);
      ex(new Set(ids).size === ids.length, 'no verse id twice');
      ex(FBD.VS.every((v) => v.id && v.ref && v.t && v.t.length > 20), 'every verse has an id, a reference and its text');
      ex(FBD.VS.every((v) => /^[1-3]?\s?[A-Z][a-z]+( of [A-Z][a-z]+)? \d+:\d+(-\d+)?$/.test(v.ref)), 'every reference looks like "Book chapter:verse"');
      ex(['guard', 'urge', 'slip'].every((p) => FBD.POOL[p].every((id) => have.has(id)) && new Set(FBD.POOL[p]).size === FBD.POOL[p].length), 'every verse in a pool exists, none twice');
      ex(FBD.POOL.guard.length >= 30 && FBD.POOL.urge.length >= 12 && FBD.POOL.slip.length >= 8, 'the verse pools are big enough not to repeat for a while');
      ex(FBD.SINS.map((s) => s.id).join() === 'pride,greed,lust,envy,gluttony,wrath,sloth' && FBD.SINS.map((s) => s.virtue).join() === 'Humility,Generosity,Purity,Kindness,Self-control,Patience,Diligence', 'the seven sins in the traditional order, each with its opposite virtue');
      ex(FBD.SINS.every((s) => s.name && s.line && s.tells.length === 3 && s.weapons.length === 3 && s.verses.length >= 6 && s.verses.every((id) => have.has(id))), 'every sin has a meaning, 3 signs, 3 weapons and 6 or more verses that exist');
      ex(FB.verse('php4-13').t === 'I can do all things through Christ which strengtheneth me.' && FB.verse('psa46-1').t === 'God is our refuge and strength, a very present help in trouble.', 'two well-known verses are word for word (KJV)');
      ex(/not a treatment/i.test(FBD.TEXT.help), 'the help text says plainly that Battle is a tool and not a treatment');
      ex(!('forge.battle.v1' in store) && FB.run(D(2026, 11, 26)).started === false && !('forge.battle.v1' in store), 'loading and reading write nothing, and a fresh start has not begun');
      ex(FB.get().on === true && FB.get().remind === 'open' && FB.get().gap === 30 && FB.get().night.on === false, 'defaults: on, every time, 30 minutes apart, night verse off');
    }
    {
      const { FB, store } = fresh(); FB.begin(D(2026, 11, 1, 8));
      ex(FB.days(D(2026, 11, 1, 23, 59)) === 0 && FB.days(D(2026, 11, 2, 0, 1)) === 1 && FB.days(D(2026, 11, 11)) === 10 && FB.days(D(2026, 10, 20)) === 0, 'the start day is day 0, the count goes up at midnight and never goes below 0');
      const r = FB.slip('Late at night', D(2026, 11, 11, 23, 30));
      ex(r.ran === 10 && r.best === 10 && FB.days(D(2026, 11, 11, 23, 40)) === 0 && FB.get().slips.length === 1 && FB.marks('2026-11-11').lust === 2, 'a slip ends the run (10 days), keeps the best, starts at 0 again, and marks Lust as fallen');
      FB.slip('', D(2026, 11, 15, 10)); ex(FB.get().best === 10 && FB.get().runs[0].days === 4, 'a shorter run never lowers the best');
      const g = fresh(); g.FB.begin(D(2026, 11, 1, 8)); g.FB.mark('lust', 1, D(2026, 11, 11, 7)); const before = JSON.stringify(g.FB.get());
      g.FB.slip('Bored', D(2026, 11, 11, 23, 30)); ex(g.FB.canUndo(D(2026, 11, 11, 23, 31)) && !g.FB.canUndo(D(2026, 11, 11, 23, 33)), 'a slip can be taken back for two minutes only');
      ex(g.FB.undo(D(2026, 11, 11, 23, 31)) && JSON.stringify(g.FB.get()) === before, 'undo puts back exactly what was there');
      ex(JSON.parse(store['forge.battle.v1']).slips.length === 2, 'every change is saved under forge.battle.v1');
      const m = fresh(), now = D(2026, 11, 24, 10);
      ex(m.FB.mark('pride', 1, now) && m.FB.mark('greed', 2, now) && JSON.stringify(m.FB.marks('2026-11-24')) === '{"pride":1,"greed":2}', 'held and fell marks are kept per day');
      m.FB.mark('pride', 0, now); m.FB.mark('greed', 0, now); ex(m.FB.get().days['2026-11-24'] === undefined && !m.FB.mark('vanity', 1, now), 'an empty day is not kept, and an unknown sin is refused');
      const u = fresh(), t = D(2026, 11, 26, 22), id = u.FB.urgeStart(t);
      ex(u.FB.urges(t).today === 1 && u.FB.urges(t).todayOk === 0 && u.FB.urgeEnd(id, true) && u.FB.urges(t).todayOk === 1 && !u.FB.urgeEnd(123, true), 'an urge is counted, and counted as got through only when it is finished');
    }
    {
      const { FB } = fresh(); FB.begin(D(2026, 11, 1, 8)); const a = D(2026, 11, 26, 20, 30);
      ex(FB.due(a) === true, 'a started Battle shows the stand-firm screen the first time');
      FB.shown(a); ex(!FB.due(new Date(a.getTime() + 29 * MIN)) && FB.due(new Date(a.getTime() + 31 * MIN)), 'every time: not again within 30 minutes, again after it');
      FB.set('remind', 'daily'); ex(!FB.due(D(2026, 11, 26, 23, 59)) && FB.due(D(2026, 11, 27, 0, 1)), 'once a day: not again today, again after midnight');
      FB.set('remind', 'off'); ex(!FB.due(D(2026, 11, 28, 9)), 'off: never'); FB.set('remind', 'open'); FB.set('on', false); ex(!FB.due(D(2026, 11, 28, 9)), 'Battle switched off: never');
      ex(!FB.set('remind', 'always') && !FB.set('gap', 7) && !FB.set('night.t', 'abc') && !FB.set('nope', 1), 'a wrong setting is refused');
      const n = fresh(); ex(n.FB.due(a) === true, 'before starting there is an invitation'); n.FB.shown(a); ex(!n.FB.due(new Date(a.getTime() + 3 * 3600 * 1000)) && n.FB.due(D(2026, 11, 27, 8)), 'before starting the invitation comes once a day only');
    }
    {
      const { FB, FBD } = fresh(); FB.begin(D(2026, 11, 1, 8)); FB.set('night.on', true);
      const p = FB.plan(D(2026, 11, 26, 15, 10));
      ex(p.length === 7 && p.every((x) => x.id >= 700910 && x.id <= 700919) && new Set(p.map((x) => x.id)).size === 7, 'the night verse plans seven nights, with ids inside 700910 to 700919');
      ex(p.every((x) => x.at.getTime() > D(2026, 11, 26, 15, 10).getTime()) && new Set(p.map((x) => x.at.toDateString())).size === 7, 'each night is in the future and on its own day');
      ex(p.every((x) => !/fornicat|lust|adulter|\bmaid\b|woman|bod(?:y|ies)|PMO/i.test(x.title + ' ' + x.body)) && p.every((x) => /^Night verse · /.test(x.title) && x.body.length <= 400), 'a night verse never names the struggle, and fits a notification');
      FB.set('night.on', false); ex(FB.plan(D(2026, 11, 26, 15, 10)).length === 0, 'night verse off: nothing is planned');
    }
    for (const bad of ['{not json', '[1,2]', 'null', '"text"', '{"start":"2026-13-99","slips":[null,5],"days":{"x":1},"night":7,"remind":"always","gap":"y"}', '{"start":"2026-11-01","runs":"a","slips":[{"t":"x","d":5}],"urges":[1],"days":{"2026-11-01":{"m":{"pride":9,"vanity":1}}},"shown":3,"verse":9}']) {
      try { const { FB } = fresh(bad); FB.run(D(2026, 11, 26)); FB.due(D(2026, 11, 26)); FB.week(D(2026, 11, 26)); FB.insight(D(2026, 11, 26)); FB.plan(D(2026, 11, 26)); FB.reminder(D(2026, 11, 26)); ex(['open', 'daily', 'off'].includes(FB.get().remind) && [10, 30, 60, 120].includes(FB.get().gap), 'damaged data (' + bad.slice(0, 14) + ') still gives a working start'); }
      catch (e) { fail('Battle rule: damaged data (' + bad.slice(0, 14) + ') makes the code throw: ' + e.message); }
    }
    { const { FB, store } = fresh(); FB.begin(D(2026, 11, 1, 8)); FB.erase(); ex(!('forge.battle.v1' in store) && FB.run(D(2026, 11, 26)).started === false, 'erasing removes the data and starts clean'); }
    checked++;
  } catch (e) { fail('Battle checks could not run: ' + e.message); }
}

// ---- v2.7: the stand-firm screen on any tab (the hub lifts Forge), the armor of God, your reasons and your person, and a look at Battle, Forge and Cash on Today ----
{
  const forge = path.join(www, 'apps', 'forge');
  const rd = (f) => fs.readFileSync(path.join(forge, f), 'utf8');
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
  try {
    const hub = fs.readFileSync(path.join(www, 'index.html'), 'utf8'), today = fs.readFileSync(path.join(www, 'apps', 'today', 'index.html'), 'utf8');
    const vb = rd('v-battle.js'), boot = rd('boot.js'), bjs = rd('battle.js'), bd = rd('battle-data.js'), fhtml = rd('index.html');

    // 1. the hub: a lifted frame sits above the bar, only Forge may ask, the bar and the other apps are inert, and Back closes the lifted screen first
    if (!/iframe\.lift\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0[^}]*z-index:\s*50/.test(hub) || !/body\.lifted #stage\s*\{[^}]*z-index:\s*50/.test(hub)) fail('the hub must lift a frame over the whole screen: iframe.lift (fixed, inset 0, z-index 50) and body.lifted #stage above the bar (z-index 10)');
    if (!/d\.hubLift\s*\|\|\s*d\.hubDrop/.test(hub) || !/from\s*===\s*'forge'/.test(hub)) fail('the hub must answer hubLift and hubDrop, and only from the Forge frame');
    if (!/hubLifted/.test(hub) || !/inert/.test(hub)) fail('the hub must tell the lifted frame (hubLifted) and make the bar and the other apps inert while it is lifted');
    if (!/frames\[lifted\]\s*\|\|\s*frames\[cur\]/.test(hub)) fail('the Android back button must ask the lifted frame first (frames[lifted] || frames[cur])');
    if (!/function standEarly/.test(hub) || !/b\.where!=='forge'/.test(hub) || !/b\.remind!=='off'/.test(hub)) fail('the hub must load Forge at launch only when the stand-firm screen can be due on any tab (not for "Off" or "Only in Forge")');
    if (/\.lift\b/.test(strip(rd('index.html')))) fail('Forge must not style the hub\'s .lift class');
    checked++;

    // 2. Forge: lifts only when it is not the open tab and the setting is "Anywhere in TS", puts itself back when the layer closes, and takes the focus when lifted
    if (!/where\s*===\s*'any'\s*&&\s*lift\(true\)/.test(vb) || !/window\.parent\s*===\s*window/.test(vb)) fail('v-battle.js remind(): a frame that is not on screen may show the screen only with where === "any", by asking the hub to lift it (and never when Forge runs on its own)');
    if (!/if\s*\(lifted\)\s*lift\(false\)/.test(vb)) fail('v-battle.js close() must put the frame back (lift(false)) when the layer was lifted');
    if (!/hubLift:\s*1/.test(vb) || !/hubDrop:\s*1/.test(vb)) fail('v-battle.js must send hubLift and hubDrop to the hub');
    if (!/d\.hubLifted/.test(boot) || !/FU\.battle\.focus\(\)/.test(boot)) fail('boot.js must put the focus on the screen when the hub says the frame was lifted (hubLifted)');
    if (!/FU\.battle\.soon\(\);/.test(boot) || /if\s*\(!BG\)\s*FU\.battle\.soon/.test(boot)) fail('boot.js must start the stand-firm check in a background frame too (it decides whether to lift)');
    if (!/goView\s*===\s*'urge'/.test(boot) || !/FU\.battle\.urge\(\)/.test(boot)) fail('boot.js must open the urge screen for goView "urge" (the button on Today)');
    if (!/where/.test(vb) || !/'Anywhere in TS'/.test(vb) || !/'Only in Forge'/.test(vb)) fail('the Battle settings must offer "Anywhere in TS" and "Only in Forge"');
    checked++;

    // 3. Today only reads: it loads the code it needs in order, asks Battle itself for its numbers, and never calls anything that writes Forge, Cash or Battle data
    const names = ['shared/ts.js', 'data.js', 'core.js', 'cash/core.js', 'battle-data.js', 'battle.js'];
    const tsrc = (n) => n === 'shared/ts.js' ? '../../shared/ts.js' : n === 'cash/core.js' ? '../cash/core.js' : '../forge/' + n;
    const pos = names.map((n) => today.indexOf('src="' + tsrc(n) + '"'));
    names.forEach((n, i) => { if (pos[i] < 0) fail('apps/today/index.html does not load ' + tsrc(n)); });
    if (pos.some((x, i) => i && x < pos[i - 1])) fail('apps/today/index.html must load ts.js, forge/data.js, forge/core.js, cash/core.js, forge/battle-data.js and forge/battle.js in that order');
    const tcode = strip(today);
    if (/\b(?:FG\.(?:save|erase|saveReview|setShift|detoxStart|detoxEnd|day)|CASH\.(?:save|add|update|remove|restore|reset|setBudget|setCur|setFlag|setRem|addAcct|editAcct|delAcct|addCat|renameCat|delCat|setBalance)|FB\.(?:save|erase|begin|slip|undo|urgeStart|urgeEnd|mark|practice|set|seeArmor|shown))\(/.test(tcode)) fail('Today must only read Forge, Cash and Battle: it calls something that writes');
    if (/forge\.battle\.v1|['"]forge\.v1['"]\s*,\s*(?!\))/.test(tcode.replace(/TS\.rd\('forge\.v1'\)/g, ''))) fail('Today must not name the Battle key (use FB.KEY) or write forge.v1');
    if (!/FB\.run\(now\)/.test(tcode) || !/FB\.armor\(now\)/.test(tcode) || !/FB\.armorStrip\(now\)/.test(tcode)) fail('the Battle card on Today must take every number from FB (run, armor, armorStrip), so Today and Battle never differ');
    if (!/TS\.rd\(FB\.KEY\)/.test(tcode) || !/TS\.rd\('forge\.v1'\)/.test(tcode) || !/TS\.rd\('cash\.v1'\)/.test(tcode)) fail('Today must check that each record can be read before it calls FG.load, CASH.load or FB.load (those would write a fresh record when none is there)');
    if (!/data-view="urge"/.test(today) || !/data-view="battle"/.test(today)) fail('the Battle card on Today needs "I feel an urge" (view urge) and "Open Battle" (view battle)');
    checked++;

    // 4. the armor of God: seven pieces, in Ephesians 6:14-18 (KJV), each with its day and an icon
    const exec = (src) => { const w = {}; w.window = w; vm.createContext(w); vm.runInContext(src, w); return w; };
    const FBD = exec(bd).FBD;
    const KJV = { belt: ['Ephesians 6:14', 'Stand therefore, having your loins girt about with truth'], plate: ['Ephesians 6:14', 'and having on the breastplate of righteousness'], shoes: ['Ephesians 6:15', 'And your feet shod with the preparation of the gospel of peace'], shield: ['Ephesians 6:16', 'Above all, taking the shield of faith, wherewith ye shall be able to quench all the fiery darts of the wicked'], helmet: ['Ephesians 6:17', 'And take the helmet of salvation'], sword: ['Ephesians 6:17', 'and the sword of the Spirit, which is the word of God'], prayer: ['Ephesians 6:18', 'Praying always with all prayer and supplication in the Spirit'] };
    const A = FBD.ARMOR;
    if (A.length !== 7 || A.map((p) => p.id).join() !== 'belt,plate,shoes,shield,helmet,sword,prayer' || A.map((p) => p.day).join() !== '1,3,7,14,30,60,90') fail('the armor must be seven pieces (belt, plate, shoes, shield, helmet, sword, prayer) at days 1, 3, 7, 14, 30, 60, 90');
    A.forEach((p) => { const k = KJV[p.id]; if (!k || p.ref !== k[0] || p.t !== k[1]) fail('armor piece ' + p.id + ' must quote ' + (k && k[0]) + ' word for word (KJV): "' + (k && k[1]) + '"'); if (!p.name || !p.use) fail('armor piece ' + p.id + ' needs a name and a line on how to use it'); const ic = FBD.ICONS[p.id]; if (!ic || !/<path|<rect|<circle/.test(ic.b || '')) fail('armor piece ' + p.id + ' has no icon'); });
    if (Object.keys(FBD.ICONS).sort().join() !== A.map((p) => p.id).sort().join()) fail('every armor piece has exactly one icon, and no icon is left over');
    if (!FBD.TEXT.armor || !FBD.TEXT.whyHint || !FBD.TEXT.person) fail('battle-data.js TEXT needs armor, whyHint and person');
    if (/fill\s*=\s*["']#|stroke\s*=\s*["']#|#[0-9a-f]{3,6}\b/i.test(JSON.stringify(FBD.ICONS))) fail('armor icons must take their colour from the page (currentColor): no colour inside the icons');
    checked++;

    // 5. the new rules, on a made-up clock (Thursday 26 Nov 2026, 20:30)
    const fresh = (stored) => {
      const store = {}, w = {};
      if (stored !== undefined) store['forge.battle.v1'] = stored;
      w.window = w; w.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
      w.navigator = {}; w.document = { getElementById() { return null; }, addEventListener() { } }; w.addEventListener = () => { };
      const FIXED = new Date(2026, 10, 26, 20, 30).getTime();
      w.Date = class extends Date { constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); } static now() { return FIXED; } };
      vm.createContext(w);
      for (const f of ['shared/ts.js', 'apps/forge/data.js', 'apps/forge/prompt.js', 'apps/forge/core.js', 'apps/forge/battle-data.js', 'apps/forge/battle.js']) vm.runInContext(fs.readFileSync(path.join(www, f), 'utf8'), w, { filename: f });
      w.FG.load(); return { FB: w.FB, store };
    };
    const ex = (c, m) => { if (!c) fail('Battle rule (v2.7): ' + m); };
    const D = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi);
    {
      const { FB } = fresh(); FB.begin(D(2026, 11, 1, 8));
      const a = FB.armor(D(2026, 11, 11));
      ex(a.kept === 10 && a.n === 3 && a.next.piece.id === 'shield' && a.next.left === 4, '10 clean days = 3 pieces (belt, plate, shoes); the shield is 4 days away');
      FB.slip('', D(2026, 11, 11, 23, 30));
      ex(FB.armor(D(2026, 11, 11, 23, 40)).n === 3 && FB.armor(D(2026, 11, 11, 23, 40)).kept === 10, 'a fall never takes a piece of armor away');
      ex(FB.armor(D(2026, 11, 14, 10)).kept === 13 && FB.armor(D(2026, 11, 14, 10)).n === 3 && FB.armor(D(2026, 11, 15, 10)).kept === 14 && FB.armor(D(2026, 11, 15, 10)).n === 4, 'days kept add up over runs (the fall day is day 0: 10 kept + 3 = 13 on the 14th, 14 on the 15th: the shield)');
      ex(FB.armorNew(D(2026, 11, 16, 10)).id === 'shield' && FB.seeArmor(D(2026, 11, 16, 10)) && FB.armorNew(D(2026, 11, 16, 10)) === null && !FB.seeArmor(D(2026, 11, 16, 10)), 'a new piece is announced once, then marked as seen');
      FB.slip('', D(2026, 11, 20, 10)); ex(FB.undo(D(2026, 11, 20, 10, 1)) && FB.armor(D(2026, 11, 20, 10, 2)).kept === FB.armor(D(2026, 11, 16, 10)).kept + 4, 'taking back a fall gives back the days kept too');
    }
    {
      const { FB } = fresh(); FB.begin(D(2026, 11, 20, 8));
      ex(FB.set('where', 'forge') && FB.get().where === 'forge' && FB.set('where', 'any') && !FB.set('where', 'mars') && FB.get().where === 'any', 'the setting "where" takes any or forge, and refuses anything else');
      ex(FB.set('why.0', '  I want   to be a man I respect ') && FB.whys()[0] === 'I want to be a man I respect' && FB.set('why.2', 'x'.repeat(500)) && FB.whys()[1].length === FB.WHYMAX && !FB.set('why.3', 'no'), 'a reason is tidied, cut to its length, and only three exist');
      ex(FB.set('person.name', 'Pastor Daniel') && FB.set('person.tel', '0812 3456 7890') && FB.contact().name === 'Pastor Daniel' && FB.waDigits('0812 3456 7890') === '6281234567890' && FB.waDigits('+62 812-3456-7890') === '6281234567890', 'a person: name, a phone number tidied, and the WhatsApp number (0 becomes 62)');
      const mon = D(2026, 11, 23, 9), sun = D(2026, 11, 22, 9);
      ex(FB.focus(sun).id === 'pride' && FB.focus(mon).id === 'greed', 'the focus sin follows the weekday: Sunday Pride, Monday Greed');
      ex(FB.practice('greed', 1, mon) && FB.practiced('greed', mon) && !FB.practice('vanity', 1, mon), 'a practice is ticked for a day, an unknown sin is refused');
    }
    for (const bad of ['{"total":"x","seen":99,"why":[1,{}],"person":"x","where":"mars","start":"2026-11-01","days":{"2026-11-01":{"p":"x"}}}', '{"total":-5,"seen":-1,"why":"text","person":{"tel":"abc","name":5},"start":"2026-11-01","runs":[{"from":"2026-10-01","to":"2026-10-11","days":"9"}]}']) {
      try { const { FB } = fresh(bad); FB.run(D(2026, 11, 26)); FB.armor(D(2026, 11, 26)); FB.armorStrip(D(2026, 11, 26)); FB.armorNew(D(2026, 11, 26)); FB.whys(); FB.contact(); FB.week(D(2026, 11, 26)); FB.strength(D(2026, 11, 26)); FB.danger(D(2026, 11, 26)); ex(['any', 'forge'].includes(FB.get().where) && FB.get().seen >= 0 && FB.get().seen <= 7 && FB.get().total >= 0 && FB.get().why.length === 3, 'damaged v2.7 fields are made safe'); }
      catch (e) { fail('Battle rule (v2.7): damaged data (' + bad.slice(0, 20) + ') makes the code throw: ' + e.message); }
    }
    { const { FB, store } = fresh(); FB.begin(D(2026, 11, 1, 8)); FB.set('why.0', 'x'); FB.erase(); ex(!('forge.battle.v1' in store) && FB.whys().length === 0, 'erasing Battle also erases your reasons and your person'); }
    checked++;

    // 6. the screens: reasons and person on the stand-firm and urge screens, Call and WhatsApp through the phone's own apps, the lock from the urge screen, no new storage key
    if (!/FG\.lock\.start\(30,\s*false/.test(vb) || !/FU\.lock\.sync\(true\)/.test(vb)) fail('the urge screen must start a 30-minute lock through FG.lock.start and FU.lock.sync');
    if (!/'tel:\+'/.test(bjs) || !/wa\.me\//.test(bjs) || !/A\.openUrl/.test(vb)) fail('Call and WhatsApp on the urge screen must be tel: and wa.me/ links (battle.js contact), opened through the App plugin (openUrl in v-battle.js)');
    if (/\b(?:setItem|wr)\(\s*['"]/.test(strip(vb))) fail('v-battle.js must not write a storage key by name');
    if ((vb.match(/whyBlock\(\) \+ vo\(v\)/g) || []).length < 2) fail('on the stand-firm screen (started and not started) your reasons come before the verse, so they are on screen without scrolling');
    if (!/\.armor\s*\{[^}]*flex-wrap:\s*wrap/.test(fhtml)) fail('the armor tiles must wrap into two rows (4 and 3), so each is wide enough to tap');
    checked++;
  } catch (e) { fail('v2.7 checks could not run: ' + e.message); }
}
// ---- v2.8: data cannot be lost. One door for storage, a copy layer, a pinned origin, a locked install ----
{
  try {
    const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
    const ex = (c, m) => { if (!c) fail('Data safety (v2.8): ' + m); else checked++; };

    // 1. Local data is stored per origin. If the origin or the app id ever changes, the phone shows an empty app.
    const cap = JSON.parse(read('capacitor.config.json'));
    ex(cap.appId === 'com.triyani.commandhub', 'appId must stay com.triyani.commandhub, or the phone treats the app as a different one');
    ex(cap.server && cap.server.androidScheme === 'https' && cap.server.hostname === 'localhost', 'capacitor.config.json must pin server.androidScheme "https" and hostname "localhost" (local data is stored per origin)');

    // 2. Builds install exactly what was tested.
    ex(fs.existsSync(path.join(root, 'package-lock.json')), 'package-lock.json must be committed');
    const wf = read('.github/workflows/build-apk.yml');
    ex(/run: npm ci\b/.test(wf) && !/run: npm install\b/.test(wf), 'the workflow must install with npm ci, not npm install');
    ex(/scripts\/test-safe\.mjs/.test(wf), 'the workflow must run scripts/test-safe.mjs before it builds');
    const lock = JSON.parse(read('package-lock.json')), pkg = JSON.parse(read('package.json'));
    for (const n of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) ex(lock.packages && lock.packages['node_modules/' + n], 'package-lock.json is missing ' + n + ' (run: npm install --package-lock-only)');

    // 3. One door for storage. Saving goes through TS.wr (verified, reports failures), deleting through TS.erase (copies forget too).
    const doors = [
      ['www/index.html', /^'hub\.tab'$/],
      ['www/apps/today/index.html', /^'hub\.(celebrated|lastBackup)'$/],
      ['www/apps/trading/app.js', /^KEY\s*\+\s*'\.tab'$/],
      ['www/apps/berserker/index.html', /^"apex_"\s*\+\s*key$/], // only the branch that runs when shared/ts.js is missing
    ];
    for (const file of walk(www)) {
      if (!/\.(js|html)$/.test(file) || /shared[\\/](ts|safe)\.js$/.test(file)) continue;
      for (const m of fs.readFileSync(file, 'utf8').matchAll(/localStorage\.(setItem|removeItem|clear)\(\s*([^,)]*)/g)) {
        const okDoor = m[1] === 'setItem' && doors.some(([f, re]) => f === rel(file) && re.test(m[2].trim()));
        ex(okDoor, rel(file) + ': localStorage.' + m[1] + '(' + m[2].trim() + ') goes around the shared storage layer. Use TS.wr(key, value) to save and TS.erase(key) to delete.');
      }
    }
    for (const [f, re, why] of [
      ['www/apps/goals/app.js', /TS\.rd\(KEY\)/, 'Goals must load through TS.rd'], ['www/apps/goals/app.js', /TS\.wr\(KEY,\s*DB\)/, 'Goals must save through TS.wr'],
      ['www/apps/trading/app.js', /TS\.rd\(KEY\)/, 'Trading must load through TS.rd'], ['www/apps/trading/app.js', /TS\.wr\(KEY,\s*S\)/, 'Trading must save through TS.wr'],
      ['www/apps/berserker/index.html', /TS\.wr\("apex_"\s*\+\s*key/, 'Berserker must save through TS.wr'], ['www/apps/berserker/index.html', /TS\.rd\("apex_"\s*\+\s*key/, 'Berserker must load through TS.rd'],
      ['www/apps/cash/core.js', /T\.erase\(KEY\)/, 'Cash must erase through T.erase'], ['www/apps/forge/core.js', /T\.erase\(KEY\)/, 'Forge must erase through T.erase'], ['www/apps/forge/battle.js', /T\.erase\(KEY\)/, 'Battle must erase through T.erase'],
    ]) ex(re.test(read(f)), why);
    for (const f of ['www/apps/trading/index.html', 'www/apps/berserker/index.html']) ex(/shared\/ts\.js/.test(read(f)), f + ' must load shared/ts.js (it saves through TS.wr)');

    // 4. The copy layer runs in the hub and is shown on Today. Neither may drop it.
    const hub = read('www/index.html'), today = read('www/apps/today/index.html');
    ex(/<script src="shared\/safe\.js">/.test(hub) && /TSSafe\.start\(/.test(hub), 'the hub must load shared/safe.js and start it');
    ex(/hubStore/.test(hub) && /TSSafe\.report/.test(hub), 'the hub must pass save failures and damage reports to TSSafe.report');
    ex(/<script src="\.\.\/\.\.\/shared\/safe\.js">/.test(today) && /id="safety"/.test(today), 'Today must load shared/safe.js and show the Data safety card');
    // erase must reach the copies: TS.erase writes the purge request that safe.js acts on
    const tsjs = read('www/shared/ts.js'), safejs = read('www/shared/safe.js');
    ex(/ts\.purge/.test(tsjs) && /ts\.purge/.test(safejs), 'TS.erase and safe.js must share the ts.purge request, or erase leaves copies behind');
    ex(/ts\.restoring/.test(tsjs) && /ts\.restoring/.test(safejs), 'writes must be blocked while a restore holds ts.restoring');
    ex(fs.existsSync(path.join(root, 'scripts/test-safe.mjs')), 'scripts/test-safe.mjs must exist');
  } catch (e) { fail('v2.8 checks could not run: ' + e.message); }
}
// ---- v2.9: the Tri-Wheel. 21 traits that all move, a stylesheet that touches nothing it does not own, colour kept in one file ----
{
  try {
    const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
    const ex = (c, m) => { if (!c) fail('Tri-Wheel (v2.9): ' + m); else checked++; };

    // 1. The engine: the registry and the event catalog must agree with each other (no dead nodes, real opposites, real apps).
    const store = {};
    const ctx = { localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
      console, JSON, Math, Date, Object, Array, Number, String, parseInt, setTimeout, clearTimeout };
    ctx.window = ctx; ctx.parent = ctx;
    vm.createContext(ctx); vm.runInContext(read('www/shared/ts.js'), ctx, { filename: 'ts.js' });
    const P = ctx.TS_PILLARS;
    ex(!!P && typeof P.recordEvent === 'function' && typeof P.getState === 'function' && typeof P.getNetAlignment === 'function', 'shared/ts.js must expose TS_PILLARS.recordEvent, getState and getNetAlignment');
    for (const problem of (P ? P._validate() : ['TS_PILLARS is missing'])) fail('Tri-Wheel (v2.9): ' + problem);
    ex(P && P.recordEvent('lesson.done').ok === true && P.getState().traits.diligence.val > 0, 'a recorded event must move the wheel');
    ex(/scripts\/test-pillars\.mjs/.test(read('.github/workflows/build-apk.yml')), 'the workflow must run scripts/test-pillars.mjs before it builds');

    // 2. The stylesheet: tw.css owns the colour, touches nothing else, and is pulled in by ts.css.
    const tw = read('www/shared/tw.css'), tsCss = read('www/shared/ts.css');
    ex(/^(\s*\/\*[\s\S]*?\*\/)*\s*@import url\("tw\.css"\);/.test(tsCss), 'ts.css must start (after comments) with @import url("tw.css");');
    const bare = tw.replace(/\/\*[\s\S]*?\*\//g, '');
    const stack = []; let buf = '';
    for (const ch of bare) {
      if (ch === '{') { const prelude = buf.trim(), parent = stack[stack.length - 1] || ''; stack.push(prelude); buf = '';
        if (prelude.startsWith('@')) ex(/^@(media|keyframes)\b/.test(prelude), 'tw.css may only use @media and @keyframes, found: ' + prelude);
        else if (!parent.startsWith('@keyframes')) for (const sel of prelude.split(',')) ex(/^(\.tw[\w-]*|:root)(?![\w-])/.test(sel.trim()), 'tw.css selector "' + sel.trim() + '" would reach outside the Tri-Wheel: every selector must start with .tw (or be :root)'); }
      else if (ch === '}') { stack.pop(); buf = ''; } else buf += ch;
    }
    ex(stack.length === 0, 'tw.css has unbalanced braces');
    const declared = new Set([...bare.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])), inline = new Set(['--lv', '--v', '--hp']);
    for (const m of bare.matchAll(/var\(\s*(--[\w-]+)/g)) ex(declared.has(m[1]) || inline.has(m[1]), 'tw.css uses ' + m[1] + ', which nothing defines');
    // the palette is exactly the one specified
    for (const [name, hex] of [['--bg-void', '#000000'], ['--surface-card', '#0a0a0c'], ['--border-ink', '#ffffff'], ['--c-virtue', '#ffd700'], ['--glow-virtue', '#00f0ff'],
      ['--c-sin', '#ff2a55'], ['--glow-sin', '#39ff14'], ['--c-factor', '#9d4edd'], ['--glow-factor', '#4cc9f0']])
      ex(new RegExp(name + '\\s*:\\s*' + hex + '\\b', 'i').test(bare), 'tw.css must define ' + name + ': ' + hex);
    // and colour is used through the tokens everywhere else, never copied around as hex
    const neon = /#(ffd700|00f0ff|ff2a55|39ff14|9d4edd|4cc9f0)\b/i;
    for (const file of walk(www)) {
      if (!/\.(js|html|css)$/.test(file) || /shared[\\/]tw\.css$/.test(file)) continue;
      ex(!neon.test(fs.readFileSync(file, 'utf8')), rel(file) + ' contains a Tri-Wheel neon colour as a hex code. Use var(--c-virtue), var(--glow-sin) and the other tokens from tw.css.');
    }
  } catch (e) { fail('v2.9 checks could not run: ' + e.message); }
}
console.log(`${checked} checks, ${errors} problem${errors === 1 ? '' : 's'}`);
process.exit(errors ? 1 : 0);
