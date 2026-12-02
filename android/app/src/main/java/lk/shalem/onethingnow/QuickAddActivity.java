package lk.shalem.onethingnow;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

/**
 * The widget's + button: the app's own add bar over the home screen, on a see-through window.
 * It runs the same web app, which sees it is the pop-up (WidgetBridge.mode) and shows only the sheet.
 */
public class QuickAddActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        }
    }

    /** BridgeActivity forces its opaque theme; keep the see-through one instead. */
    @Override
    public void setTheme(int resid) {
        super.setTheme(R.style.AppTheme_QuickAdd);
    }
}
