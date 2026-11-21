# Font Maker

An Android app for making your own handwriting font, using it as your phone's font, and typing with it.

- **Draw your letters.** Draw each character (a–z, A–Z, 0–9 and symbols) on a guided canvas, with undo and pen thickness.
- **Use it as your phone's font.** Save it as a `.ttf` and follow the steps for your phone's brand to make it the system font. Then everything you type and read on your phone is in your handwriting.
- **Font keyboard.** The **✍ My Font** style shows your handwriting on the keys and in the typing box. Or Pick a style (𝓢𝓬𝓻𝓲𝓹𝓽, 𝐁𝐨𝐥𝐝, 𝔊𝔬𝔱𝔥𝔦𝔠, 𝕆𝕦𝕥𝕝𝕚𝕟𝕖, Ⓑⓤⓑⓑⓛⓔ, ꜱᴍᴀʟʟ ᴄᴀᴘꜱ and more), type in the keyboard's box, and tap **Send**. It goes into your message as **real text**, not a picture, so the other person sees the same style.
- **Export a real font.** Save your handwriting as a `.ttf` file.

| Keyboard (My Font) | Drawing | Phone font setup |
|---|---|---|
| ![keyboard](docs/keyboard_myfont.png) | ![draw](docs/draw_screen.png) | ![phone font](docs/phone_font_samsung.png) |

## Make it your phone's font

Android doesn't let any app change the system font by itself, so the app saves your font and walks you through it. Tap **Set up phone font**, then:

| Phone | How |
|---|---|
| Samsung (e.g. Galaxy S23+) | Uses **zFont 3**. The app picks the steps for your One UI version. One UI 8/8.5 uses zFont's "One UI 8 (Experimental)" option, so back up first. One UI 9 uses a Samsung Cloud backup-and-restore trick with the Samsung Sans font. Samsung's 2026 updates started blocking custom fonts, so these workarounds could stop working. |
| Xiaomi / Redmi / Poco | **Font2MTZ** turns the font into a theme for the Themes app. **Zyper** stops HyperOS from switching it back. |
| Oppo, Realme, OnePlus, Vivo, Huawei, Honor | Usually **zFont 3** works. |
| Pixel and other standard Android | Not possible without rooting the phone. |

These tools are made by other developers. Draw every character first, because a phone font is used for everything on screen. It only changes how text looks on your phone: people you message still see their own phone's font.

## Install

1. Download [`dist/FontMaker.apk`](dist/FontMaker.apk) to your phone (or get the `FontMaker-apk` artifact from the latest GitHub Actions run).
2. Open it. If asked, allow installing apps from this source.
3. Open **Font Maker** and tap **Draw my letters**.

## Using the keyboard

1. In the app, tap **Step 1** and turn on **Font Maker Keyboard**. Android warns that keyboards can collect what you type. This one has no internet permission and keeps everything on the phone.
2. Tap **Step 2** and pick the font keyboard. Later you can switch keyboards with the 🌐 key or the keyboard icon in the navigation bar.
3. In any chat, tap a style in the row of styles (**✍ My Font** shows your handwriting), then type in the white box on the keyboard.
4. Tap **Send ➤**. The text is put into the app's message box as real text. Then tap the app's own send button.

Keyboard buttons:

| Button | What it does |
|---|---|
| 🌐 | Switch to another keyboard |
| ✍ Box / abc Direct | Box mode types into the keyboard's box, and Send inserts it. **Direct** mode types each styled letter straight into the app. |
| ✕ | Clear the box |

The styles are special Unicode characters, so they work as text in almost every app. Choose **Normal** for plain text.

Messages sent with **✍ My Font** are plain letters. They show in your handwriting on your phone once it's your phone font. The person you send them to sees their own phone's font, because a text message carries only the letters, not a font. The other styles (𝓢𝓬𝓻𝓲𝓹𝓽, 𝐁𝐨𝐥𝐝, …) look the same for both of you.

## Build

```
./gradlew assembleRelease          # → app/build/outputs/apk/release/app-release.apk
./gradlew testDebugUnitTest        # text-style, TTF writer and Robolectric keyboard tests (screenshots in app/build/screens)
```

Requires JDK 17+ and the Android SDK (platform 34). The keystore in `signing/` is a public, non-secret key. It's there so every build installs as an update over the previous one.
