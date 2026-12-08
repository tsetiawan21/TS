package __PACKAGE__;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Build;
import android.os.SystemClock;
import android.telecom.TelecomManager;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * App Lock settings and rules, with no screen code in it.
 *
 * The TS web app computes the lock windows (it knows your shifts, your bed time and your deep work hours) and pushes them here
 * as absolute times in epoch milliseconds, together with the list of apps to lock. They are saved in SharedPreferences, so the
 * lock keeps working after a restart and while TS is closed. AppLockService asks this class one question for every window
 * change: "is a lock running now, and does it cover this app?".
 */
final class AppLockStore {
    private static final String PREFS = "ts_applock";
    private static final String K_CONFIG = "config";
    private static final String K_STATS = "stats";
    private static final int MAX_APPS = 400;
    private static final int MAX_WINDOWS = 200;
    private static final int STATS_DAYS = 21;
    /** One lock window is never longer than this, and one that starts further away than the horizon is ignored: a wrong plan must not lock Settings for good. */
    private static final long MAX_WINDOW_MS = 72L * 3600000L;
    private static final long MAX_AHEAD_MS = 15L * 86400000L;

    /** Never locked, whatever the web app sends: the system UI, the phone and emergency apps, the permission dialogs. */
    private static final String[] NEVER = {
        "android", "com.android.systemui",
        "com.android.phone", "com.android.server.telecom", "com.android.emergency",
        "com.android.dialer", "com.google.android.dialer", "com.samsung.android.dialer",
        "com.android.incallui", "com.samsung.android.incallui", "com.android.contacts",
        "com.google.android.permissioncontroller", "com.android.permissioncontroller"
    };

    /** Added to the lock when "strict" is on: Settings and the package installer, so the lock is harder to switch off. */
    private static final String[] STRICT = {
        "com.android.settings", "com.android.packageinstaller", "com.google.android.packageinstaller",
        "com.samsung.android.packageinstaller", "com.miui.packageinstaller"
    };

    private static volatile Config cache = null;
    private static volatile Set<String> protCache = null;
    private static volatile long protAt = 0;
    private static volatile Set<String> kbCache = null;
    private static volatile long kbAt = 0;

    private AppLockStore() { }

    /** An immutable copy of what the web app pushed. */
    static final class Config {
        final Set<String> packages;
        final long[] starts;
        final long[] ends;
        final String[] labels;
        final boolean strict;
        final long stamp;
        private final long minStart;
        private final long maxEnd;

        Config(Set<String> packages, long[] starts, long[] ends, String[] labels, boolean strict, long stamp) {
            this.packages = packages;
            this.starts = starts;
            this.ends = ends;
            this.labels = labels;
            this.strict = strict;
            this.stamp = stamp;
            long lo = Long.MAX_VALUE;
            long hi = 0;
            for (int i = 0; i < starts.length; i++) {
                if (starts[i] < lo) lo = starts[i];
                if (ends[i] > hi) hi = ends[i];
            }
            this.minStart = lo;
            this.maxEnd = hi;
        }

        int count() { return starts.length; }

        /**
         * The time the lock that is running at `now` ends, or 0 when nothing is locked. Windows that touch or overlap are
         * treated as one lock, so a night lock that runs straight into a morning lock ends at the end of the second one.
         */
        long activeUntil(long now) {
            if (starts.length == 0 || now < minStart || now >= maxEnd) return 0;
            long until = 0;
            long t = now;
            for (int guard = 0; guard < 64; guard++) {
                long best = 0;
                for (int i = 0; i < starts.length; i++) {
                    if (starts[i] <= t && t < ends[i] && ends[i] > best) best = ends[i];
                }
                if (best == 0) break;
                until = best;
                t = best;
            }
            return until;
        }

        /** The name of the running lock ("Night", "Deep work"), or an empty string. */
        String labelAt(long now) {
            String best = "";
            long bestEnd = 0;
            for (int i = 0; i < starts.length; i++) {
                if (starts[i] <= now && now < ends[i] && ends[i] > bestEnd) {
                    bestEnd = ends[i];
                    best = labels[i] == null ? "" : labels[i];
                }
            }
            return best;
        }

        /** The start of the next lock after `now`, or 0. */
        long nextStart(long now) {
            long best = 0;
            for (int i = 0; i < starts.length; i++) {
                if (starts[i] > now && (best == 0 || starts[i] < best)) best = starts[i];
            }
            return best;
        }

        /** Settings and the installers are locked only in strict mode (whatever the list holds); any other app only when it is on the list. */
        boolean covers(String pkg) {
            if (pkg == null) return false;
            if (isStrictPkg(pkg)) return strict;
            return packages.contains(pkg);
        }
    }

    private static Config empty() {
        return new Config(new HashSet<String>(), new long[0], new long[0], new String[0], false, 0);
    }

    /** Settings and the package installers: the apps that strict mode adds. */
    static boolean isStrictPkg(String pkg) {
        for (int i = 0; i < STRICT.length; i++) if (STRICT[i].equals(pkg)) return true;
        return false;
    }

    private static boolean validPackage(String p) {
        return p != null && p.length() >= 3 && p.length() <= 200 && p.matches("[A-Za-z0-9_.]+");
    }

    /** Reads the JSON the web app sends. Entries that make no sense are skipped; text that is not JSON at all throws. */
    static Config parse(String json) throws Exception {
        JSONObject o = new JSONObject(json);
        Set<String> pk = new HashSet<String>();
        JSONArray a = o.optJSONArray("packages");
        if (a != null) {
            for (int i = 0; i < a.length() && pk.size() < MAX_APPS; i++) {
                String p = a.optString(i, "");
                if (validPackage(p)) pk.add(p);
            }
        }
        JSONArray w = o.optJSONArray("windows");
        int n = w == null ? 0 : Math.min(w.length(), MAX_WINDOWS);
        long[] s = new long[n];
        long[] e = new long[n];
        String[] l = new String[n];
        int k = 0;
        long horizon = System.currentTimeMillis() + MAX_AHEAD_MS;
        for (int i = 0; i < n; i++) {
            JSONObject x = w.optJSONObject(i);
            if (x == null) continue;
            long ws = x.optLong("s", 0);
            long we = x.optLong("e", 0);
            if (ws <= 0 || we <= ws || ws > horizon) continue;
            if (we - ws > MAX_WINDOW_MS) we = ws + MAX_WINDOW_MS;
            s[k] = ws;
            e[k] = we;
            l[k] = x.optString("l", "");
            k++;
        }
        return new Config(pk, Arrays.copyOf(s, k), Arrays.copyOf(e, k), Arrays.copyOf(l, k), o.optBoolean("strict", false), o.optLong("t", 0));
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The saved settings (loaded once, then kept in memory). */
    static Config get(Context ctx) {
        Config c = cache;
        if (c == null) {
            synchronized (AppLockStore.class) {
                c = cache;
                if (c == null) {
                    try {
                        String json = prefs(ctx).getString(K_CONFIG, null);
                        c = json == null ? empty() : parse(json);
                    } catch (Exception ex) {
                        c = empty();
                    }
                    cache = c;
                }
            }
        }
        return c;
    }

    /** Forget the copy in memory and read the saved settings again. */
    static void reload(Context ctx) {
        cache = null;
        get(ctx);
    }

    /** Checks and saves what the web app sent. Throws when it is not usable, and then keeps the old settings. */
    static Config save(Context ctx, String json) throws Exception {
        Config c = parse(json);
        synchronized (AppLockStore.class) {
            prefs(ctx).edit().putString(K_CONFIG, json).apply();
            cache = c;
        }
        return c;
    }

    /** Packages that are never locked: the list above, this app, the launchers and the keyboards. */
    static Set<String> protectedPackages(Context ctx, boolean fresh) {
        long now = SystemClock.elapsedRealtime();
        Set<String> c = protCache;
        if (!fresh && c != null && now - protAt < 60000) return c;
        Set<String> s = new HashSet<String>(Arrays.asList(NEVER));
        s.add(ctx.getPackageName());
        try {
            PackageManager pm = ctx.getPackageManager();
            Intent home = new Intent(Intent.ACTION_MAIN);
            home.addCategory(Intent.CATEGORY_HOME);
            List<ResolveInfo> launchers = pm.queryIntentActivities(home, 0);
            if (launchers != null) {
                for (ResolveInfo r : launchers) {
                    if (r.activityInfo != null && r.activityInfo.packageName != null) s.add(r.activityInfo.packageName);
                }
            }
        } catch (Throwable ignored) { }
        try {
            if (Build.VERSION.SDK_INT >= 23) {
                TelecomManager tm = (TelecomManager) ctx.getSystemService(Context.TELECOM_SERVICE);
                String dialer = tm == null ? null : tm.getDefaultDialerPackage();
                if (dialer != null) s.add(dialer);
            }
        } catch (Throwable ignored) { }
        s.addAll(keyboardSet(ctx, fresh));
        s.removeAll(Arrays.asList(STRICT));       /* the Settings app also answers to the home screen intent (FallbackHome); strict mode must still be able to lock it */
        protCache = s;
        protAt = now;
        return s;
    }

    /** Packages of the keyboards that are switched on. */
    static Set<String> keyboards(Context ctx) {
        Set<String> s = new HashSet<String>();
        try {
            InputMethodManager im = (InputMethodManager) ctx.getSystemService(Context.INPUT_METHOD_SERVICE);
            if (im != null) {
                List<InputMethodInfo> list = im.getEnabledInputMethodList();
                if (list != null) {
                    for (InputMethodInfo i : list) if (i.getPackageName() != null) s.add(i.getPackageName());
                }
            }
        } catch (Throwable ignored) { }
        return s;
    }

    /** The keyboards, asked again at most once a minute (this runs for every window change). */
    private static Set<String> keyboardSet(Context ctx, boolean fresh) {
        long now = SystemClock.elapsedRealtime();
        Set<String> c = kbCache;
        if (!fresh && c != null && now - kbAt < 60000) return c;
        c = keyboards(ctx);
        kbCache = c;
        kbAt = now;
        return c;
    }

    /** True for windows that sit on top of an app without replacing it: the system UI, system dialogs and keyboards. */
    static boolean isOverlay(Context ctx, String pkg) {
        if ("com.android.systemui".equals(pkg) || "android".equals(pkg)) return true;
        return keyboardSet(ctx, false).contains(pkg);
    }

    /** When the lock that covers this app ends, or 0 when the app may be opened now. */
    static long blockedUntil(Context ctx, String pkg, long now) {
        Config c = get(ctx);
        long until = c.activeUntil(now);
        if (until <= 0 || !c.covers(pkg)) return 0;       /* Settings and the installers are covered only in strict mode */
        if (protectedPackages(ctx, false).contains(pkg)) return 0;
        return until;
    }

    static String dayKey(long t) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(t));
    }

    private static JSONObject readObject(String s) {
        try {
            return s == null ? new JSONObject() : new JSONObject(s);
        } catch (Exception ex) {
            return new JSONObject();
        }
    }

    /** Counts one attempt to open a locked app, per day and per app. Keeps the last three weeks. */
    static void recordBlock(Context ctx, String pkg, long now) {
        synchronized (AppLockStore.class) {
            try {
                SharedPreferences sp = prefs(ctx);
                JSONObject st = readObject(sp.getString(K_STATS, null));
                JSONObject days = st.optJSONObject("d");
                if (days == null) {
                    days = new JSONObject();
                    st.put("d", days);
                }
                String key = dayKey(now);
                JSONObject day = days.optJSONObject(key);
                if (day == null) {
                    day = new JSONObject();
                    days.put(key, day);
                }
                day.put(pkg, day.optInt(pkg, 0) + 1);
                String cut = dayKey(now - STATS_DAYS * 86400000L);
                List<String> old = new ArrayList<String>();
                Iterator<String> it = days.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    if (k.compareTo(cut) < 0) old.add(k);
                }
                for (String k : old) days.remove(k);
                JSONObject last = new JSONObject();
                last.put("p", pkg);
                last.put("t", now);
                st.put("last", last);
                sp.edit().putString(K_STATS, st.toString()).apply();
            } catch (Exception ignored) { }
        }
    }

    /** {"d": {"2026-11-22": {"com.example.app": 3}}, "last": {"p": "...", "t": 0}} */
    static String statsJson(Context ctx) {
        synchronized (AppLockStore.class) {
            return readObject(prefs(ctx).getString(K_STATS, null)).toString();
        }
    }
}
