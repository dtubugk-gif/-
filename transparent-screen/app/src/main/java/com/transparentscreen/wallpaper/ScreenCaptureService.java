package com.transparentscreen.wallpaper;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.hardware.HardwareBuffer;
import android.os.Build;
import android.provider.Settings;
import android.view.Display;
import android.view.accessibility.AccessibilityEvent;

/**
 * Accessibility service used for exactly one thing: taking a screenshot of the whole
 * screen when the invisible button is tapped (Android 11+). It ignores all events and
 * never reads what's on the screen otherwise.
 */
public class ScreenCaptureService extends AccessibilityService {

    interface Result {
        void onCaptured(Bitmap bitmap);
        void onFailed();
    }

    private static volatile ScreenCaptureService instance;

    static boolean isEnabled(Context context) {
        String enabled = Settings.Secure.getString(context.getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        ComponentName me = new ComponentName(context, ScreenCaptureService.class);
        for (String s : enabled.split(":")) {
            ComponentName c = ComponentName.unflattenFromString(s);
            if (me.equals(c)) return true;
        }
        return false;
    }

    /** True if a full-screen capture can be attempted right now. */
    static boolean isReady() {
        return Build.VERSION.SDK_INT >= 30 && instance != null;
    }

    /** Takes a screenshot of the whole screen. Result arrives on the main thread. */
    static void capture(Result result) {
        ScreenCaptureService service = instance;
        if (Build.VERSION.SDK_INT < 30 || service == null) {
            result.onFailed();
            return;
        }
        service.takeScreenshot(Display.DEFAULT_DISPLAY, service.getMainExecutor(),
                new TakeScreenshotCallback() {
                    @Override
                    public void onSuccess(ScreenshotResult shot) {
                        Bitmap copy = null;
                        HardwareBuffer buffer = shot.getHardwareBuffer();
                        try {
                            Bitmap hw = Bitmap.wrapHardwareBuffer(buffer, shot.getColorSpace());
                            if (hw != null) {
                                copy = hw.copy(Bitmap.Config.ARGB_8888, false);
                                hw.recycle();
                            }
                        } catch (RuntimeException ignored) {
                        } finally {
                            buffer.close();
                        }
                        if (copy != null) result.onCaptured(copy); else result.onFailed();
                    }

                    @Override
                    public void onFailure(int errorCode) {
                        result.onFailed();
                    }
                });
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
    }

    @Override
    public boolean onUnbind(Intent intent) {
        instance = null;
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        instance = null;
        super.onDestroy();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // not used
    }

    @Override
    public void onInterrupt() {
        // not used
    }
}
