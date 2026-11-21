# Font Maker

An Android app for making your own handwriting font, plus a keyboard that sends messages in fancy text styles.

- **Font keyboard.** Pick a style (𝓢𝓬𝓻𝓲𝓹𝓽, 𝐁𝐨𝐥𝐝, 𝔊𝔬𝔱𝔥𝔦𝔠, 𝕆𝕦𝕥𝕝𝕚𝕟𝕖, Ⓑⓤⓑⓑⓛⓔ, ꜱᴍᴀʟʟ ᴄᴀᴘꜱ and more), type in the keyboard's box, and tap **Send**. It goes into your message as **real text**, not a picture, so the other person sees the same style.
- **Draw your letters.** Draw each character (a–z, A–Z, 0–9 and symbols) on a guided canvas, with undo and pen thickness.
- **Export a real font.** Save your handwriting as a `.ttf` file.

| Keyboard | Drawing |
|---|---|
| ![keyboard](docs/keyboard_typed.png) | ![draw](docs/draw_screen.png) |

## Install

1. Download [`dist/FontMaker.apk`](dist/FontMaker.apk) to your phone (or get the `FontMaker-apk` artifact from the latest GitHub Actions run).
2. Open it. If asked, allow installing apps from this source.
3. Open **Font Maker** and tap **Draw my letters**.

## Using the keyboard

1. In the app, tap **Step 1** and turn on **Font Maker Keyboard**. Android warns that keyboards can collect what you type. This one has no internet permission and keeps everything on the phone.
2. Tap **Step 2** and pick the font keyboard. Later you can switch keyboards with the 🌐 key or the keyboard icon in the navigation bar.
3. In any chat, tap a style in the row of styles, then type in the white box on the keyboard. It shows exactly what will be sent.
4. Tap **Send ➤**. The styled text is put into the app's message box as real text. Then tap the app's own send button.

Keyboard buttons:

| Button | What it does |
|---|---|
| 🌐 | Switch to another keyboard |
| ✍ Box / abc Direct | Box mode types into the keyboard's box, and Send inserts it. **Direct** mode types each styled letter straight into the app. |
| ✕ | Clear the box |

The styles are special Unicode characters, so they work as text in almost every app. Choose **Normal** for plain text.

Why aren't the letters I drew in the keyboard? A text message carries only the letters, not a font. The other person's phone draws the letters in its own font. So hand-drawn letters can only travel as a picture or a font file. Use **Export** for the `.ttf` file.

## Build

```
./gradlew assembleRelease          # → app/build/outputs/apk/release/app-release.apk
./gradlew testDebugUnitTest        # text-style, TTF writer and Robolectric keyboard tests (screenshots in app/build/screens)
```

Requires JDK 17+ and the Android SDK (platform 34). The keystore in `signing/` is a public, non-secret key. It's there so every build installs as an update over the previous one.
