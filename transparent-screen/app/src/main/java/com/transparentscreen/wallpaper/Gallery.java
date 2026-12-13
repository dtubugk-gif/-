package com.transparentscreen.wallpaper;

import android.content.Context;
import android.graphics.Bitmap;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** The app's private picture gallery (files/gallery/*.jpg). */
final class Gallery {

    private Gallery() { }

    static File dir(Context context) {
        File dir = new File(context.getFilesDir(), "gallery");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return dir;
    }

    /** Newest first. */
    static List<File> list(Context context) {
        File[] files = dir(context).listFiles((d, name) -> name.endsWith(".jpg"));
        List<File> list = files == null ? new ArrayList<>() : new ArrayList<>(Arrays.asList(files));
        Collections.sort(list, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        return list;
    }

    /** Saves a picture; call off the main thread. */
    static File save(Context context, Bitmap bitmap) throws IOException {
        String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
        File file = new File(dir(context), "capture_" + stamp + ".jpg");
        for (int i = 2; file.exists(); i++) {
            file = new File(dir(context), "capture_" + stamp + "_" + i + ".jpg");
        }
        try (FileOutputStream out = new FileOutputStream(file)) {
            if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 92, out)) throw new IOException("compress failed");
        }
        return file;
    }

    /** Resolves a bare file name inside the gallery, refusing anything that tries to leave it. */
    static File find(Context context, String name) {
        if (name == null || name.isEmpty() || name.contains("/") || name.contains("\\") || name.startsWith(".")) {
            return null;
        }
        File file = new File(dir(context), name);
        return file.isFile() ? file : null;
    }
}
