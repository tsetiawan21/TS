package __PACKAGE__;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

/** Same as the generated MainActivity, plus the App Lock plugin. It has to be registered before super.onCreate(). */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppLockPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
