package plus.ecoledirecte.mobile;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Raccourcis vers les reglages du telephone (EdpDevicePlugin.java).
        registerPlugin(EdpDevicePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
