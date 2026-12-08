package __PACKAGE__;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.accessibility.AccessibilityManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * The bridge between the TS web app and App Lock. From JavaScript: Capacitor.Plugins.AppLock.
 *
 *   status()                     what is switched on, whether a lock is running, until when
 *   setConfig({ json })          save the apps and lock windows (JSON text, see AppLockStore.parse)
 *   getApps()                    the apps you can open from the launcher, for the "choose apps" list
 *   getStats()                   how often a locked app was opened, per day and app
 *   openAccessibilitySettings()  the Android screen where TS App Lock is switched on
 *   openAppInfo()                the Android App info page of TS (menu: "Allow restricted settings")
 *   openBatterySettings()        the Android battery optimisation list
 */
@CapacitorPlugin(name = "AppLock")
public class AppLockPlugin extends Plugin {
    private static final int VERSION = 1;

    private static JSObject wrap(JSONObject o) {
        try {
            return new JSObject(o.toString());
        } catch (Exception e) {
            return new JSObject();
        }
    }

    /** Is the TS App Lock switch on in Android's accessibility settings? */
    private static boolean serviceEnabled(Context ctx) {
        try {
            AccessibilityManager am = (AccessibilityManager) ctx.getSystemService(Context.ACCESSIBILITY_SERVICE);
            if (am != null) {
                List<AccessibilityServiceInfo> list = am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK);
                if (list != null) {
                    for (AccessibilityServiceInfo info : list) {
                        ResolveInfo ri = info.getResolveInfo();
                        ServiceInfo si = ri == null ? null : ri.serviceInfo;
                        if (si != null && ctx.getPackageName().equals(si.packageName) && AppLockService.class.getName().equals(si.name)) return true;
                    }
                }
            }
        } catch (Throwable ignored) { }
        try {
            String enabled = Settings.Secure.getString(ctx.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            if (enabled != null) {
                ComponentName cn = new ComponentName(ctx, AppLockService.class);
                for (String part : enabled.split(":")) {
                    if (part.equalsIgnoreCase(cn.flattenToString()) || part.equalsIgnoreCase(cn.flattenToShortString())) return true;
                }
            }
        } catch (Throwable ignored) { }
        return false;
    }

    private JSONObject statusJson() throws Exception {
        Context ctx = getContext();
        AppLockStore.Config c = AppLockStore.get(ctx);
        long now = System.currentTimeMillis();
        long until = c.activeUntil(now);
        JSONObject o = new JSONObject();
        o.put("supported", true);
        o.put("version", VERSION);
        o.put("enabled", serviceEnabled(ctx));
        o.put("running", AppLockService.connected);
        o.put("active", until > 0);
        o.put("until", until);
        o.put("label", until > 0 ? c.labelAt(now) : "");
        o.put("next", c.nextStart(now));
        o.put("apps", c.packages.size());
        o.put("windows", c.count());
        o.put("strict", c.strict);
        o.put("sdk", Build.VERSION.SDK_INT);
        o.put("maker", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase(Locale.US));
        o.put("pkg", ctx.getPackageName());
        return o;
    }

    @PluginMethod()
    public void status(PluginCall call) {
        try {
            call.resolve(wrap(statusJson()));
        } catch (Exception e) {
            call.reject("status failed: " + e.getMessage());
        }
    }

    @PluginMethod()
    public void setConfig(PluginCall call) {
        String json = call.getString("json");
        if (json == null || json.length() == 0) {
            call.reject("json is missing");
            return;
        }
        try {
            AppLockStore.save(getContext(), json);
            call.resolve(wrap(statusJson()));
        } catch (Exception e) {
            call.reject("the lock settings were not accepted: " + e.getMessage());
        }
    }

    @PluginMethod()
    public void getApps(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageManager pm = ctx.getPackageManager();
            Intent main = new Intent(Intent.ACTION_MAIN, null);
            main.addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> found = pm.queryIntentActivities(main, 0);
            Set<String> hidden = AppLockStore.protectedPackages(ctx, true);
            Set<String> seen = new HashSet<String>();
            List<String[]> apps = new ArrayList<String[]>();
            if (found != null) {
                for (ResolveInfo ri : found) {
                    if (ri.activityInfo == null) continue;
                    String p = ri.activityInfo.packageName;
                    if (p == null || hidden.contains(p) || AppLockStore.isStrictPkg(p) || !seen.add(p)) continue;
                    CharSequence label = ri.loadLabel(pm);
                    apps.add(new String[] { p, label == null ? p : label.toString() });
                }
            }
            Collections.sort(apps, new Comparator<String[]>() {
                @Override
                public int compare(String[] a, String[] b) {
                    return a[1].compareToIgnoreCase(b[1]);
                }
            });
            JSONArray arr = new JSONArray();
            for (String[] a : apps) {
                JSONObject one = new JSONObject();
                one.put("p", a[0]);
                one.put("n", a[1]);
                arr.put(one);
            }
            JSONObject out = new JSONObject();
            out.put("apps", arr);
            call.resolve(wrap(out));
        } catch (Exception e) {
            call.reject("could not list the apps: " + e.getMessage());
        }
    }

    @PluginMethod()
    public void getStats(PluginCall call) {
        try {
            call.resolve(wrap(new JSONObject(AppLockStore.statsJson(getContext()))));
        } catch (Exception e) {
            call.reject("could not read the numbers: " + e.getMessage());
        }
    }

    private void launch(PluginCall call, Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("could not open the Android screen: " + e.getMessage());
        }
    }

    @PluginMethod()
    public void openAccessibilitySettings(PluginCall call) {
        launch(call, new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
    }

    @PluginMethod()
    public void openAppInfo(PluginCall call) {
        launch(call, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName())));
    }

    @PluginMethod()
    public void openBatterySettings(PluginCall call) {
        Intent i = Build.VERSION.SDK_INT >= 23
            ? new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            : new Intent(Settings.ACTION_SETTINGS);
        launch(call, i);
    }
}
