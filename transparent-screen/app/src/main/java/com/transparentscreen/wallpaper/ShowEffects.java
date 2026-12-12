package com.transparentscreen.wallpaper;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.opengl.GLES20;
import android.opengl.GLUtils;

import java.nio.FloatBuffer;
import java.util.Random;

/**
 * The "show" drawn over the camera image: an X-ray scan revealing the phone's insides,
 * sweeping lasers, sparkles and a radar HUD. Must be used on the GL thread.
 */
final class ShowEffects {

    /** One loop of the show, in seconds. */
    static final float CYCLE = 24f;

    private static final String VERTEX_SHADER =
            "attribute vec4 aPos;\n" +
            "attribute vec4 aTex;\n" +
            "varying vec2 vUv;\n" +
            "void main() {\n" +
            "  gl_Position = aPos;\n" +
            "  vUv = aTex.xy;\n" +
            "}\n";

    private static final String FRAGMENT_SHADER =
            "#ifdef GL_FRAGMENT_PRECISION_HIGH\n" +
            "precision highp float;\n" +
            "#else\n" +
            "precision mediump float;\n" +
            "#endif\n" +
            "varying vec2 vUv;\n" +
            "uniform vec2 uRes;\n" +
            "uniform float uTime;\n" +
            "uniform float uInside;\n" +
            "uniform float uScan;\n" +
            "uniform float uLasers;\n" +
            "uniform float uFlash;\n" +
            "uniform float uHud;\n" +
            "uniform float uSparkle;\n" +
            "uniform sampler2D uInsideTex;\n" +
            "\n" +
            "float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n" +
            "\n" +
            "vec3 beam(vec2 p, vec2 o, float ang, vec3 col, float flick) {\n" +
            "  vec2 d = vec2(cos(ang), sin(ang));\n" +
            "  vec2 v = p - o;\n" +
            "  float along = dot(v, d);\n" +
            "  float src = 0.025 / (length(v) + 0.025);\n" +
            "  if (along < 0.0) return col * src * 0.6;\n" +
            "  float dist = abs(v.x * d.y - v.y * d.x);\n" +
            "  float glow = 0.006 / (dist + 0.006);\n" +
            "  float core = smoothstep(0.0035, 0.0, dist);\n" +
            "  return (col * glow * 0.55 + mix(col, vec3(1.0), 0.6) * core) * flick + col * src * 0.6;\n" +
            "}\n" +
            "\n" +
            "void main() {\n" +
            "  float aspect = uRes.x / uRes.y;\n" +
            "  vec2 p = vec2(vUv.x * aspect, vUv.y);\n" +
            "  vec3 col = vec3(0.0);\n" +
            "  float dark = 0.0;\n" +
            "\n" +
            // X-ray of the phone's insides, revealed by a scan line moving down
            "  if (uInside > 0.001) {\n" +
            "    float fromTop = 1.0 - vUv.y;\n" +
            "    float revealed = step(fromTop, uScan);\n" +
            "    float lines = texture2D(uInsideTex, vec2(vUv.x, fromTop)).a;\n" +
            "    float pulse = 0.75 + 0.25 * sin(uTime * 3.0 - fromTop * 18.0);\n" +
            "    col += vec3(0.25, 0.85, 1.0) * lines * revealed * pulse * uInside * 1.4;\n" +
            "    dark += 0.6 * revealed * uInside;\n" +
            "    float bar = exp(-abs(fromTop - uScan) * 90.0);\n" +
            "    col += vec3(0.5, 1.0, 1.0) * bar * uInside;\n" +
            "  }\n" +
            "\n" +
            // Lasers sweeping from the corners
            "  if (uLasers > 0.001) {\n" +
            "    float t = uTime;\n" +
            "    vec3 l = vec3(0.0);\n" +
            "    l += beam(p, vec2(0.0, 0.0), 0.9 + 0.5 * sin(t * 0.7), vec3(1.0, 0.1, 0.15), 0.85 + 0.15 * sin(t * 41.0));\n" +
            "    l += beam(p, vec2(aspect, 0.0), 2.24 + 0.5 * sin(t * 0.9 + 1.0), vec3(0.2, 1.0, 0.3), 0.85 + 0.15 * sin(t * 37.0));\n" +
            "    l += beam(p, vec2(aspect * 0.5, 0.0), 1.57 + 0.9 * sin(t * 0.5 + 2.0), vec3(1.0, 0.2, 1.0), 0.85 + 0.15 * sin(t * 43.0));\n" +
            "    l += beam(p, vec2(0.0, 1.0), -0.6 + 0.4 * sin(t * 1.1 + 3.0), vec3(0.2, 0.9, 1.0), 0.85 + 0.15 * sin(t * 39.0));\n" +
            "    l += beam(p, vec2(aspect, 1.0), 3.74 + 0.4 * sin(t * 0.8 + 4.0), vec3(1.0, 0.9, 0.2), 0.85 + 0.15 * sin(t * 47.0));\n" +
            "    col += l * uLasers;\n" +
            "    dark += 0.25 * uLasers;\n" +
            "  }\n" +
            "\n" +
            // Twinkling sparkles
            "  if (uSparkle > 0.001) {\n" +
            "    vec2 cell = floor(p * 28.0);\n" +
            "    vec2 f = fract(p * 28.0) - 0.5;\n" +
            "    float h = hash(cell);\n" +
            "    vec2 off = vec2(hash(cell + 7.0), hash(cell + 13.0)) - 0.5;\n" +
            "    float tw = pow(max(0.0, sin(uTime * (1.5 + h * 3.0) + h * 6.283)), 24.0);\n" +
            "    float star = 0.0015 / (dot(f - off * 0.6, f - off * 0.6) + 0.0015);\n" +
            "    col += vec3(0.8, 0.9, 1.0) * star * tw * step(0.55, h) * uSparkle * 0.6;\n" +
            "  }\n" +
            "\n" +
            // Radar HUD around the middle of the screen
            "  if (uHud > 0.001) {\n" +
            "    vec2 c = p - vec2(aspect * 0.5, 0.5);\n" +
            "    float r = length(c);\n" +
            "    float rings = smoothstep(0.004, 0.0, abs(fract(r * 6.0) - 0.5) / 6.0) * step(r, 0.42);\n" +
            "    float a = atan(c.y, c.x);\n" +
            "    float sweep = pow(max(0.0, cos(a - uTime * 2.2)), 60.0) * step(r, 0.42);\n" +
            "    float trail = pow(max(0.0, cos(a - uTime * 2.2 + 0.35)), 8.0) * step(r, 0.42) * 0.25;\n" +
            "    float cross = smoothstep(0.002, 0.0, min(abs(c.x), abs(c.y))) * step(r, 0.42);\n" +
            "    float scan = 0.5 + 0.5 * sin(vUv.y * uRes.y * 1.2);\n" +
            "    col += vec3(0.2, 1.0, 0.7) * (rings * 0.35 + sweep + trail + cross * 0.3) * uHud;\n" +
            "    dark += 0.12 * scan * uHud;\n" +
            "  }\n" +
            "\n" +
            "  col += vec3(uFlash);\n" +
            "  gl_FragColor = vec4(col, clamp(dark, 0.0, 0.85));\n" +
            "}\n";

    private int program, insideTexture;
    private int aPos, aTex, uRes, uTime, uInside, uScan, uLasers, uFlash, uHud, uSparkle, uInsideTex;
    private int textureWidth, textureHeight;

    /** Values for one moment of the show. */
    static final class State {
        float flash, inside, scan, lasers, hud, sparkle, vision;
    }

    static float envelope(float x, float start, float end, float fade) {
        return smooth(start, start + fade, x) * (1f - smooth(end - fade, end, x));
    }

    private static float smooth(float a, float b, float x) {
        float t = Math.max(0f, Math.min(1f, (x - a) / (b - a)));
        return t * t * (3f - 2f * t);
    }

    /** The show's timeline: flash, X-ray insides, lasers, then neon vision; loops. */
    static void stateAt(float seconds, State s) {
        float c = seconds % CYCLE;
        s.flash = seconds < 1.2f ? (float) Math.exp(-seconds * 4.0) : 0f;
        s.inside = envelope(c, 0f, 8f, 0.4f);
        float scan = (c - 0.3f) / 2.2f;
        s.scan = scan < 0f ? 0f : (scan > 1f ? 2f : scan);
        s.lasers = envelope(c, 7.5f, 16.5f, 0.8f) + 0.35f * envelope(c, 16f, 24f, 0.8f);
        s.vision = envelope(c, 16f, 24f, 0.8f);
        s.hud = s.vision;
        s.sparkle = 0.4f + 0.6f * envelope(c, 7.5f, 16.5f, 0.8f);
    }

    void init(int program) {
        this.program = program;
        aPos = GLES20.glGetAttribLocation(program, "aPos");
        aTex = GLES20.glGetAttribLocation(program, "aTex");
        uRes = GLES20.glGetUniformLocation(program, "uRes");
        uTime = GLES20.glGetUniformLocation(program, "uTime");
        uInside = GLES20.glGetUniformLocation(program, "uInside");
        uScan = GLES20.glGetUniformLocation(program, "uScan");
        uLasers = GLES20.glGetUniformLocation(program, "uLasers");
        uFlash = GLES20.glGetUniformLocation(program, "uFlash");
        uHud = GLES20.glGetUniformLocation(program, "uHud");
        uSparkle = GLES20.glGetUniformLocation(program, "uSparkle");
        uInsideTex = GLES20.glGetUniformLocation(program, "uInsideTex");
    }

    static String vertexShader() { return VERTEX_SHADER; }

    static String fragmentShader() { return FRAGMENT_SHADER; }

    void draw(float seconds, State s, int width, int height, FloatBuffer quad) {
        if (program == 0) return;
        ensureInsideTexture(width, height);

        GLES20.glEnable(GLES20.GL_BLEND);
        // premultiplied: result = effect color + camera * (1 - darkening)
        GLES20.glBlendFunc(GLES20.GL_ONE, GLES20.GL_ONE_MINUS_SRC_ALPHA);
        GLES20.glUseProgram(program);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE1);
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, insideTexture);
        GLES20.glUniform1i(uInsideTex, 1);
        GLES20.glUniform2f(uRes, width, height);
        GLES20.glUniform1f(uTime, seconds % 600f);
        GLES20.glUniform1f(uInside, s.inside);
        GLES20.glUniform1f(uScan, s.scan);
        GLES20.glUniform1f(uLasers, s.lasers);
        GLES20.glUniform1f(uFlash, s.flash);
        GLES20.glUniform1f(uHud, s.hud);
        GLES20.glUniform1f(uSparkle, s.sparkle);
        quad.position(0);
        GLES20.glVertexAttribPointer(aPos, 2, GLES20.GL_FLOAT, false, 16, quad);
        GLES20.glEnableVertexAttribArray(aPos);
        quad.position(2);
        GLES20.glVertexAttribPointer(aTex, 2, GLES20.GL_FLOAT, false, 16, quad);
        GLES20.glEnableVertexAttribArray(aTex);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
        GLES20.glDisable(GLES20.GL_BLEND);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
    }

    void release() {
        if (program != 0) GLES20.glDeleteProgram(program);
        if (insideTexture != 0) GLES20.glDeleteTextures(1, new int[]{insideTexture}, 0);
        program = 0;
        insideTexture = 0;
        textureWidth = textureHeight = 0;
    }

    /** Forgets GL objects without deleting them (the context is already gone). */
    void reset() {
        program = 0;
        insideTexture = 0;
        textureWidth = textureHeight = 0;
    }

    // ------------------------------------------------------------------ the phone's "insides"

    private void ensureInsideTexture(int width, int height) {
        int w = Math.max(1, width / 2), h = Math.max(1, height / 2);
        if (insideTexture != 0 && w == textureWidth && h == textureHeight) return;
        Bitmap bitmap = drawInsides(w, h);
        if (insideTexture == 0) {
            int[] tex = new int[1];
            GLES20.glGenTextures(1, tex, 0);
            insideTexture = tex[0];
        }
        GLES20.glActiveTexture(GLES20.GL_TEXTURE1);
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, insideTexture);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bitmap, 0);
        bitmap.recycle();
        textureWidth = w;
        textureHeight = h;
    }

    /** A made-up, generic phone teardown drawn as white line art on transparent. */
    static Bitmap drawInsides(int w, int h) {
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        float u = Math.min(w, h) / 100f; // 1 unit = 1% of the short side
        Random rnd = new Random(7);

        Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
        line.setStyle(Paint.Style.STROKE);
        line.setColor(Color.WHITE);
        line.setStrokeWidth(Math.max(1f, 0.45f * u));
        Paint thin = new Paint(line);
        thin.setStrokeWidth(Math.max(1f, 0.22f * u));
        thin.setAlpha(170);
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setColor(Color.WHITE);
        fill.setAlpha(45);
        Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
        text.setColor(Color.WHITE);
        text.setTypeface(Typeface.MONOSPACE);
        text.setTextSize(2.6f * u);
        Paint small = new Paint(text);
        small.setTextSize(1.8f * u);
        small.setAlpha(190);

        float m = 4 * u;
        // frame with antenna breaks
        RectF frame = new RectF(m, m, w - m, h - m);
        c.drawRoundRect(frame, 8 * u, 8 * u, line);
        c.drawLine(w * 0.3f, m - u, w * 0.3f, m + u, line);
        c.drawLine(w * 0.7f, h - m - u, w * 0.7f, h - m + u, line);

        // ---- main logic board (top)
        RectF board = new RectF(m + 3 * u, m + 3 * u, w - m - 3 * u, h * 0.36f);
        c.drawRoundRect(board, 3 * u, 3 * u, line);

        // camera module
        float camSize = Math.min(board.height() * 0.8f, w * 0.3f);
        RectF cam = new RectF(board.left + 3 * u, board.top + 3 * u, board.left + 3 * u + camSize, board.top + 3 * u + camSize);
        c.drawRoundRect(cam, 4 * u, 4 * u, line);
        c.drawRoundRect(cam, 4 * u, 4 * u, fill);
        float r = camSize * 0.19f;
        float[][] lenses = {{0.3f, 0.3f}, {0.3f, 0.72f}, {0.72f, 0.5f}};
        for (float[] l : lenses) {
            float cx = cam.left + camSize * l[0], cy = cam.top + camSize * l[1];
            c.drawCircle(cx, cy, r, line);
            c.drawCircle(cx, cy, r * 0.6f, thin);
            c.drawCircle(cx, cy, r * 0.25f, thin);
        }
        c.drawCircle(cam.left + camSize * 0.75f, cam.top + camSize * 0.18f, r * 0.3f, line);

        // chips
        float bx = cam.right + 4 * u;
        float bw = board.right - bx - 3 * u;
        RectF soc = new RectF(bx + bw * 0.1f, board.top + board.height() * 0.12f, bx + bw * 0.55f, board.top + board.height() * 0.55f);
        float socSide = Math.min(soc.width(), soc.height());
        soc.right = soc.left + socSide;
        soc.bottom = soc.top + socSide;
        RectF ram = new RectF(soc.right + 3 * u, soc.top, board.right - 4 * u, soc.top + socSide * 0.55f);
        RectF modem = new RectF(soc.left, soc.bottom + 4 * u, soc.left + socSide * 0.6f, board.bottom - 4 * u);
        RectF storage = new RectF(modem.right + 3 * u, modem.top, board.right - 4 * u, board.bottom - 4 * u);
        RectF pmic = new RectF(ram.left, ram.bottom + 3 * u, ram.left + (ram.width()) * 0.5f, modem.top - 3 * u);
        RectF[] chips = {soc, ram, modem, storage, pmic};
        String[] labels = {"SoC", "RAM", "5G", "FLASH", "PMIC"};
        for (int i = 0; i < chips.length; i++) {
            RectF ch = chips[i];
            if (ch.width() < 4 * u || ch.height() < 3 * u) continue;
            c.drawRoundRect(ch, u, u, fill);
            c.drawRoundRect(ch, u, u, line);
            // pins
            for (float x = ch.left + 1.5f * u; x < ch.right - u; x += 1.6f * u) {
                c.drawLine(x, ch.top, x, ch.top - 0.9f * u, thin);
                c.drawLine(x, ch.bottom, x, ch.bottom + 0.9f * u, thin);
            }
            Paint lp = i == 0 ? text : small;
            float tw = lp.measureText(labels[i]);
            c.drawText(labels[i], ch.centerX() - tw / 2, ch.centerY() + lp.getTextSize() / 3, lp);
        }
        // SoC die marking
        c.drawRect(soc.left + socSide * 0.25f, soc.top + socSide * 0.2f, soc.right - socSide * 0.25f, soc.top + socSide * 0.4f, thin);

        // traces between chips, with vias
        for (int i = 0; i < 26; i++) {
            RectF a = chips[rnd.nextInt(chips.length)];
            RectF b = chips[rnd.nextInt(chips.length)];
            if (a == b) continue;
            float x0 = a.left + rnd.nextFloat() * a.width();
            float y0 = rnd.nextBoolean() ? a.top : a.bottom;
            float x1 = b.left + rnd.nextFloat() * b.width();
            float y1 = rnd.nextBoolean() ? b.top : b.bottom;
            float midY = Math.max(board.top + u, Math.min(board.bottom - u, (y0 + y1) / 2 + (rnd.nextFloat() - 0.5f) * 6 * u));
            c.drawLine(x0, y0, x0, midY, thin);
            c.drawLine(x0, midY, x1, midY, thin);
            c.drawLine(x1, midY, x1, y1, thin);
            c.drawCircle(x0, midY, 0.5f * u, thin);
            c.drawCircle(x1, midY, 0.5f * u, thin);
        }
        // tiny components scattered on the board
        for (int i = 0; i < 70; i++) {
            float x = board.left + 2 * u + rnd.nextFloat() * (board.width() - 4 * u);
            float y = board.top + 2 * u + rnd.nextFloat() * (board.height() - 4 * u);
            if (cam.contains(x, y) || hitsAny(chips, x, y, 1.5f * u)) continue;
            float cw = (0.6f + rnd.nextFloat()) * u, chh = cw * 0.55f;
            if (rnd.nextBoolean()) { float t = cw; cw = chh; chh = t; }
            c.drawRect(x, y, x + cw, y + chh, thin);
        }

        // ---- battery
        RectF bat = new RectF(w * 0.14f, h * 0.40f, w * 0.86f, h * 0.82f);
        c.drawRoundRect(bat, 4 * u, 4 * u, fill);
        c.drawRoundRect(bat, 4 * u, 4 * u, line);
        RectF inner = new RectF(bat.left + 2.5f * u, bat.top + 2.5f * u, bat.right - 2.5f * u, bat.bottom - 2.5f * u);
        c.drawRoundRect(inner, 3 * u, 3 * u, thin);
        for (int i = 1; i < 6; i++) {
            float y = inner.top + inner.height() * i / 6f;
            c.drawLine(inner.left + 2 * u, y, inner.left + inner.width() * 0.2f, y, thin);
        }
        String[] batText = {"Li-ion POLYMER", "4500 mAh  3.87 V", "17.4 Wh"};
        float ty = bat.centerY() - text.getTextSize();
        for (String s : batText) {
            float tw = text.measureText(s);
            c.drawText(s, bat.centerX() - tw / 2, ty, text);
            ty += text.getTextSize() * 1.5f;
        }
        String warn = "DO NOT PUNCTURE OR HEAT";
        c.drawText(warn, bat.centerX() - small.measureText(warn) / 2, inner.bottom - 2 * u, small);
        // battery connector to the board
        c.drawRect(bat.right - 14 * u, board.bottom, bat.right - 8 * u, bat.top, line);

        // ---- flex cable down the right side
        float fx = w - m - 3.5f * u;
        RectF flex = new RectF(fx - 3 * u, board.bottom - 4 * u, fx, h * 0.87f);
        c.drawRoundRect(flex, u, u, thin);
        for (float y = flex.top + 2 * u; y < flex.bottom - u; y += 2.2f * u) {
            c.drawLine(flex.left + 0.8f * u, y, flex.right - 0.8f * u, y, thin);
        }

        // ---- bottom board: speaker, USB-C, mic, vibration motor
        RectF bottom = new RectF(m + 3 * u, h * 0.86f, w - m - 3 * u, h - m - 3 * u);
        c.drawRoundRect(bottom, 2 * u, 2 * u, line);
        RectF usb = new RectF(w / 2f - 6 * u, bottom.bottom - 3.5f * u, w / 2f + 6 * u, bottom.bottom + 0.5f * u);
        c.drawRoundRect(usb, 2 * u, 2 * u, line);
        c.drawRoundRect(new RectF(usb.left + 2 * u, usb.top + 1.2f * u, usb.right - 2 * u, usb.bottom - 1.2f * u), u, u, thin);
        for (int i = 0; i < 6; i++) {
            c.drawCircle(bottom.left + 4 * u + i * 2.6f * u, bottom.centerY(), 0.8f * u, thin);
        }
        RectF motor = new RectF(bottom.right - 18 * u, bottom.top + 2 * u, bottom.right - 8 * u, bottom.bottom - 2 * u);
        if (motor.height() > 2 * u) {
            c.drawRoundRect(motor, u, u, thin);
            c.drawText("VIB", motor.left + u, motor.centerY() + small.getTextSize() / 3, small);
        }
        c.drawCircle(bottom.right - 4 * u, bottom.centerY(), 0.7f * u, line);

        // screws
        float[][] screws = {
                {board.left + 2.5f * u, board.bottom - 2.5f * u}, {board.right - 2.5f * u, board.top + 2.5f * u},
                {board.right - 2.5f * u, board.bottom - 2.5f * u}, {bottom.left + 2.5f * u, bottom.top + 2.5f * u},
                {bottom.right - 2.5f * u, bottom.top + 2.5f * u}};
        for (float[] s : screws) {
            c.drawCircle(s[0], s[1], 1.3f * u, line);
            c.drawLine(s[0] - 0.8f * u, s[1], s[0] + 0.8f * u, s[1], thin);
            c.drawLine(s[0], s[1] - 0.8f * u, s[0], s[1] + 0.8f * u, thin);
        }
        return bmp;
    }

    private static boolean hitsAny(RectF[] rects, float x, float y, float pad) {
        for (RectF r : rects) {
            if (x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad) return true;
        }
        return false;
    }
}
