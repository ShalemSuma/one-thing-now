package lk.shalem.onethingnow;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Home-screen widget: the step to do now, the tasks after it, and a + button for the quick-add pop-up.
 * The app writes the summary to Capacitor Preferences ("CapacitorStorage" / "onething.widget");
 * this class only words dates relative to today and lays it out.
 */
public class OneThingWidget extends AppWidgetProvider {

    private static final String TAG = "OneThingWidget";
    private static final String PREFS = "CapacitorStorage";
    private static final String KEY = "onething.widget";
    private static final int MUTED = 0xFF9AA0AA;
    private static final int LATE = 0xFFFF7A6B;
    private static final int SOON = 0xFFF5B84A;
    private static final int ACCENT = 0xFF8EA8FF;
    private static final int WEEK = 7;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, build(context));
    }

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, OneThingWidget.class));
        if (ids != null && ids.length > 0) manager.updateAppWidget(ids, build(context));
    }

    static RemoteViews build(Context context) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_one_thing);
        v.setOnClickPendingIntent(R.id.widget_root, open(context, MainActivity.class, 0, false));
        v.setOnClickPendingIntent(R.id.widget_add, open(context, QuickAddActivity.class, 1, true));
        JSONObject snap = read(context);
        if (snap == null) return empty(v, "Open One Thing Now once to show your tasks here.");
        JSONObject now = snap.optJSONObject("now");
        if (now == null) return empty(v, "Nothing to do. Tap + to add a task.");
        v.setViewVisibility(R.id.widget_now, View.VISIBLE);
        v.setViewVisibility(R.id.widget_empty, View.GONE);
        v.setTextViewText(R.id.widget_task, now.optString("task"));
        v.setTextViewText(R.id.widget_step, now.optString("step"));
        v.setTextViewText(R.id.widget_meta, meta(now));
        v.setTextViewText(R.id.widget_list, list(snap.optJSONArray("next"), snap.optInt("more", 0)));
        return v;
    }

    private static RemoteViews empty(RemoteViews v, String text) {
        v.setViewVisibility(R.id.widget_now, View.GONE);
        v.setViewVisibility(R.id.widget_empty, View.VISIBLE);
        v.setTextViewText(R.id.widget_empty, text);
        return v;
    }

    private static PendingIntent open(Context context, Class<?> screen, int code, boolean fresh) {
        Intent intent = new Intent(context, screen);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | (fresh ? Intent.FLAG_ACTIVITY_CLEAR_TASK : 0));
        return PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static JSONObject read(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY, null);
        if (raw == null) return null;
        try {
            return new JSONObject(raw);
        } catch (JSONException e) {
            Log.e(TAG, "widget summary unreadable", e);
            return null;
        }
    }

    /** "Today", "Tomorrow", "Fri", "11 Dec", "Overdue", or "" for no deadline. */
    static String dueLabel(String iso, LocalDate today) {
        if (iso == null || iso.isEmpty()) return "";
        LocalDate due;
        try {
            due = LocalDate.parse(iso);
        } catch (DateTimeParseException e) {
            return "";
        }
        long days = ChronoUnit.DAYS.between(today, due);
        if (days < 0) return "Overdue";
        if (days == 0) return "Today";
        if (days == 1) return "Tomorrow";
        String pattern = days < WEEK ? "EEE" : "d MMM";
        return due.format(DateTimeFormatter.ofPattern(pattern, Locale.getDefault()));
    }

    private static CharSequence meta(JSONObject now) {
        LocalDate today = LocalDate.now();
        String due = now.optString("due");
        String label = dueLabel(due, today);
        String time = now.optString("time");
        String when = label.isEmpty() ? "No deadline" : ("Overdue".equals(label) ? label : "Due " + label) + (time.isEmpty() ? "" : " " + time);
        int color = "Overdue".equals(label) ? LATE : ("Today".equals(label) || "Tomorrow".equals(label)) ? SOON : ACCENT;
        SpannableStringBuilder s = new SpannableStringBuilder();
        append(s, now.optInt("est", 15) + " min  ·  ", MUTED);
        append(s, when, color);
        return s;
    }

    private static CharSequence list(JSONArray next, int more) {
        SpannableStringBuilder s = new SpannableStringBuilder();
        if (next == null || next.length() == 0) {
            append(s, "Nothing after this.", MUTED);
            return s;
        }
        LocalDate today = LocalDate.now();
        for (int i = 0; i < next.length(); i++) {
            JSONObject t = next.optJSONObject(i);
            if (t == null) continue;
            if (s.length() > 0) s.append('\n');
            s.append(t.optString("title"));
            String label = dueLabel(t.optString("due"), today);
            String progress = t.optString("progress");
            String extra = label + (label.isEmpty() || progress.isEmpty() ? "" : " · ") + progress;
            if (!extra.isEmpty()) append(s, "   " + extra, "Overdue".equals(label) ? LATE : MUTED);
        }
        if (more > 0) append(s, "\n+" + more + " more", MUTED);
        return s;
    }

    private static void append(SpannableStringBuilder s, String text, int color) {
        int start = s.length();
        s.append(text);
        s.setSpan(new ForegroundColorSpan(color), start, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }
}
