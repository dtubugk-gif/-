package com.transparentscreen.wallpaper;

import android.content.Context;
import android.content.SharedPreferences;

/** Settings shared between the app screen and the wallpaper. */
final class Prefs {
    static final String KEY_ZOOM = "zoom";
    static final String KEY_SHOW_START = "show_start";
    /** The show (and the flashlight) switches itself off after this long. */
    static final long SHOW_DURATION_MS = 5 * 60 * 1000L;

    private Prefs() { }

    static SharedPreferences get(Context context) {
        return context.getSharedPreferences("settings", Context.MODE_PRIVATE);
    }

    /** Zoom factor, or -1 for "realistic" (calculated from the camera and screen size). */
    static float zoom(Context context) {
        return get(context).getFloat(KEY_ZOOM, -1f);
    }

    static void setZoom(Context context, float zoom) {
        get(context).edit().putFloat(KEY_ZOOM, zoom).apply();
    }

    /** When the current show started (wall clock), or 0 if no show is running. */
    static long showStart(Context context) {
        long start = get(context).getLong(KEY_SHOW_START, 0L);
        long elapsed = System.currentTimeMillis() - start;
        return start > 0 && elapsed >= 0 && elapsed < SHOW_DURATION_MS ? start : 0L;
    }

    /** Starts the show, or stops it if it is running. Returns true if it is now running. */
    static boolean toggleShow(Context context) {
        boolean start = showStart(context) == 0L;
        get(context).edit().putLong(KEY_SHOW_START, start ? System.currentTimeMillis() : 0L).apply();
        return start;
    }
}
