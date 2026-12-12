package com.transparentscreen.wallpaper;

import android.content.Context;
import android.content.SharedPreferences;

/** Settings shared between the app screen and the wallpaper. */
final class Prefs {
    static final String KEY_ZOOM = "zoom";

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
}
