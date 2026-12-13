package com.transparentscreen.wallpaper;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CameraMetadata;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLSurface;
import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.opengl.GLUtils;
import android.opengl.Matrix;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.util.DisplayMetrics;
import android.util.Log;
import android.util.Range;
import android.util.Size;
import android.util.SizeF;
import android.view.Surface;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Streams the back camera onto any Surface (the wallpaper, or the preview in the app),
 * center-cropped to fill it like a window. All GL and camera work happens on one
 * background thread; the public methods may be called from the main thread.
 */
public class CameraRenderer implements SurfaceTexture.OnFrameAvailableListener {

    public interface Listener {
        /** Called on the main thread when the camera cannot be used. */
        void onCameraError(String message);
    }

    public interface FrameCallback {
        /** Called on the render thread with an upright copy of the screen, or null. */
        void onFrame(Bitmap bitmap);
    }

    private static final String TAG = "TransparentScreen";
    /** Typical distance between eyes and phone, used for the "realistic" zoom. */
    private static final double VIEW_DISTANCE_INCHES = 12.0;
    private static final int MAX_PREVIEW_LONG_SIDE = 1920;
    private static final int MAX_RETRIES = 3;

    private static final String VERTEX_SHADER =
            "uniform mat4 uTexMatrix;\n" +
            "uniform mat4 uCropMatrix;\n" +
            "attribute vec4 aPos;\n" +
            "attribute vec4 aTex;\n" +
            "varying vec2 vTex;\n" +
            "void main() {\n" +
            "  gl_Position = aPos;\n" +
            "  vTex = (uTexMatrix * uCropMatrix * aTex).xy;\n" +
            "}\n";

    private static final String FRAGMENT_SHADER =
            "#extension GL_OES_EGL_image_external : require\n" +
            "precision mediump float;\n" +
            "varying vec2 vTex;\n" +
            "uniform samplerExternalOES sTex;\n" +
            "uniform float uVision;\n" +
            "uniform vec2 uTexel;\n" +
            "uniform float uTime;\n" +
            "const vec3 W = vec3(0.299, 0.587, 0.114);\n" +
            "void main() {\n" +
            "  vec3 c = texture2D(sTex, vTex).rgb;\n" +
            "  if (uVision > 0.001) {\n" +
            // neon cyber vision: glowing edges over a thermal-style palette
            "    float l = dot(c, W);\n" +
            "    float gx = dot(texture2D(sTex, vTex + vec2(uTexel.x, 0.0)).rgb, W) - dot(texture2D(sTex, vTex - vec2(uTexel.x, 0.0)).rgb, W);\n" +
            "    float gy = dot(texture2D(sTex, vTex + vec2(0.0, uTexel.y)).rgb, W) - dot(texture2D(sTex, vTex - vec2(0.0, uTexel.y)).rgb, W);\n" +
            "    float e = clamp(length(vec2(gx, gy)) * 5.0, 0.0, 1.0);\n" +
            "    vec3 thermal = mix(vec3(0.05, 0.0, 0.25), vec3(0.95, 0.1, 0.55), smoothstep(0.0, 0.5, l));\n" +
            "    thermal = mix(thermal, vec3(1.0, 0.85, 0.2), smoothstep(0.5, 1.0, l));\n" +
            "    vec3 edge = 0.5 + 0.5 * cos(uTime * 1.5 + vec3(0.0, 2.1, 4.2));\n" +
            "    vec3 neon = thermal * 0.45 + mix(vec3(0.2, 1.0, 0.9), edge, 0.5) * e * 1.6;\n" +
            "    c = mix(c, neon, uVision);\n" +
            "  }\n" +
            "  gl_FragColor = vec4(c, 1.0);\n" +
            "}\n";

    private static final String MESSAGE_VERTEX_SHADER =
            "attribute vec4 aPos;\n" +
            "attribute vec4 aTex;\n" +
            "varying vec2 vTex;\n" +
            "void main() {\n" +
            "  gl_Position = aPos;\n" +
            "  vTex = vec2(aTex.x, 1.0 - aTex.y);\n" +
            "}\n";

    private static final String MESSAGE_FRAGMENT_SHADER =
            "precision mediump float;\n" +
            "varying vec2 vTex;\n" +
            "uniform sampler2D sTex;\n" +
            "void main() {\n" +
            "  gl_FragColor = texture2D(sTex, vTex);\n" +
            "}\n";

    private static final float[] QUAD = {
            // x, y, u, v
            -1f, -1f, 0f, 0f,
             1f, -1f, 1f, 0f,
            -1f,  1f, 0f, 1f,
             1f,  1f, 1f, 1f,
    };

    private final Context context;
    private final Listener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final HandlerThread thread;
    private final Handler handler;
    private final CameraManager cameraManager;

    // --- everything below is touched only on the render thread ---
    private EGLDisplay eglDisplay = EGL14.EGL_NO_DISPLAY;
    private EGLContext eglContext = EGL14.EGL_NO_CONTEXT;
    private EGLConfig eglConfig;
    private EGLSurface eglSurface = EGL14.EGL_NO_SURFACE;
    private Surface targetSurface;
    private int viewWidth, viewHeight, displayRotation;

    private int program, textureId, aPos, aTex, uTexMatrix, uCropMatrix, uVision, uTexel, uTime;
    private FloatBuffer quadBuffer;
    private SurfaceTexture surfaceTexture;
    private Surface cameraSurface;
    private final float[] stMatrix = new float[16];
    private final float[] cropMatrix = new float[16];

    private String cameraId;
    private CameraCharacteristics characteristics;
    private Size previewSize;
    private CameraDevice camera;
    private CameraCaptureSession session;
    private CaptureRequest.Builder requestBuilder;
    private boolean opening;
    private boolean wantCamera;
    private boolean released;
    private float zoomSetting = -1f;
    private int retries;
    private String message;
    private int msgProgram, msgTexture, msgAPos, msgATex;
    private String msgTextureKey;
    private boolean hasFrame;
    private final Runnable retryOpen = this::openCamera;
    private final ShowEffects effects = new ShowEffects();
    private final ShowEffects.State showState = new ShowEffects.State();
    private long showStartMillis;
    private boolean torchOn;
    private final List<FrameCallback> captureRequests = new ArrayList<>();

    public CameraRenderer(Context context, Listener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
        this.cameraManager = (CameraManager) this.context.getSystemService(Context.CAMERA_SERVICE);
        thread = new HandlerThread("TransparentScreenRenderer");
        thread.start();
        handler = new Handler(thread.getLooper());
        Matrix.setIdentityM(stMatrix, 0);
        Matrix.setIdentityM(cropMatrix, 0);
    }

    // ------------------------------------------------------------------ public API

    public void setSurface(Surface surface, int width, int height, int rotation) {
        handler.post(() -> attachSurface(surface, width, height, rotation));
    }

    public void setCameraActive(boolean active) {
        handler.post(() -> {
            wantCamera = active;
            retries = 0;
            if (active) {
                message = null;
                openCamera();
            } else {
                closeCamera();
            }
        });
    }

    /** Draws a text message instead of the camera image (until the camera is restarted). */
    public void showMessage(String text) {
        handler.post(() -> {
            message = text;
            drawFrame();
        });
    }

    /**
     * Starts the show (lasers, X-ray, flashlight...) as of the given wall-clock time,
     * or stops it with 0. It ends on its own after {@link Prefs#SHOW_DURATION_MS}.
     */
    public void setShow(long startMillis) {
        handler.post(() -> {
            showStartMillis = startMillis;
            pushRepeatingRequest();
            drawFrame();
        });
    }

    /** Grabs exactly what is drawn on the next frame (camera image plus effects). */
    public void captureFrame(FrameCallback callback) {
        handler.post(() -> {
            if (released || eglSurface == EGL14.EGL_NO_SURFACE) {
                callback.onFrame(null);
                return;
            }
            captureRequests.add(callback);
            drawFrame();
        });
    }

    /** Zoom factor (1 = whole camera view). A negative value means "realistic" (auto). */
    public void setZoom(float zoom) {
        handler.post(() -> {
            zoomSetting = zoom;
            pushRepeatingRequest();
        });
    }

    /** Stops the camera and frees the surface. Blocks until done (max 2 s). */
    public void release() {
        CountDownLatch done = new CountDownLatch(1);
        handler.post(() -> {
            released = true;
            wantCamera = false;
            for (FrameCallback cb : captureRequests) cb.onFrame(null);
            captureRequests.clear();
            closeCamera();
            teardownGl();
            done.countDown();
        });
        try {
            done.await(2, TimeUnit.SECONDS);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
        thread.quitSafely();
    }

    // ------------------------------------------------------------------ helpers usable anywhere

    public static String findBackCamera(CameraManager manager) throws CameraAccessException {
        String fallback = null;
        for (String id : manager.getCameraIdList()) {
            Integer facing = manager.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING);
            if (facing != null && facing == CameraMetadata.LENS_FACING_BACK) return id;
            if (fallback == null) fallback = id;
        }
        return fallback;
    }

    /**
     * How much to zoom so that objects behind the phone appear at the size your eyes
     * would see them through a phone-shaped hole held at arm's length.
     */
    public static float realisticZoom(Context context, CameraCharacteristics chars) {
        float[] focal = chars.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
        SizeF sensor = chars.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
        if (focal == null || focal.length == 0 || sensor == null || focal[0] <= 0) return 2f;
        double sensorLongMm = Math.max(sensor.getWidth(), sensor.getHeight());
        double cameraHalfTan = (sensorLongMm / 2.0) / focal[0];

        DisplayMetrics dm = context.getResources().getDisplayMetrics();
        double screenLongIn = Math.max(dm.widthPixels / dm.xdpi, dm.heightPixels / dm.ydpi);
        double eyeHalfTan = (screenLongIn / 2.0) / VIEW_DISTANCE_INCHES;

        float zoom = (float) (cameraHalfTan / eyeHalfTan);
        return Math.max(1f, Math.min(zoom, maxZoom(chars)));
    }

    public static float maxZoom(CameraCharacteristics chars) {
        if (Build.VERSION.SDK_INT >= 30) {
            Range<Float> range = chars.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE);
            if (range != null) return range.getUpper();
        }
        Float max = chars.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM);
        return max != null ? max : 1f;
    }

    // ------------------------------------------------------------------ GL

    private void attachSurface(Surface surface, int width, int height, int rotation) {
        if (released) return;
        try {
            if (eglContext == EGL14.EGL_NO_CONTEXT) initEgl();
            if (surface != targetSurface || eglSurface == EGL14.EGL_NO_SURFACE) {
                destroyEglSurface();
                eglSurface = EGL14.eglCreateWindowSurface(eglDisplay, eglConfig, surface,
                        new int[]{EGL14.EGL_NONE}, 0);
                if (eglSurface == EGL14.EGL_NO_SURFACE) throw new RuntimeException("eglCreateWindowSurface failed");
                targetSurface = surface;
            }
            makeCurrent();
            if (program == 0) initGl();
        } catch (RuntimeException e) {
            Log.e(TAG, "GL setup failed", e);
            postError("Could not draw the wallpaper (" + e.getMessage() + ").");
            return;
        }
        viewWidth = width;
        viewHeight = height;
        displayRotation = rotation;
        updateCropMatrix();
        drawFrame();
        if (wantCamera) openCamera();
    }

    private void initEgl() {
        eglDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
        int[] version = new int[2];
        if (!EGL14.eglInitialize(eglDisplay, version, 0, version, 1)) {
            throw new RuntimeException("eglInitialize failed");
        }
        int[] attribs = {
                EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT,
                EGL14.EGL_NONE
        };
        EGLConfig[] configs = new EGLConfig[1];
        int[] count = new int[1];
        if (!EGL14.eglChooseConfig(eglDisplay, attribs, 0, configs, 0, 1, count, 0) || count[0] == 0) {
            throw new RuntimeException("eglChooseConfig failed");
        }
        eglConfig = configs[0];
        eglContext = EGL14.eglCreateContext(eglDisplay, eglConfig, EGL14.EGL_NO_CONTEXT,
                new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE}, 0);
        if (eglContext == EGL14.EGL_NO_CONTEXT) throw new RuntimeException("eglCreateContext failed");
    }

    private void makeCurrent() {
        if (!EGL14.eglMakeCurrent(eglDisplay, eglSurface, eglSurface, eglContext)) {
            throw new RuntimeException("eglMakeCurrent failed");
        }
    }

    private void initGl() {
        program = buildProgram(VERTEX_SHADER, FRAGMENT_SHADER);
        msgProgram = buildProgram(MESSAGE_VERTEX_SHADER, MESSAGE_FRAGMENT_SHADER);
        msgAPos = GLES20.glGetAttribLocation(msgProgram, "aPos");
        msgATex = GLES20.glGetAttribLocation(msgProgram, "aTex");
        aPos = GLES20.glGetAttribLocation(program, "aPos");
        aTex = GLES20.glGetAttribLocation(program, "aTex");
        uTexMatrix = GLES20.glGetUniformLocation(program, "uTexMatrix");
        uCropMatrix = GLES20.glGetUniformLocation(program, "uCropMatrix");
        uVision = GLES20.glGetUniformLocation(program, "uVision");
        uTexel = GLES20.glGetUniformLocation(program, "uTexel");
        uTime = GLES20.glGetUniformLocation(program, "uTime");
        effects.init(buildProgram(ShowEffects.vertexShader(), ShowEffects.fragmentShader()));

        quadBuffer = ByteBuffer.allocateDirect(QUAD.length * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
        quadBuffer.put(QUAD).position(0);

        int[] tex = new int[1];
        GLES20.glGenTextures(1, tex, 0);
        textureId = tex[0];
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textureId);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);

        surfaceTexture = new SurfaceTexture(textureId);
        surfaceTexture.setOnFrameAvailableListener(this, handler);
        cameraSurface = new Surface(surfaceTexture);
    }

    private static int buildProgram(String vertex, String fragment) {
        int vs = compile(GLES20.GL_VERTEX_SHADER, vertex);
        int fs = compile(GLES20.GL_FRAGMENT_SHADER, fragment);
        int p = GLES20.glCreateProgram();
        GLES20.glAttachShader(p, vs);
        GLES20.glAttachShader(p, fs);
        GLES20.glLinkProgram(p);
        int[] ok = new int[1];
        GLES20.glGetProgramiv(p, GLES20.GL_LINK_STATUS, ok, 0);
        if (ok[0] == 0) throw new RuntimeException("link: " + GLES20.glGetProgramInfoLog(p));
        GLES20.glDeleteShader(vs);
        GLES20.glDeleteShader(fs);
        return p;
    }

    private static int compile(int type, String src) {
        int s = GLES20.glCreateShader(type);
        GLES20.glShaderSource(s, src);
        GLES20.glCompileShader(s);
        int[] ok = new int[1];
        GLES20.glGetShaderiv(s, GLES20.GL_COMPILE_STATUS, ok, 0);
        if (ok[0] == 0) throw new RuntimeException("shader: " + GLES20.glGetShaderInfoLog(s));
        return s;
    }

    /**
     * Maps screen texture coordinates into the upright camera image so it fills the
     * screen without stretching (center crop) and follows the display rotation.
     */
    private void updateCropMatrix() {
        Matrix.setIdentityM(cropMatrix, 0);
        if (previewSize == null || viewWidth == 0 || viewHeight == 0) return;

        // SurfaceTexture's own matrix already turns the frame upright for the device's
        // natural orientation, which swaps width/height for 90/270° sensors.
        Integer sensor = characteristics.get(CameraCharacteristics.SENSOR_ORIENTATION);
        boolean sideways = sensor != null && sensor % 180 == 90;
        float imgW = sideways ? previewSize.getHeight() : previewSize.getWidth();
        float imgH = sideways ? previewSize.getWidth() : previewSize.getHeight();
        if (displayRotation % 180 == 90) {
            float t = imgW; imgW = imgH; imgH = t;
        }

        float imgAspect = imgW / imgH;
        float viewAspect = (float) viewWidth / viewHeight;
        float sx = 1f, sy = 1f;
        if (imgAspect > viewAspect) sx = viewAspect / imgAspect; else sy = imgAspect / viewAspect;

        Matrix.translateM(cropMatrix, 0, 0.5f, 0.5f, 0f);
        Matrix.rotateM(cropMatrix, 0, -displayRotation, 0f, 0f, 1f);
        Matrix.scaleM(cropMatrix, 0, sx, sy, 1f);
        Matrix.translateM(cropMatrix, 0, -0.5f, -0.5f, 0f);
    }

    @Override
    public void onFrameAvailable(SurfaceTexture st) {
        if (released || eglSurface == EGL14.EGL_NO_SURFACE || surfaceTexture == null) return;
        try {
            makeCurrent();
            surfaceTexture.updateTexImage();
            surfaceTexture.getTransformMatrix(stMatrix);
            hasFrame = true;
            drawFrame();
        } catch (RuntimeException e) {
            Log.w(TAG, "frame dropped", e);
        }
    }

    private boolean showActive() {
        if (showStartMillis <= 0) return false;
        long elapsed = System.currentTimeMillis() - showStartMillis;
        return elapsed >= 0 && elapsed < Prefs.SHOW_DURATION_MS;
    }

    private void drawFrame() {
        if (eglSurface == EGL14.EGL_NO_SURFACE) return;
        try {
            makeCurrent();
        } catch (RuntimeException e) {
            return;
        }
        boolean show = showActive();
        if (show != torchOn) pushRepeatingRequest(); // also turns the torch off when the show times out
        float seconds = show ? (System.currentTimeMillis() - showStartMillis) / 1000f : 0f;
        if (show) ShowEffects.stateAt(seconds, showState);

        GLES20.glViewport(0, 0, viewWidth, viewHeight);
        GLES20.glClearColor(0f, 0f, 0f, 1f);
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT);
        if (message != null && msgProgram != 0) {
            drawMessage();
        } else if (hasFrame && program != 0) {
            GLES20.glUseProgram(program);
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textureId);
            GLES20.glUniformMatrix4fv(uTexMatrix, 1, false, stMatrix, 0);
            GLES20.glUniformMatrix4fv(uCropMatrix, 1, false, cropMatrix, 0);
            GLES20.glUniform1f(uVision, show ? showState.vision : 0f);
            GLES20.glUniform1f(uTime, seconds % 600f);
            if (previewSize != null) {
                GLES20.glUniform2f(uTexel, 1.5f / previewSize.getWidth(), 1.5f / previewSize.getHeight());
            }
            quadBuffer.position(0);
            GLES20.glVertexAttribPointer(aPos, 2, GLES20.GL_FLOAT, false, 16, quadBuffer);
            GLES20.glEnableVertexAttribArray(aPos);
            quadBuffer.position(2);
            GLES20.glVertexAttribPointer(aTex, 2, GLES20.GL_FLOAT, false, 16, quadBuffer);
            GLES20.glEnableVertexAttribArray(aTex);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
            if (show) effects.draw(seconds, showState, viewWidth, viewHeight, quadBuffer);
        }
        if (!captureRequests.isEmpty()) deliverCapture();
        EGL14.eglSwapBuffers(eglDisplay, eglSurface);
    }

    /** Reads the frame that's about to be shown (must run before eglSwapBuffers). */
    private void deliverCapture() {
        Bitmap upright = null;
        try {
            ByteBuffer pixels = ByteBuffer.allocateDirect(viewWidth * viewHeight * 4).order(ByteOrder.nativeOrder());
            GLES20.glReadPixels(0, 0, viewWidth, viewHeight, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixels);
            Bitmap raw = Bitmap.createBitmap(viewWidth, viewHeight, Bitmap.Config.ARGB_8888);
            raw.copyPixelsFromBuffer(pixels);
            android.graphics.Matrix flip = new android.graphics.Matrix();
            flip.preScale(1f, -1f); // GL rows start at the bottom
            upright = Bitmap.createBitmap(raw, 0, 0, viewWidth, viewHeight, flip, false);
            if (upright != raw) raw.recycle();
        } catch (RuntimeException | OutOfMemoryError e) {
            Log.w(TAG, "capture failed", e);
        }
        List<FrameCallback> callbacks = new ArrayList<>(captureRequests);
        captureRequests.clear();
        for (int i = 0; i < callbacks.size(); i++) {
            Bitmap b = upright == null ? null : (i == 0 ? upright : upright.copy(Bitmap.Config.ARGB_8888, false));
            callbacks.get(i).onFrame(b);
        }
    }

    private void drawMessage() {
        String key = message + "|" + viewWidth + "x" + viewHeight;
        if (!key.equals(msgTextureKey)) {
            Bitmap bitmap = renderMessageBitmap(message, viewWidth, viewHeight);
            if (msgTexture == 0) {
                int[] tex = new int[1];
                GLES20.glGenTextures(1, tex, 0);
                msgTexture = tex[0];
            }
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, msgTexture);
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
            GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
            GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bitmap, 0);
            bitmap.recycle();
            msgTextureKey = key;
        }
        GLES20.glUseProgram(msgProgram);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, msgTexture);
        quadBuffer.position(0);
        GLES20.glVertexAttribPointer(msgAPos, 2, GLES20.GL_FLOAT, false, 16, quadBuffer);
        GLES20.glEnableVertexAttribArray(msgAPos);
        quadBuffer.position(2);
        GLES20.glVertexAttribPointer(msgATex, 2, GLES20.GL_FLOAT, false, 16, quadBuffer);
        GLES20.glEnableVertexAttribArray(msgATex);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
    }

    private Bitmap renderMessageBitmap(String text, int width, int height) {
        Bitmap bitmap = Bitmap.createBitmap(Math.max(1, width), Math.max(1, height), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        canvas.drawColor(Color.rgb(20, 24, 30));
        float density = context.getResources().getDisplayMetrics().density;
        TextPaint paint = new TextPaint(TextPaint.ANTI_ALIAS_FLAG);
        paint.setColor(Color.WHITE);
        paint.setTextSize(18 * density);
        int textWidth = Math.max(1, (int) (width - 64 * density));
        StaticLayout layout = StaticLayout.Builder.obtain(text, 0, text.length(), paint, textWidth)
                .setAlignment(Layout.Alignment.ALIGN_CENTER)
                .build();
        canvas.translate(32 * density, (height - layout.getHeight()) / 2f);
        layout.draw(canvas);
        return bitmap;
    }

    private void destroyEglSurface() {
        if (eglSurface != EGL14.EGL_NO_SURFACE) {
            EGL14.eglMakeCurrent(eglDisplay, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT);
            EGL14.eglDestroySurface(eglDisplay, eglSurface);
            eglSurface = EGL14.EGL_NO_SURFACE;
        }
        targetSurface = null;
    }

    private void teardownGl() {
        if (cameraSurface != null) { cameraSurface.release(); cameraSurface = null; }
        if (surfaceTexture != null) { surfaceTexture.release(); surfaceTexture = null; }
        hasFrame = false;
        if (eglDisplay != EGL14.EGL_NO_DISPLAY) {
            if (eglSurface != EGL14.EGL_NO_SURFACE) {
                try {
                    makeCurrent();
                    if (program != 0) GLES20.glDeleteProgram(program);
                    if (msgProgram != 0) GLES20.glDeleteProgram(msgProgram);
                    effects.release();
                    if (textureId != 0) GLES20.glDeleteTextures(1, new int[]{textureId}, 0);
                    if (msgTexture != 0) GLES20.glDeleteTextures(1, new int[]{msgTexture}, 0);
                } catch (RuntimeException ignored) {
                }
            }
            destroyEglSurface();
            if (eglContext != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(eglDisplay, eglContext);
            // Not eglTerminate: the display is shared with other renderers in this process.
            EGL14.eglReleaseThread();
        }
        program = 0;
        msgProgram = 0;
        effects.reset();
        textureId = 0;
        msgTexture = 0;
        msgTextureKey = null;
        eglContext = EGL14.EGL_NO_CONTEXT;
        eglDisplay = EGL14.EGL_NO_DISPLAY;
    }

    // ------------------------------------------------------------------ camera

    private void openCamera() {
        if (released || !wantCamera || camera != null || opening || cameraSurface == null) return;
        if (context.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            postError("Camera permission is off. Open the Transparent Screen app to allow it.");
            return;
        }
        try {
            if (cameraId == null) {
                cameraId = findBackCamera(cameraManager);
                if (cameraId == null) { postError("This device has no camera."); return; }
                characteristics = cameraManager.getCameraCharacteristics(cameraId);
                previewSize = choosePreviewSize(characteristics);
            }
            surfaceTexture.setDefaultBufferSize(previewSize.getWidth(), previewSize.getHeight());
            updateCropMatrix();
            opening = true;
            cameraManager.openCamera(cameraId, cameraCallback, handler);
        } catch (CameraAccessException e) {
            opening = false;
            handleCameraFailure(e.getReason() == CameraAccessException.CAMERA_DISABLED
                    ? "The camera is disabled on this device." : "Could not open the camera.", true);
        } catch (SecurityException e) {
            opening = false;
            postError("Android blocked the camera for the wallpaper. Open the app and allow camera access.");
        } catch (RuntimeException e) {
            opening = false;
            Log.e(TAG, "openCamera", e);
            postError("Could not open the camera.");
        }
    }

    private Size choosePreviewSize(CameraCharacteristics chars) {
        StreamConfigurationMap map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
        Size[] sizes = map != null ? map.getOutputSizes(SurfaceTexture.class) : null;
        if (sizes == null || sizes.length == 0) return new Size(1280, 720);

        DisplayMetrics dm = context.getResources().getDisplayMetrics();
        float screenAspect = (float) Math.max(dm.widthPixels, dm.heightPixels)
                / Math.max(1, Math.min(dm.widthPixels, dm.heightPixels));
        Size best = null;
        float bestAspectDiff = Float.MAX_VALUE;
        long bestArea = 0;
        for (Size s : sizes) {
            int longSide = Math.max(s.getWidth(), s.getHeight());
            int shortSide = Math.min(s.getWidth(), s.getHeight());
            if (longSide > MAX_PREVIEW_LONG_SIDE || shortSide < 480) continue;
            float diff = Math.abs((float) longSide / shortSide - screenAspect);
            long area = (long) s.getWidth() * s.getHeight();
            // Prefer the closest aspect ratio, then the most pixels.
            if (best == null || diff < bestAspectDiff - 0.05f
                    || (Math.abs(diff - bestAspectDiff) <= 0.05f && area > bestArea)) {
                best = s;
                bestAspectDiff = diff;
                bestArea = area;
            }
        }
        return best != null ? best : sizes[0];
    }

    private final CameraDevice.StateCallback cameraCallback = new CameraDevice.StateCallback() {
        @Override
        public void onOpened(CameraDevice device) {
            opening = false;
            if (!wantCamera || released || cameraSurface == null) {
                device.close();
                return;
            }
            camera = device;
            retries = 0;
            startSession();
        }

        @Override
        public void onDisconnected(CameraDevice device) {
            // Another app (or our own preview) took the camera. Quietly retry a few times.
            opening = false;
            device.close();
            if (device == camera) { camera = null; session = null; }
            handleCameraFailure(null, false);
        }

        @Override
        public void onError(CameraDevice device, int error) {
            opening = false;
            device.close();
            if (device == camera) { camera = null; session = null; }
            switch (error) {
                case ERROR_CAMERA_IN_USE:
                case ERROR_MAX_CAMERAS_IN_USE:
                    handleCameraFailure("The camera is being used by another app.", true);
                    break;
                case ERROR_CAMERA_DISABLED:
                    postError("Android blocked the camera for the wallpaper on this device.");
                    break;
                default:
                    handleCameraFailure("The camera stopped working. Turn the screen off and on to retry.", true);
            }
        }
    };

    /** Retries a few times (camera hand-overs are racy), then reports the error. */
    private void handleCameraFailure(String message, boolean reportIfGivingUp) {
        if (!wantCamera || released) return;
        if (retries < MAX_RETRIES) {
            retries++;
            handler.postDelayed(retryOpen, 700L * retries);
        } else if (reportIfGivingUp && message != null) {
            postError(message);
        }
    }

    @SuppressWarnings("deprecation") // the List<Surface> overload works on every API level we support
    private void startSession() {
        try {
            requestBuilder = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            requestBuilder.addTarget(cameraSurface);
            requestBuilder.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_VIDEO);
            requestBuilder.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);
            final CameraDevice forDevice = camera;
            camera.createCaptureSession(Collections.singletonList(cameraSurface),
                    new CameraCaptureSession.StateCallback() {
                        @Override
                        public void onConfigured(CameraCaptureSession s) {
                            if (camera != forDevice) { s.close(); return; }
                            session = s;
                            pushRepeatingRequest();
                        }

                        @Override
                        public void onConfigureFailed(CameraCaptureSession s) {
                            closeCamera();
                            handleCameraFailure("Could not start the camera preview.", true);
                        }
                    }, handler);
        } catch (CameraAccessException | IllegalStateException e) {
            closeCamera();
            handleCameraFailure("Could not start the camera preview.", true);
        }
    }

    private void pushRepeatingRequest() {
        if (session == null || requestBuilder == null) {
            torchOn = false;
            return;
        }
        applyZoom(requestBuilder);
        // The wallpaper owns the camera, so the flashlight is switched through it.
        boolean wantTorch = showActive();
        Boolean hasFlash = characteristics.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
        if (hasFlash != null && hasFlash) {
            requestBuilder.set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON);
            requestBuilder.set(CaptureRequest.FLASH_MODE,
                    wantTorch ? CaptureRequest.FLASH_MODE_TORCH : CaptureRequest.FLASH_MODE_OFF);
        }
        torchOn = wantTorch;
        try {
            session.setRepeatingRequest(requestBuilder.build(), null, handler);
        } catch (CameraAccessException | IllegalStateException e) {
            Log.w(TAG, "setRepeatingRequest", e);
        }
    }

    private void applyZoom(CaptureRequest.Builder builder) {
        float zoom = zoomSetting > 0 ? zoomSetting : realisticZoom(context, characteristics);
        if (Build.VERSION.SDK_INT >= 30) {
            Range<Float> range = characteristics.get(CameraCharacteristics.CONTROL_ZOOM_RATIO_RANGE);
            if (range != null) {
                float z = Math.max(Math.max(1f, range.getLower()), Math.min(zoom, range.getUpper()));
                builder.set(CaptureRequest.CONTROL_ZOOM_RATIO, z);
                return;
            }
        }
        Rect active = characteristics.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
        if (active == null) return;
        float z = Math.max(1f, Math.min(zoom, maxZoom(characteristics)));
        int w = Math.round(active.width() / z);
        int h = Math.round(active.height() / z);
        int left = (active.width() - w) / 2;
        int top = (active.height() - h) / 2;
        builder.set(CaptureRequest.SCALER_CROP_REGION, new Rect(left, top, left + w, top + h));
    }

    private void closeCamera() {
        if (session != null) {
            try { session.close(); } catch (RuntimeException ignored) { }
            session = null;
        }
        if (camera != null) {
            try { camera.close(); } catch (RuntimeException ignored) { }
            camera = null;
        }
        requestBuilder = null;
        handler.removeCallbacks(retryOpen);
    }

    private void postError(String message) {
        if (released) return;
        mainHandler.post(() -> listener.onCameraError(message));
    }
}
