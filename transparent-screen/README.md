# Transparent Screen

Android live wallpaper that shows the back camera's live view, so the phone looks see-through.

- `CameraWallpaperService` – the live wallpaper. Opens the camera only while the wallpaper is visible.
- `CameraRenderer` – Camera2 → SurfaceTexture → OpenGL ES 2. Center-crops to fill the screen and applies
  zoom on the camera itself (`CONTROL_ZOOM_RATIO` on Android 11+, crop region before that), so zooming keeps
  full resolution and can switch to a telephoto lens on phones that have one.
- `MainActivity` – camera permission, live preview, zoom slider, "Set as wallpaper", "Try the show",
  "Add invisible button" (pins the widget).
- `ShowWidget` – a fully transparent home-screen widget. Tapping it toggles the show (vibrates twice for on,
  once for off). If another wallpaper is active it just toggles the flashlight.
- `ScreenCapture` – each widget tap first saves a picture to the app gallery (`files/gallery`), then toggles the
  show. Uses `ScreenCaptureService` (an accessibility service whose only job is `takeScreenshot`, Android 11+)
  for the whole screen when it's switched on; otherwise reads the wallpaper's own frame back from OpenGL.
- `GalleryActivity` / `ViewerActivity` – grid of captures; view, share (via `GalleryProvider`), save to Photos,
  delete.
- `ShowEffects` – the show, drawn over the camera image: white flash → X-ray scan revealing a made-up phone
  teardown → sweeping lasers and sparkles → neon edge-detect "cyber vision" with a radar HUD; loops every 24 s.
  The flashlight is turned on through the wallpaper's own camera session (`FLASH_MODE_TORCH`). The show ends
  on its own after 5 minutes.

"Realistic" zoom is calculated from the camera's focal length and sensor size versus the screen's physical
height seen from ~30 cm, so objects behind the phone appear at the size your eyes see them.

## Build

```
echo "sdk.dir=/path/to/android-sdk" > local.properties
./gradlew assembleDebug
# -> app/build/outputs/apk/debug/app-debug.apk
```

No third-party dependencies. minSdk 24 (Android 7.0), targetSdk 35.
