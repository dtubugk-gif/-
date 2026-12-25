# Duck Pilot

Android app that plays the "Tap to flap" duck game inside Bump and keeps starting new rounds until
**BEST** has three digits (100 or more). Needs Android 11 or later; no root.

## Install and use

1. Open the APK on the phone and allow installing from that source. On Samsung, if it is blocked,
   turn off Settings → Security and privacy → Auto Blocker while installing.
2. Open Duck Pilot, press **1. Turn on tapping**, and switch on Duck Pilot under *Installed apps*.
   If the switch is greyed out, go back, press **Setting is greyed out?**, then ⋮ → *Allow restricted
   settings*, and try again.
3. Press **2. Start**, allow sharing the **entire screen**. Bump opens.
4. Open the duck game and press the green button at the bottom. Press it again to stop.

## How it works

- `CaptureService` streams a 360 px wide copy of the screen. It stays on the phone.
- `core/Vision` finds the duck, the ground and everything that is not blue sky. Blurred clouds are
  treated as scenery to avoid when convenient, sharp ones as walls.
- `core/Physics` learns gravity, flap strength and tap delay from the duck's own movement.
- `core/Planner` searches the next 1.5 s of possible flaps and picks the safest.
- `TapService` (accessibility) sends the tap, and only while Bump is the app in front. Between
  rounds it takes one screenshot to count the digits of BEST.

After a crash the last few seconds are saved to `Downloads/duck-pilot-last-crash.zip` (frames and a
log). **Share the last crash recording** in the app sends it wherever you choose; it is what is
needed to tune the pilot if it keeps hitting something.

## Build and test

    gradle assembleDebug
    gradle testDebugUnitTest      # plays a simulated game to 100; takes several minutes

The real game's rules are not public. The simulator uses colours and sizes measured from a
screenshot, but its physics, cloud layout and speed-up are guesses.
