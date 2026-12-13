package com.transparentscreen.wallpaper;

import android.Manifest;
import android.app.Activity;
import android.app.WallpaperManager;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

/** Setup screen: permission, live preview, zoom, and "Set as wallpaper". */
public class MainActivity extends Activity implements SurfaceHolder.Callback, CameraRenderer.Listener,
        SharedPreferences.OnSharedPreferenceChangeListener {

    private static final int REQUEST_CAMERA = 1;
    private static final float SLIDER_MAX_ZOOM = 6f;

    private SurfaceHolder holder;
    private int surfaceWidth, surfaceHeight;
    private CameraRenderer renderer;
    private boolean resumed;

    private TextView status, zoomLabel;
    private SeekBar zoomBar;
    private Button permissionButton;
    private View zoomControls;
    private Button showButton;
    private Button captureButton;

    private float realisticZoom = 2f;
    private float maxZoom = SLIDER_MAX_ZOOM;
    private boolean askedBefore;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        readCameraInfo();
        setContentView(buildLayout());
        updateZoomUi();
        updateShowButton();
        Prefs.get(this).registerOnSharedPreferenceChangeListener(this);
    }

    @Override
    protected void onDestroy() {
        Prefs.get(this).unregisterOnSharedPreferenceChangeListener(this);
        super.onDestroy();
    }

    @Override
    public void onSharedPreferenceChanged(SharedPreferences prefs, String key) {
        if (!Prefs.KEY_SHOW_START.equals(key)) return;
        if (renderer != null) renderer.setShow(Prefs.showStart(this));
        updateShowButton();
    }

    private void updateShowButton() {
        showButton.setText(Prefs.showStart(this) > 0 ? "Stop the show" : "Try the show");
    }

    private void updateCaptureButton() {
        if (Build.VERSION.SDK_INT < 30) {
            captureButton.setText("Full-screen capture: needs Android 11");
            captureButton.setEnabled(false);
            return;
        }
        captureButton.setText(ScreenCaptureService.isEnabled(this)
                ? "Full-screen capture: On" : "Full-screen capture: Off");
    }

    private void setUpFullScreenCapture() {
        String message = "To save everything on the screen (icons, widgets, the wallpaper show) when you tap "
                + "the invisible button, turn on \"Transparent Screen capture\" in Accessibility.\n\n"
                + "It only takes a screenshot at the moment you tap the button. Nothing else on your "
                + "screen is read.\n\n"
                + "If the switch is greyed out (Android 13+): open App info → ⋮ menu → "
                + "\"Allow restricted settings\", then try again.\n\n"
                + "Without it, the button still saves the wallpaper picture (camera and effects).";
        new android.app.AlertDialog.Builder(this)
                .setTitle("Full-screen capture")
                .setMessage(message)
                .setPositiveButton("Open Accessibility", (d, w) -> {
                    try {
                        startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(this, "Open Settings → Accessibility", Toast.LENGTH_LONG).show();
                    }
                })
                .setNeutralButton("App info", (d, w) -> startActivity(
                        new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", getPackageName(), null))))
                .setNegativeButton("Not now", null)
                .show();
    }

    private void addInvisibleButton() {
        AppWidgetManager manager = getSystemService(AppWidgetManager.class);
        if (Build.VERSION.SDK_INT >= 26 && manager != null && manager.isRequestPinAppWidgetSupported()) {
            manager.requestPinAppWidget(new ComponentName(this, ShowWidget.class), null, null);
            Toast.makeText(this, "Place it anywhere – it will be invisible. Tap that spot to start the show.",
                    Toast.LENGTH_LONG).show();
        } else {
            Toast.makeText(this, "Long-press your home screen → Widgets → Transparent Screen",
                    Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        updatePermissionUi();
        updateCaptureButton();
        startPreviewIfPossible();
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (renderer != null) renderer.setCameraActive(false);
        super.onPause();
    }

    // ------------------------------------------------------------------ preview

    @Override
    public void surfaceCreated(SurfaceHolder h) { }

    @Override
    public void surfaceChanged(SurfaceHolder h, int format, int width, int height) {
        holder = h;
        surfaceWidth = width;
        surfaceHeight = height;
        startPreviewIfPossible();
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder h) {
        holder = null;
        if (renderer != null) {
            renderer.release();
            renderer = null;
        }
    }

    private void startPreviewIfPossible() {
        if (holder == null || !hasCameraPermission()) return;
        if (renderer == null) {
            renderer = new CameraRenderer(this, this);
            renderer.setZoom(Prefs.zoom(this));
            renderer.setShow(Prefs.showStart(this));
        }
        int rotation = getWindowManager().getDefaultDisplay().getRotation() * 90;
        renderer.setSurface(holder.getSurface(), surfaceWidth, surfaceHeight, rotation);
        renderer.setCameraActive(resumed);
        status.setVisibility(View.GONE);
    }

    @Override
    public void onCameraError(String message) {
        status.setText(message);
        status.setVisibility(View.VISIBLE);
    }

    // ------------------------------------------------------------------ permission

    private boolean hasCameraPermission() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestCamera() {
        if (askedBefore && !shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) {
            // "Don't ask again" was chosen: the only way left is the app's settings page.
            Toast.makeText(this, "Turn on Camera under Permissions", Toast.LENGTH_LONG).show();
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getPackageName(), null)));
            return;
        }
        askedBefore = true;
        requestPermissions(new String[]{Manifest.permission.CAMERA}, REQUEST_CAMERA);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        updatePermissionUi();
        startPreviewIfPossible();
    }

    private void updatePermissionUi() {
        boolean granted = hasCameraPermission();
        permissionButton.setVisibility(granted ? View.GONE : View.VISIBLE);
        zoomControls.setVisibility(granted ? View.VISIBLE : View.GONE);
    }

    // ------------------------------------------------------------------ wallpaper

    private void setAsWallpaper() {
        if (!hasCameraPermission()) {
            requestCamera();
            return;
        }
        Intent intent = new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER);
        intent.putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT,
                new ComponentName(this, CameraWallpaperService.class));
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            try {
                startActivity(new Intent(WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER));
                Toast.makeText(this, "Pick \"Transparent Screen\" from the list", Toast.LENGTH_LONG).show();
            } catch (ActivityNotFoundException e2) {
                Toast.makeText(this, "This phone doesn't support live wallpapers", Toast.LENGTH_LONG).show();
            }
        }
    }

    // ------------------------------------------------------------------ zoom

    private void readCameraInfo() {
        try {
            CameraManager manager = (CameraManager) getSystemService(CAMERA_SERVICE);
            String id = CameraRenderer.findBackCamera(manager);
            if (id == null) return;
            CameraCharacteristics chars = manager.getCameraCharacteristics(id);
            maxZoom = Math.max(1.1f, Math.min(SLIDER_MAX_ZOOM, CameraRenderer.maxZoom(chars)));
            realisticZoom = Math.min(maxZoom, CameraRenderer.realisticZoom(this, chars));
        } catch (Exception ignored) {
            // keep defaults
        }
    }

    private float sliderToZoom(int progress) {
        return 1f + progress / 10f;
    }

    private int zoomToSlider(float zoom) {
        return Math.round((zoom - 1f) * 10f);
    }

    private void updateZoomUi() {
        float saved = Prefs.zoom(this);
        boolean auto = saved <= 0;
        float zoom = auto ? realisticZoom : Math.min(saved, maxZoom);
        zoomBar.setProgress(zoomToSlider(zoom));
        zoomLabel.setText(String.format(Locale.US, "Zoom %.1f×%s", zoom, auto ? "  (realistic)" : ""));
    }

    private void applyZoom(float zoom) {
        Prefs.setZoom(this, zoom);
        if (renderer != null) renderer.setZoom(zoom);
        updateZoomUi();
    }

    // ------------------------------------------------------------------ layout

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private View buildLayout() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        SurfaceView preview = new SurfaceView(this);
        preview.getHolder().addCallback(this);
        root.addView(preview, new FrameLayout.LayoutParams(-1, -1));

        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xE0141A22);
        bg.setCornerRadii(new float[]{dp(24), dp(24), dp(24), dp(24), 0, 0, 0, 0});
        panel.setBackground(bg);
        int pad = dp(20);
        panel.setPadding(pad, pad, pad, pad);
        FrameLayout.LayoutParams panelLp = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        root.addView(panel, panelLp);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            panel.setPadding(pad, pad, pad, pad + insets.getSystemWindowInsetBottom());
            return insets;
        });

        TextView title = text("Transparent Screen", 22, Color.WHITE);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        panel.addView(title);

        TextView subtitle = text("Your wallpaper becomes a live view through the back of your phone.",
                15, 0xFFB8C4D0);
        subtitle.setPadding(0, dp(4), 0, dp(12));
        panel.addView(subtitle);

        status = text("", 14, 0xFFFFB4A8);
        status.setVisibility(View.GONE);
        status.setPadding(0, 0, 0, dp(8));
        panel.addView(status);

        permissionButton = button("Allow camera", false);
        permissionButton.setOnClickListener(v -> requestCamera());
        panel.addView(permissionButton, buttonLp());

        LinearLayout zoomBox = new LinearLayout(this);
        zoomBox.setOrientation(LinearLayout.VERTICAL);
        zoomControls = zoomBox;

        LinearLayout labelRow = new LinearLayout(this);
        labelRow.setGravity(Gravity.CENTER_VERTICAL);
        zoomLabel = text("", 15, Color.WHITE);
        labelRow.addView(zoomLabel, new LinearLayout.LayoutParams(0, -2, 1f));
        Button realistic = button("Realistic", false);
        realistic.setOnClickListener(v -> applyZoom(-1f));
        labelRow.addView(realistic, new LinearLayout.LayoutParams(-2, dp(40)));
        zoomBox.addView(labelRow);

        zoomBar = new SeekBar(this);
        zoomBar.setMax(zoomToSlider(maxZoom));
        zoomBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (fromUser) applyZoom(sliderToZoom(progress));
            }
            @Override public void onStartTrackingTouch(SeekBar bar) { }
            @Override public void onStopTrackingTouch(SeekBar bar) { }
        });
        zoomBar.setPadding(dp(4), dp(12), dp(4), dp(12));
        zoomBox.addView(zoomBar);

        TextView tip = text("Hold the phone upright at arm's length and move the slider until the "
                + "picture lines up with the world around the phone.", 13, 0xFF8FA0B0);
        tip.setPadding(0, 0, 0, dp(12));
        zoomBox.addView(tip);
        panel.addView(zoomBox);

        LinearLayout showRow = new LinearLayout(this);
        showButton = button("Try the show", false);
        showButton.setOnClickListener(v -> Prefs.toggleShow(this));
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(52), 1f);
        showRow.addView(showButton, half);
        Button addWidget = button("Add invisible button", false);
        addWidget.setOnClickListener(v -> addInvisibleButton());
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, dp(52), 1f);
        half2.leftMargin = dp(8);
        showRow.addView(addWidget, half2);
        panel.addView(showRow, buttonLp());

        LinearLayout galleryRow = new LinearLayout(this);
        Button gallery = button("Gallery", false);
        gallery.setOnClickListener(v -> startActivity(GalleryActivity.intent(this)));
        galleryRow.addView(gallery, new LinearLayout.LayoutParams(0, dp(52), 1f));
        captureButton = button("Full-screen capture: Off", false);
        captureButton.setTextSize(14);
        captureButton.setOnClickListener(v -> setUpFullScreenCapture());
        LinearLayout.LayoutParams wide = new LinearLayout.LayoutParams(0, dp(52), 2f);
        wide.leftMargin = dp(8);
        galleryRow.addView(captureButton, wide);
        panel.addView(galleryRow, buttonLp());

        Button setWallpaper = button("Set as wallpaper", true);
        setWallpaper.setOnClickListener(v -> setAsWallpaper());
        panel.addView(setWallpaper, buttonLp());

        return root;
    }

    private TextView text(String s, float sp, int color) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        return t;
    }

    private Button button(String label, boolean primary) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(primary ? 0xFF0B1520 : Color.WHITE);
        GradientDrawable shape = new GradientDrawable();
        shape.setCornerRadius(dp(24));
        shape.setColor(primary ? 0xFF8AD4FF : 0x33FFFFFF);
        b.setBackground(shape);
        b.setPadding(dp(18), 0, dp(18), 0);
        return b;
    }

    private LinearLayout.LayoutParams buttonLp() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, dp(52));
        lp.topMargin = dp(4);
        return lp;
    }
}
