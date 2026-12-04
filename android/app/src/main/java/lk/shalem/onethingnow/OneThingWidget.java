package lk.shalem.onethingnow;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Home-screen widget: only the step to do now (no backlog, on purpose), a Done button and a + button.
 * The app writes the summary to Capacitor Preferences ("CapacitorStorage" / "onething.widget"),
 * including the background colour and opacity chosen in its Settings. This class words dates
 * relative to today, adapts to the widget's size, and lays it out.
 */
public class OneThingWidget extends AppWidgetProvider {

    private static final String TAG = "OneThingWidget";
    private static final String PREFS = "CapacitorStorage";
    private static final String KEY = "onething.widget";
    static final String EXTRA_DONE_STEP = "doneStep";
    static final String EXTRA_PAUSE = "pause";

    private static final int MUTED = 0xCCECEDF2;
    private static final int ACCENT = 0xFF8FA3FF;
    private static final int TIGHT = 0xFFF2C46B;
    private static final int LATE = 0xFFFF8F7E;
    private static final int WORK = 0xFF5CC8BE;
    private static final int LIFE = 0xFFC4A7FF;
    private static final int DEFAULT_BG = 0xFF1B1D22;
    private static final int DEFAULT_ALPHA = 92;
    private static final int SMALL_HEIGHT_DP = 100;
    private static final int MAX_DOTS = 12;
    private static final int WEEK = 7;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context, manager.getAppWidgetOptions(id)));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, build(context, options));
    }

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, OneThingWidget.class));
        if (ids == null) return;
        for (int id : ids) manager.updateAppWidget(id, build(context, manager.getAppWidgetOptions(id)));
    }

    static RemoteViews build(Context context, Bundle options) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_one_thing);
        boolean small = options != null && options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110) < SMALL_HEIGHT_DP;
        v.setOnClickPendingIntent(R.id.widget_root, open(context, MainActivity.class, 0, null));
        v.setOnClickPendingIntent(R.id.widget_add, open(context, QuickAddActivity.class, 1, null));
        v.setOnClickPendingIntent(R.id.widget_pause, pauseIntent(context));

        JSONObject snap = read(context);
        applyStyle(v, snap == null ? null : snap.optJSONObject("style"));
        if (snap == null) return empty(v, "Open Tasks once to show your step here.");
        boolean paused = snap.optLong("pausedUntil") > System.currentTimeMillis();
        v.setImageViewResource(R.id.widget_pause, paused ? R.drawable.ic_widget_play : R.drawable.ic_widget_pause);
        v.setInt(R.id.widget_pause, "setBackgroundResource", paused ? R.drawable.widget_back_bg : R.drawable.widget_add_bg);
        if (paused) return empty(v, "Paused until " + snap.optString("pausedLabel") + ".  Tap ▶ when you are back.");
        JSONObject now = snap.optJSONObject("now");
        if (now == null) return empty(v, "All clear ✨  Tap + to add.");

        String stepId = now.optString("stepId");
        PendingIntent done = open(context, QuickAddActivity.class, 2, stepId);
        v.setOnClickPendingIntent(R.id.widget_done, done);
        v.setOnClickPendingIntent(R.id.widget_done_small, done);

        int kindColor = folderColour(now);
        v.setViewVisibility(R.id.widget_empty, View.GONE);
        v.setViewVisibility(R.id.widget_step, View.VISIBLE);
        v.setTextViewText(R.id.widget_step, now.optString("step"));
        v.setTextViewText(R.id.widget_task, taskLine(now, kindColor));
        v.setTextViewText(R.id.widget_meta, meta(now, kindColor));

        v.setViewVisibility(R.id.widget_task, small ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.widget_meta, small ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.widget_done, small ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.widget_done_small, small ? View.VISIBLE : View.GONE);
        v.setTextViewTextSize(R.id.widget_step, TypedValue.COMPLEX_UNIT_SP, small ? 15 : 19);
        return v;
    }

    /** Background colour and opacity from the app's Settings; both are clamped (the JSON is untrusted). */
    private static void applyStyle(RemoteViews v, JSONObject style) {
        int color = DEFAULT_BG;
        int alpha = DEFAULT_ALPHA;
        if (style != null) {
            try {
                color = Color.parseColor(style.optString("bg", "#1B1D22")) | 0xFF000000;
            } catch (IllegalArgumentException e) {
                color = DEFAULT_BG;
            }
            alpha = Math.max(20, Math.min(100, style.optInt("alpha", DEFAULT_ALPHA)));
        }
        v.setInt(R.id.widget_bg_img, "setColorFilter", color);
        v.setInt(R.id.widget_bg_img, "setImageAlpha", Math.round(alpha * 255f / 100f));
    }

    private static RemoteViews empty(RemoteViews v, String text) {
        v.setViewVisibility(R.id.widget_task, View.GONE);
        v.setViewVisibility(R.id.widget_step, View.GONE);
        v.setViewVisibility(R.id.widget_meta, View.GONE);
        v.setViewVisibility(R.id.widget_done, View.GONE);
        v.setViewVisibility(R.id.widget_done_small, View.GONE);
        v.setViewVisibility(R.id.widget_empty, View.VISIBLE);
        v.setTextViewText(R.id.widget_empty, text);
        return v;
    }

    /** The pause button: the pop-up pauses for an hour, or ends the pause, then closes. */
    private static PendingIntent pauseIntent(Context context) {
        Intent intent = new Intent(context, QuickAddActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        intent.putExtra(EXTRA_PAUSE, true);
        intent.setData(Uri.parse("onethingnow://pause"));
        return PendingIntent.getActivity(context, 3, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Opens a screen. With a step id, opens the pop-up to tick that step (distinct data URI per step). */
    private static PendingIntent open(Context context, Class<?> screen, int code, String doneStep) {
        Intent intent = new Intent(context, screen);
        boolean popup = screen == QuickAddActivity.class;
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | (popup ? Intent.FLAG_ACTIVITY_CLEAR_TASK : 0));
        if (doneStep != null) {
            intent.putExtra(EXTRA_DONE_STEP, doneStep);
            intent.setData(Uri.parse("onethingnow://done/" + Uri.encode(doneStep)));
        }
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

    /** The task's folder colour, sent by the app as "#rrggbb"; older app versions sent work or personal. */
    private static int folderColour(JSONObject now) {
        String c = now.optString("colour");
        if (c.matches("#[0-9a-fA-F]{6}")) return Color.parseColor(c);
        return "life".equals(now.optString("kind")) ? LIFE : WORK;
    }

    /** "● Write report · Work" with the dot in the task's kind colour. */
    private static CharSequence taskLine(JSONObject now, int kindColor) {
        SpannableStringBuilder s = new SpannableStringBuilder();
        append(s, "● ", kindColor);
        s.append(now.optString("task"));
        String list = now.optString("list");
        if (!list.isEmpty() && !"Inbox".equals(list)) s.append(" · ").append(list);
        return s;
    }

    /** "●●○○○○   15 min · Due today": progress dots in the kind colour; the deadline coloured only when it matters. */
    private static CharSequence meta(JSONObject now, int kindColor) {
        SpannableStringBuilder s = new SpannableStringBuilder();
        int count = now.optInt("stepCount", 0);
        int no = now.optInt("stepNo", 0);
        if (count >= 2 && count <= MAX_DOTS && no >= 1) {
            StringBuilder dots = new StringBuilder();
            for (int i = 1; i <= count; i++) dots.append(i <= no ? '●' : '○');
            append(s, dots + "   ", kindColor);
        }
        append(s, now.optInt("est", 15) + " min", MUTED);
        String label = dueLabel(now.optString("due"), LocalDate.now());
        if (!label.isEmpty()) {
            String time = now.optString("time");
            String when = ("Overdue".equals(label) ? label : "Due " + label) + (time.isEmpty() ? "" : " " + time);
            int color = "Overdue".equals(label) ? LATE : ("Today".equals(label) || "Tomorrow".equals(label)) ? TIGHT : ACCENT;
            append(s, " · ", MUTED);
            append(s, when, color);
        }
        return s;
    }

    private static void append(SpannableStringBuilder s, String text, int color) {
        int start = s.length();
        s.append(text);
        s.setSpan(new ForegroundColorSpan(color), start, s.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    }
}
