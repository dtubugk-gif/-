package com.transparentscreen.wallpaper;

import android.Manifest;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.display.DisplayManager;
import android.service.wallpaper.WallpaperService;
import android.view.Display;
import android.view.SurfaceHolder;

import java.util.ArrayList;
import java.util.List;

/** The live wallpaper: shows the back camera while the home/lock screen is visible. */
public class CameraWallpaperService extends WallpaperService {

    /** Live engines in this process (touched only on the main thread). */
    private static final List<CameraEngine> ENGINES = new ArrayList<>();

    /**
     * Captures the wallpaper that's on screen right now (camera + effects).
     * Returns false if no wallpaper is showing. Call on the main thread.
     */
    static boolean captureVisibleWallpaper(CameraRenderer.FrameCallback callback) {
        for (CameraEngine e : ENGINES) {
            if (e.visible && !e.isPreview() && e.renderer != null) {
                e.renderer.captureFrame(callback);
                return true;
            }
        }
        return false;
    }

    @Override
    public Engine onCreateEngine() {
        return new CameraEngine();
    }

    private class CameraEngine extends Engine
            implements CameraRenderer.Listener, SharedPreferences.OnSharedPreferenceChangeListener {

        private CameraRenderer renderer;
        private SurfaceHolder holder;
        private int width, height;
        private boolean visible;
        private String error;

        @Override
        public void onCreate(SurfaceHolder surfaceHolder) {
            super.onCreate(surfaceHolder);
            setTouchEventsEnabled(false);
            ENGINES.add(this);
            Prefs.get(CameraWallpaperService.this).registerOnSharedPreferenceChangeListener(this);
        }

        @Override
        public void onSurfaceChanged(SurfaceHolder h, int format, int w, int hgt) {
            super.onSurfaceChanged(h, format, w, hgt);
            holder = h;
            width = w;
            height = hgt;
            refresh();
        }

        @Override
        public void onVisibilityChanged(boolean isVisible) {
            visible = isVisible;
            if (isVisible) error = null; // every time the screen comes back, try again
            refresh();
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder h) {
            releaseRenderer();
            holder = null;
            super.onSurfaceDestroyed(h);
        }

        @Override
        public void onDestroy() {
            ENGINES.remove(this);
            Prefs.get(CameraWallpaperService.this).unregisterOnSharedPreferenceChangeListener(this);
            releaseRenderer();
            super.onDestroy();
        }

        @Override
        public void onSharedPreferenceChanged(SharedPreferences prefs, String key) {
            if (renderer == null) return;
            if (Prefs.KEY_ZOOM.equals(key)) renderer.setZoom(Prefs.zoom(CameraWallpaperService.this));
            if (Prefs.KEY_SHOW_START.equals(key)) renderer.setShow(Prefs.showStart(CameraWallpaperService.this));
        }

        @Override
        public void onCameraError(String message) {
            error = message;
            refresh();
        }

        private void refresh() {
            if (holder == null || width == 0 || height == 0) return;
            if (renderer == null) {
                renderer = new CameraRenderer(CameraWallpaperService.this, this);
                renderer.setZoom(Prefs.zoom(CameraWallpaperService.this));
                renderer.setShow(Prefs.showStart(CameraWallpaperService.this));
            }
            renderer.setSurface(holder.getSurface(), width, height, displayRotationDegrees());

            boolean allowed = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
            if (!allowed || error != null) {
                renderer.setCameraActive(false);
                renderer.showMessage(allowed ? error
                        : "Open the Transparent Screen app and allow camera access.");
            } else {
                renderer.setCameraActive(visible);
            }
        }

        private void releaseRenderer() {
            if (renderer != null) {
                renderer.release();
                renderer = null;
            }
        }

        private int displayRotationDegrees() {
            DisplayManager dm = (DisplayManager) getSystemService(DISPLAY_SERVICE);
            Display display = dm != null ? dm.getDisplay(Display.DEFAULT_DISPLAY) : null;
            return display != null ? display.getRotation() * 90 : 0;
        }
    }
}
