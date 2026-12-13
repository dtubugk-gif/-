package com.transparentscreen.wallpaper;

import android.content.Context;
import android.graphics.Bitmap;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Captures what's on screen into the app gallery: the whole screen if the accessibility
 * capture is turned on, otherwise the wallpaper's own picture (camera + effects).
 */
final class ScreenCapture {

    enum Kind { FULL_SCREEN, WALLPAPER }

    interface Done {
        /** On the main thread. {@code file} is null if nothing could be captured. */
        void onDone(File file, Kind kind);
    }

    private static final ExecutorService SAVER = Executors.newSingleThreadExecutor();
    private static final long TIMEOUT_MS = 4000;

    private ScreenCapture() { }

    static void capture(Context context, Done done) {
        Context app = context.getApplicationContext();
        Handler main = new Handler(Looper.getMainLooper());
        AtomicBoolean finished = new AtomicBoolean();
        Runnable timeout = () -> {
            if (finished.compareAndSet(false, true)) done.onDone(null, null);
        };
        main.postDelayed(timeout, TIMEOUT_MS);

        Done once = (file, kind) -> main.post(() -> {
            if (finished.compareAndSet(false, true)) {
                main.removeCallbacks(timeout);
                done.onDone(file, kind);
            }
        });

        if (ScreenCaptureService.isReady()) {
            ScreenCaptureService.capture(new ScreenCaptureService.Result() {
                @Override
                public void onCaptured(Bitmap bitmap) {
                    save(app, bitmap, Kind.FULL_SCREEN, once);
                }

                @Override
                public void onFailed() {
                    captureWallpaper(app, once);
                }
            });
        } else {
            captureWallpaper(app, once);
        }
    }

    private static void captureWallpaper(Context app, Done once) {
        boolean started = CameraWallpaperService.captureVisibleWallpaper(bitmap -> {
            if (bitmap == null) once.onDone(null, null);
            else save(app, bitmap, Kind.WALLPAPER, once);
        });
        if (!started) once.onDone(null, null);
    }

    private static void save(Context app, Bitmap bitmap, Kind kind, Done once) {
        SAVER.execute(() -> {
            File file = null;
            try {
                file = Gallery.save(app, bitmap);
            } catch (Exception e) {
                Log.w("TransparentScreen", "save failed", e);
            } finally {
                bitmap.recycle();
            }
            once.onDone(file, file != null ? kind : null);
        });
    }
}
