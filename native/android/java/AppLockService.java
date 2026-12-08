package __PACKAGE__;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.widget.Toast;

import java.text.DateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;

/**
 * The part of App Lock that does the blocking.
 *
 * It is an Android accessibility service, because that is the only way an app can notice that another app came to the front
 * without being the system. It asks for no screen content (canRetrieveWindowContent is off in res/xml/applock_accessibility.xml):
 * all it ever looks at is the package name of the window that changed. While a lock is running and that package is on your list,
 * it presses Home for you and shows a short message. It sends nothing anywhere and has no network access of its own.
 */
public class AppLockService extends AccessibilityService {
    private static final String TAG = "TSAppLock";
    /** How often the app that was last on screen is looked at again. Events can be missed: a lock may start while an app is already open, and a full-screen game sends almost none. */
    private static final long TICK_MS = 2000;

    /** True while Android keeps this service running. The plugin reports it, so the TS screen can tell "switched on" from "running". */
    static volatile boolean connected = false;

    private final Map<String, Long> lastHit = new HashMap<String, Long>();
    private long lastToast = -10000;
    /** The app that was last put on screen. Keyboards, the notification shade and system dialogs do not count: they sit on top of an app. */
    private String front = null;

    private final Handler tick = new Handler(Looper.getMainLooper());
    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (!connected) return;
            try {
                checkFront();
            } catch (Throwable t) {
                Log.w(TAG, "check failed", t);
            }
            tick.postDelayed(this, TICK_MS);
        }
    };

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        connected = true;
        try {
            AppLockStore.reload(this);
        } catch (Throwable t) {
            Log.w(TAG, "could not load the settings", t);
        }
        tick.removeCallbacks(ticker);
        tick.postDelayed(ticker, TICK_MS);
    }

    @Override
    public boolean onUnbind(Intent intent) {
        connected = false;
        tick.removeCallbacks(ticker);
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        connected = false;
        tick.removeCallbacks(ticker);
        super.onDestroy();
    }

    @Override
    public void onInterrupt() {
        // nothing to interrupt: the service has no feedback of its own
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        try {
            handle(event);
        } catch (Throwable t) {
            // a bug here must never crash the phone's accessibility stack, so log it and carry on
            Log.w(TAG, "event failed", t);
        }
    }

    private void handle(AccessibilityEvent event) {
        if (event == null) return;
        int type = event.getEventType();
        if (type != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED && type != AccessibilityEvent.TYPE_VIEW_SCROLLED) return;
        CharSequence name = event.getPackageName();
        if (name == null) return;
        String pkg = name.toString();
        // A keyboard, the notification shade or a system dialog sits on top of an app and does not replace it.
        // Scrolling counts as well: when a dialog closes Android may not announce the app underneath again, but a scroll shows it is back in front.
        if (AppLockStore.isOverlay(this, pkg)) return;
        front = pkg;
        check(pkg);
    }

    /** The timer: look again at the app that was last on screen (a lock that has just started, or an app that sends no events). */
    void checkFront() {
        String f = front;
        if (f != null) check(f);
    }

    private void check(String pkg) {
        long now = System.currentTimeMillis();
        long until = AppLockStore.blockedUntil(this, pkg, now);
        if (until <= 0) return;

        long t = SystemClock.elapsedRealtime();                       // not the wall clock: it can be set back
        Long prev = lastHit.get(pkg);
        if (prev != null && t - prev.longValue() < 350) return;       // the same launch, still firing events
        boolean fresh = prev == null || t - prev.longValue() > 4000;  // a new attempt, not a quick retry
        lastHit.put(pkg, Long.valueOf(t));

        performGlobalAction(GLOBAL_ACTION_HOME);
        if (fresh) AppLockStore.recordBlock(this, pkg, now);
        if (t - lastToast > 2500) {
            lastToast = t;
            say(until, AppLockStore.get(this).labelAt(now));
        }
    }

    private void say(long until, String label) {
        try {
            String time = DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(until));
            String text = "Locked until " + time + (label != null && label.length() > 0 ? " - " + label : "");
            Toast.makeText(getApplicationContext(), text, Toast.LENGTH_SHORT).show();
        } catch (Throwable ignored) { }
    }
}
