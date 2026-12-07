package lk.shalem.onethingnow;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import java.io.File;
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

    /** Open a file from the app's cache (an attachment) in whichever app the phone uses for that type. */
    @PluginMethod
    public void openFile(PluginCall call) {
        String path = call.getString("path");
        String mime = call.getString("mime", "*/*");
        if (path == null) { call.reject("No file given."); return; }
        try {
            File file = new File(Uri.parse(path).getPath());
            String cache = getContext().getCacheDir().getCanonicalPath() + File.separator;
            if (!file.getCanonicalPath().startsWith(cache) || !file.isFile()) { call.reject("That file is not here."); return; }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(view);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app on this phone opens this kind of file. Try Save.");
        } catch (Exception e) {
            call.reject("Could not open the file.", e);
        }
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
