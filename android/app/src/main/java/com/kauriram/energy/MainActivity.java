package com.kauriram.energy;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(OfflineOcrPlugin.class);
        registerPlugin(RecentPhotosPlugin.class);
        registerPlugin(StationSharePlugin.class);
        registerPlugin(PrintPlugin.class);
        super.onCreate(state);
    }
}
