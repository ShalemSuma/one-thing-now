package lk.shalem.onethingnow;

import android.app.Activity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Lets the web app redraw the home-screen widget and run as the widget's quick-add pop-up. */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    /** Redraw every placed widget from the summary the app just saved. */
    @PluginMethod
    public void refresh(PluginCall call) {
        OneThingWidget.refreshAll(getContext());
        call.resolve();
    }

    /** Whether this screen is the quick-add pop-up opened from the widget's + button. */
    @PluginMethod
    public void mode(PluginCall call) {
        JSObject result = new JSObject();
        Activity activity = getActivity();
        boolean popup = activity instanceof QuickAddActivity;
        result.put("quickAdd", popup);
        String doneStep = popup && activity.getIntent() != null ? activity.getIntent().getStringExtra(OneThingWidget.EXTRA_DONE_STEP) : null;
        result.put("doneStep", doneStep == null ? "" : doneStep);
        result.put("pause", popup && activity.getIntent() != null && activity.getIntent().getBooleanExtra(OneThingWidget.EXTRA_PAUSE, false));
        call.resolve(result);
    }

    /** Close the pop-up (only the pop-up; the main app is never closed this way). */
    @PluginMethod
    public void close(PluginCall call) {
        call.resolve();
        Activity activity = getActivity();
        if (activity instanceof QuickAddActivity) {
            activity.runOnUiThread(() -> {
                OneThingWidget.refreshAll(activity);
                activity.finish();
                activity.overridePendingTransition(0, android.R.anim.fade_out);
            });
        }
    }
}
