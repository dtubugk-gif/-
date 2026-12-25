# Duck Pilot

Android app that plays the "Tap to flap" duck game inside Bump and keeps starting new rounds
until you stop it. It never reads the score. Needs Android 11 or later; no root.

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
- `core/Vision` finds the duck, the baguettes and the "Game over" panel. What the
  sky looks like is learned while playing, so it may change colour.
- `core/Course` remembers the gaps as they move left and measures how fast.
- `core/Physics` learns gravity, flap strength and tap delay from the duck's own movement.
- `core/Planner` works backwards from 1.5 s ahead to find the best moment to flap, allowing for the
  chance that a tap gets lost. The next flap is scheduled ahead, so it is on time even when a frame
  arrives late.
- `TapService` (accessibility) sends the tap, and only while Bump is the app in front. It
  presses "Play again" after a crash.

The end of the best round is saved to `Downloads/duck-pilot-best-round-<score>.zip` (frames and a
log). **Share the best round's crash** in the app sends it wherever you choose; it is what is
needed to tune the pilot if it keeps hitting something.

## Build and test

    gradle assembleDebug
    gradle testDebugUnitTest      # plays simulated games to 100; takes several minutes

`Marathon` (in the test sources) plays without drawing, to compare changes by gaps passed per crash.

The simulator's colours, sizes, speed and physics come from a recording of the real game. How far
apart in height two gaps can be is a guess, and so is everything that only appears later on: the
sunset, the sudden night, faster, moving and narrower gaps, stutters and lost taps.
