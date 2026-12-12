package com.transparentscreen.wallpaper;

import android.app.PendingIntent;
import android.app.WallpaperInfo;
import android.app.WallpaperManager;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.hardware.camera2.CameraManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.widget.RemoteViews;
import android.widget.Toast;

/**
 * A completely invisible home-screen widget. Tapping it starts the show on the wallpaper
 * (flashlight, X-ray, lasers...) and tapping again stops it.
 */
public class ShowWidget extends AppWidgetProvider {

    static final String ACTION_TOGGLE = "com.transparentscreen.wallpaper.TOGGLE_SHOW";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_invisible);
        views.setOnClickPendingIntent(R.id.widget_root, togglePendingIntent(context));
        manager.updateAppWidget(ids, views);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_TOGGLE.equals(intent.getAction())) toggle(context);
    }

    static PendingIntent togglePendingIntent(Context context) {
        Intent intent = new Intent(context, ShowWidget.class).setAction(ACTION_TOGGLE);
        return PendingIntent.getBroadcast(context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void toggle(Context context) {
        boolean on = Prefs.toggleShow(context);
        buzz(context, on);
        if (!isOurWallpaperActive(context)) {
            // Without our wallpaper there's nothing to draw on; at least do the flashlight.
            setTorch(context, on);
            if (on) {
                Toast.makeText(context, "Set Transparent Screen as your wallpaper to see the full show",
                        Toast.LENGTH_LONG).show();
            }
        }
    }

    private static boolean isOurWallpaperActive(Context context) {
        try {
            WallpaperInfo info = WallpaperManager.getInstance(context).getWallpaperInfo();
            return info != null && info.getComponent().equals(
                    new ComponentName(context, CameraWallpaperService.class));
        } catch (RuntimeException e) {
            return false;
        }
    }

    private static void setTorch(Context context, boolean on) {
        try {
            CameraManager manager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
            String id = CameraRenderer.findBackCamera(manager);
            if (id != null) manager.setTorchMode(id, on);
        } catch (Exception ignored) {
            // no flash, or camera busy
        }
    }

    /** A short buzz so you can tell the invisible button was hit (double buzz = on). */
    @SuppressWarnings("deprecation")
    private static void buzz(Context context, boolean on) {
        Vibrator vibrator = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator == null || !vibrator.hasVibrator()) return;
        long[] pattern = on ? new long[]{0, 30, 70, 30} : new long[]{0, 40};
        if (Build.VERSION.SDK_INT >= 26) {
            vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1));
        } else {
            vibrator.vibrate(pattern, -1);
        }
    }
}
