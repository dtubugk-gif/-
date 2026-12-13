package com.transparentscreen.wallpaper;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Grid of everything the invisible button has captured. */
public class GalleryActivity extends Activity {

    private final List<File> files = new ArrayList<>();
    private final ExecutorService loader = Executors.newFixedThreadPool(2);
    private final Handler main = new Handler(Looper.getMainLooper());
    private final LruCache<String, Bitmap> cache = new LruCache<String, Bitmap>(16 * 1024 * 1024) {
        @Override
        protected int sizeOf(String key, Bitmap value) {
            return value.getByteCount();
        }
    };

    private BaseAdapter adapter;
    private TextView count, empty;
    private int cellSize;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        cellSize = getResources().getDisplayMetrics().widthPixels / 3;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xFF141A22);
        root.setFitsSystemWindows(true);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(20), dp(16), dp(20), dp(12));
        TextView title = new TextView(this);
        title.setText("Gallery");
        title.setTextSize(22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(Color.WHITE);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));
        count = new TextView(this);
        count.setTextColor(0xFF9FB0C0);
        count.setTextSize(14);
        header.addView(count);
        root.addView(header);

        empty = new TextView(this);
        empty.setText("No captures yet.\n\nTap your invisible button on the home screen – "
                + "whatever is on the screen gets saved here.");
        empty.setTextColor(0xFF9FB0C0);
        empty.setTextSize(15);
        empty.setGravity(Gravity.CENTER);
        empty.setPadding(dp(32), dp(48), dp(32), dp(48));
        root.addView(empty);

        GridView grid = new GridView(this);
        grid.setNumColumns(3);
        grid.setHorizontalSpacing(dp(2));
        grid.setVerticalSpacing(dp(2));
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        adapter = new Adapter();
        grid.setAdapter(adapter);
        grid.setOnItemClickListener((parent, view, position, id) ->
                startActivity(new Intent(this, ViewerActivity.class)
                        .putExtra(ViewerActivity.EXTRA_NAME, files.get(position).getName())));
        root.addView(grid, new LinearLayout.LayoutParams(-1, 0, 1f));

        setContentView(root);
    }

    @Override
    protected void onResume() {
        super.onResume();
        files.clear();
        files.addAll(Gallery.list(this));
        count.setText(files.size() == 1 ? "1 picture" : files.size() + " pictures");
        empty.setVisibility(files.isEmpty() ? View.VISIBLE : View.GONE);
        adapter.notifyDataSetChanged();
    }

    @Override
    protected void onDestroy() {
        loader.shutdownNow();
        super.onDestroy();
    }

    private int dp(float v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private class Adapter extends BaseAdapter {
        @Override public int getCount() { return files.size(); }
        @Override public Object getItem(int position) { return files.get(position); }
        @Override public long getItemId(int position) { return files.get(position).getName().hashCode(); }

        @Override
        public View getView(int position, View convertView, ViewGroup parent) {
            ImageView view = (ImageView) convertView;
            if (view == null) {
                view = new ImageView(GalleryActivity.this);
                view.setScaleType(ImageView.ScaleType.CENTER_CROP);
                view.setBackgroundColor(0xFF1E2733);
            }
            int height = Math.round(cellSize * 1.6f);
            view.setLayoutParams(new GridView.LayoutParams(-1, height));
            File file = files.get(position);
            String key = file.getName() + file.lastModified();
            view.setTag(key);
            Bitmap cached = cache.get(key);
            view.setImageBitmap(cached);
            if (cached == null) {
                final ImageView target = view;
                loader.execute(() -> {
                    Bitmap thumb = Images.decode(file, cellSize, height);
                    if (thumb == null) return;
                    main.post(() -> {
                        cache.put(key, thumb);
                        if (key.equals(target.getTag())) target.setImageBitmap(thumb);
                    });
                });
            }
            return view;
        }
    }

    static Intent intent(Context context) {
        return new Intent(context, GalleryActivity.class);
    }
}
