#!/usr/bin/env node
/* Adds the App Lock native code (native/android) to the Android project that "npx cap add android" generates.
     node scripts/add-android-lock.mjs apply  [androidDir]   copy the Java and resource files, patch the manifest and MainActivity
     node scripts/add-android-lock.mjs remove [androidDir]   put the project back exactly as it was (the build does this if the native code does not compile)
     node scripts/add-android-lock.mjs test                  run the self-test on a made-up Android project (scripts/check.mjs does this too)
   The android/ folder is made fresh on every build and is not kept in git, so this script is how the native part gets in.
   Any problem restores the project and exits with an error, so the build can carry on without App Lock. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const NATIVE = path.join(ROOT, 'native', 'android');
const BACKUP = '.applock-backup';
const JAVA = ['AppLockStore.java', 'AppLockService.java', 'AppLockPlugin.java'];
const RES = [['xml', 'applock_accessibility.xml'], ['values', 'applock_strings.xml']];

const read = (p) => fs.readFileSync(p, 'utf8');
const rel = (base, p) => path.relative(base, p).split(path.sep).join('/');

function findFile(dir, name) {
  if (!fs.existsSync(dir)) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const f = findFile(p, name); if (f) return f; }
    else if (e.name === name) return p;
  }
  return null;
}

/* are the tags of an XML text opened and closed in order? (enough to catch a broken patch; comments and the xml header are skipped) */
export function balanced(xml) {
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)([^<>]*?)(\/?)>/g, st = [];
  let m;
  while ((m = re.exec(xml))) {
    if (m[0].startsWith('<!--') || m[0].startsWith('<?')) continue;
    if (m[4]) continue;
    if (m[1]) { if (st.pop() !== m[2]) return false; } else st.push(m[2]);
  }
  return st.length === 0;
}

/* put the <queries> block before <application> and the <service> at the end of it; running it twice changes nothing */
export function patchManifest(xml, queries, service) {
  if (xml.includes('AppLockService')) return xml;
  const open = xml.search(/<application[\s>]/);
  const close = xml.lastIndexOf('</application>');
  if (open < 0 || close < 0) throw new Error('the manifest has no <application> element');
  let out = xml;
  if (/<queries[\s>]/.test(xml)) {
    /* a <queries> block exists already: add our intents inside it */
    const inner = /<queries[^>]*>([\s\S]*?)<\/queries>/.exec(queries)[1];
    out = out.replace(/<\/queries>/, () => inner.trim() + '\n    </queries>');
  } else {
    out = out.slice(0, open) + queries.trim() + '\n\n    ' + out.slice(open);
  }
  const end = out.lastIndexOf('</application>');
  out = out.slice(0, end) + '    ' + service.trim() + '\n\n    ' + out.slice(end);
  return out;
}

export function remove(androidDir, log = () => { }) {
  const b = path.join(androidDir, BACKUP), sp = path.join(b, 'state.json');
  if (!fs.existsSync(sp)) { log('App Lock: nothing to remove.'); return false; }
  const st = JSON.parse(read(sp));
  fs.copyFileSync(path.join(b, 'AndroidManifest.xml'), path.join(androidDir, st.manifest));
  fs.copyFileSync(path.join(b, 'MainActivity.java'), path.join(androidDir, st.activity));
  for (const f of st.created) { try { fs.unlinkSync(path.join(androidDir, f)); } catch (e) { /* already gone */ } }
  fs.rmSync(b, { recursive: true, force: true });
  log('App Lock: removed. The project is back as it was.');
  return true;
}

export function apply(androidDir, log = () => { }) {
  const main = path.join(androidDir, 'app', 'src', 'main'), manifestPath = path.join(main, 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) throw new Error('no AndroidManifest.xml under ' + main);
  const activity = findFile(path.join(main, 'java'), 'MainActivity.java');
  if (!activity) throw new Error('no MainActivity.java under ' + path.join(main, 'java'));
  if (fs.existsSync(path.join(androidDir, BACKUP))) remove(androidDir, log);          /* run before: start from the original files, so the result is the same every time */
  const src = read(activity), pm = /^\s*package\s+([\w.]+)\s*;/m.exec(src);
  if (!pm) throw new Error('MainActivity.java has no package line');
  if (!/extends\s+BridgeActivity/.test(src)) throw new Error('MainActivity does not extend BridgeActivity, so it is not the file this script expects');
  const pkg = pm[1], b = path.join(androidDir, BACKUP), created = [];
  fs.mkdirSync(b, { recursive: true });
  fs.copyFileSync(manifestPath, path.join(b, 'AndroidManifest.xml'));
  fs.copyFileSync(activity, path.join(b, 'MainActivity.java'));
  fs.writeFileSync(path.join(b, 'state.json'), JSON.stringify({ manifest: rel(androidDir, manifestPath), activity: rel(androidDir, activity), created }));
  const save = () => fs.writeFileSync(path.join(b, 'state.json'), JSON.stringify({ manifest: rel(androidDir, manifestPath), activity: rel(androidDir, activity), created }));
  try {
    const fill = (t) => t.replace(/__PACKAGE__/g, pkg);
    const put = (to, text) => {
      if (fs.existsSync(to)) throw new Error('a file is already there: ' + rel(androidDir, to));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, text); created.push(rel(androidDir, to)); save();
    };
    for (const f of JAVA) put(path.join(path.dirname(activity), f), fill(read(path.join(NATIVE, 'java', f))));
    for (const [d, f] of RES) put(path.join(main, 'res', d, f), fill(read(path.join(NATIVE, 'res', d, f))));
    const xml = patchManifest(read(manifestPath), fill(read(path.join(NATIVE, 'manifest', 'queries.xml'))), fill(read(path.join(NATIVE, 'manifest', 'service.xml'))));
    if (!balanced(xml) || !xml.includes(pkg + '.AppLockService') || !/<queries[\s>]/.test(xml)) throw new Error('the patched manifest does not look right');
    fs.writeFileSync(manifestPath, xml);
    fs.writeFileSync(activity, fill(read(path.join(NATIVE, 'java', 'MainActivity.java'))));
    log('App Lock: added to ' + pkg + ' (' + created.length + ' files, the manifest and MainActivity).');
  } catch (e) {
    remove(androidDir, log);
    throw e;
  }
}

/* ---------- self-test: a made-up project shaped like the one Capacitor 6 generates ---------- */
const FAKE_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:theme="@style/AppTheme">

        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths"></meta-data>
        </provider>
    </application>

    <!-- Permissions -->

    <uses-permission android:name="android.permission.INTERNET" />
</manifest>
`;
const FAKE_ACTIVITY = 'package com.triyani.commandhub;\n\nimport com.getcapacitor.BridgeActivity;\n\npublic class MainActivity extends BridgeActivity {}\n';

function snapshot(dir) {
  const out = {};
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[rel(dir, p)] = read(p); } };
  walk(dir);
  return out;
}

export function selfTest() {
  const bad = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'applock-test-'));
  const make = (manifest, activity) => {
    const a = path.join(fs.mkdtempSync(path.join(tmp, 'p-')), 'android'), main = path.join(a, 'app', 'src', 'main'), j = path.join(main, 'java', 'com', 'triyani', 'commandhub');
    fs.mkdirSync(j, { recursive: true }); fs.mkdirSync(path.join(main, 'res', 'values'), { recursive: true });
    fs.writeFileSync(path.join(main, 'AndroidManifest.xml'), manifest); fs.writeFileSync(path.join(j, 'MainActivity.java'), activity);
    fs.writeFileSync(path.join(main, 'res', 'values', 'strings.xml'), '<resources><string name="app_name">TS</string></resources>\n');
    return a;
  };
  const expect = (c, m) => { if (!c) bad.push(m); };
  try {
    /* 1. apply, apply again, remove */
    const a = make(FAKE_MANIFEST, FAKE_ACTIVITY), before = snapshot(a);
    apply(a);
    const after = snapshot(a), mf = after['app/src/main/AndroidManifest.xml'], act = after['app/src/main/java/com/triyani/commandhub/MainActivity.java'];
    expect(balanced(FAKE_MANIFEST) && balanced(mf), 'the manifest is not balanced after apply');
    expect(mf.includes('com.triyani.commandhub.AppLockService') && mf.includes('BIND_ACCESSIBILITY_SERVICE') && mf.includes('android.intent.category.HOME') && /<queries>/.test(mf), 'the manifest lacks the service or the queries');
    expect(mf.indexOf('<queries>') < mf.indexOf('<application'), '<queries> must come before <application>');
    expect(mf.indexOf('AppLockService') < mf.lastIndexOf('</application>'), 'the service must sit inside <application>');
    expect(!/__PACKAGE__/.test(JSON.stringify(after)), 'a __PACKAGE__ placeholder is left in the project');
    expect(/registerPlugin\(AppLockPlugin\.class\);\s*super\.onCreate/.test(act), 'MainActivity must register the plugin before super.onCreate');
    for (const f of ['AppLockStore.java', 'AppLockService.java', 'AppLockPlugin.java']) expect(after['app/src/main/java/com/triyani/commandhub/' + f] && after['app/src/main/java/com/triyani/commandhub/' + f].startsWith('package com.triyani.commandhub;'), f + ' is missing or has the wrong package');
    expect(!!after['app/src/main/res/xml/applock_accessibility.xml'] && !!after['app/src/main/res/values/applock_strings.xml'], 'the resource files are missing');
    apply(a);
    const again = snapshot(a);
    expect(JSON.stringify(Object.keys(again).sort()) === JSON.stringify(Object.keys(after).sort()) && again['app/src/main/AndroidManifest.xml'] === mf, 'applying twice changed the result');
    remove(a);
    expect(JSON.stringify(snapshot(a)) === JSON.stringify(before), 'remove did not restore the project exactly');
    expect(remove(a) === false, 'remove with nothing to remove should say so');
    /* 2. a manifest that already has a <queries> block */
    const q = make(FAKE_MANIFEST.replace('<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />', '<queries><package android:name="com.example.other" /></queries>\n    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />'), FAKE_ACTIVITY);
    apply(q);
    const qm = read(path.join(q, 'app/src/main/AndroidManifest.xml'));
    expect((qm.match(/<queries>/g) || []).length === 1 && qm.includes('com.example.other') && qm.includes('android.intent.category.LAUNCHER') && balanced(qm), 'an existing <queries> block was not extended correctly');
    /* 3. a project that is not what we expect is left untouched */
    const w = make(FAKE_MANIFEST, FAKE_ACTIVITY.replace('extends BridgeActivity', 'extends Object')), wb = snapshot(w);
    let threw = false; try { apply(w); } catch (e) { threw = true; }
    expect(threw && JSON.stringify(snapshot(w)) === JSON.stringify(wb), 'an unexpected MainActivity must stop the script and leave the project untouched');
    const nm = make('<manifest></manifest>', FAKE_ACTIVITY), nb = snapshot(nm);
    threw = false; try { apply(nm); } catch (e) { threw = true; }
    expect(threw && JSON.stringify(snapshot(nm)) === JSON.stringify(nb), 'a manifest without <application> must stop the script and leave the project untouched');
  } catch (e) { bad.push('the self-test crashed: ' + e.message); }
  fs.rmSync(tmp, { recursive: true, force: true });
  return bad;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] || 'apply', dir = path.resolve(process.argv[3] || path.join(ROOT, 'android'));
  try {
    if (mode === 'apply') apply(dir, console.log);
    else if (mode === 'remove') remove(dir, console.log);
    else if (mode === 'test') { const bad = selfTest(); if (bad.length) { bad.forEach((m) => console.error('PROBLEM: ' + m)); process.exit(1); } console.log('App Lock patch script: self-test passed.'); }
    else { console.error('usage: add-android-lock.mjs apply|remove [androidDir] | test'); process.exit(2); }
  } catch (e) { console.error('App Lock: ' + e.message); process.exit(1); }
}
