package app.duckpilot

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Process
import android.view.WindowManager
import app.duckpilot.core.Vision

/** Streams a small copy of the screen to [Engine] for as long as the user allows it. */
class CaptureService : Service() {
    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var thread: HandlerThread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val data = intent?.getParcelableExtra<Intent>(EXTRA_DATA)
        if (intent?.action == ACTION_STOP || data == null) { stopSelf(); return START_NOT_STICKY }
        startForeground(1, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
        release()

        val mp = getSystemService(MediaProjectionManager::class.java).getMediaProjection(Activity.RESULT_OK, data)
            ?: run { stopSelf(); return START_NOT_STICKY }
        projection = mp
        val t = HandlerThread("frames", Process.THREAD_PRIORITY_DISPLAY).apply { start() }
        thread = t
        val handler = Handler(t.looper)
        mp.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() { stopSelf() }
        }, handler)

        val size = getSystemService(WindowManager::class.java).maximumWindowMetrics.bounds
        val w = Vision.WIDTH
        val h = w * size.height() / size.width() / 2 * 2
        val r = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 3)
        reader = r
        Engine.begin(this, Handler(t.looper), w, h, size.width(), size.height())
        r.setOnImageAvailableListener({ it.acquireLatestImage()?.use(Engine::onImage) }, handler)
        display = mp.createVirtualDisplay(
            "duck-pilot", w, h, resources.configuration.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, r.surface, null, handler,
        )
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        Engine.end()
        release()
        super.onDestroy()
    }

    private fun release() {
        display?.release(); display = null
        projection?.stop(); projection = null
        // Closed on its own thread so that no frame is being read at the time.
        val r = reader; val t = thread
        if (t != null) Handler(t.looper).post { r?.close(); t.quitSafely() }
        reader = null; thread = null
    }

    private fun notification(): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("run", "Autoplay", NotificationManager.IMPORTANCE_LOW))
        val stop = PendingIntent.getService(
            this, 0, Intent(this, CaptureService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, "run")
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle("Duck Pilot is ready")
            .setContentText("Open the duck game in Bump and press the green button")
            .addAction(Notification.Action.Builder(null, "Stop", stop).build())
            .setOngoing(true)
            .build()
    }

    companion object {
        private const val EXTRA_DATA = "data"
        private const val ACTION_STOP = "stop"

        fun start(context: Context, permission: Intent) {
            context.startForegroundService(Intent(context, CaptureService::class.java).putExtra(EXTRA_DATA, permission))
        }

        fun stop(context: Context) { context.stopService(Intent(context, CaptureService::class.java)) }
    }
}
