package com.fontmaker.app

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/**
 * Helps turn your handwriting into the phone's own font.
 * Android doesn't let apps change the system font, so this saves the .ttf where font
 * tools can find it and walks you through the steps for your phone's brand.
 */
class PhoneFontActivity : Activity() {
    private lateinit var store: FontStore
    private lateinit var font: HandFont
    private lateinit var savedLabel: TextView

    private fun dp(v: Int) = Ui.dpi(this, v)

    enum class Brand { SAMSUNG, XIAOMI, ZFONT_SUPPORTED, STOCK }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = FontStore(this)
        font = store.active()
        setContentView(buildUi())
    }

    private fun card(vararg children: View) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        background = Ui.rounded(Ui.SURFACE, Ui.dp(context, 20f))
        setPadding(dp(18), dp(18), dp(18), dp(18))
        children.forEach { addView(it) }
    }

    private fun full(v: View, top: Int = 10) = v.apply {
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(top) }
    }

    private fun step(n: Int, text: String) = full(Ui.label(this, "$n.  $text", 15f, Ui.TEXT), 8)

    private fun buildUi(): View {
        val brand = detectBrand()
        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(20), dp(16), dp(32))
        }
        col.addView(Ui.label(this, "Use as phone font", 28f, Ui.TEXT, bold = true))
        col.addView(Ui.label(
            this,
            "Make “${font.name}” the font your whole phone uses, so everything you type and read on your phone is in your handwriting.",
            15f, Ui.TEXT_SOFT,
        ))
        col.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(1, dp(16)) })

        // 1. Save the font file
        val missing = CharacterSet.ALL.size - font.drawnCount
        val drawnNote = when {
            font.drawnCount == 0 -> "You haven't drawn any letters yet. Draw your letters first."
            missing > 0 -> "$missing characters aren't drawn yet. Draw them all first, because a phone font is used for everything on screen."
            else -> "All characters are drawn. 🎉"
        }
        savedLabel = Ui.label(this, "", 14f, Ui.SUCCESS, bold = true)
        val saveCard = card(
            Ui.label(this, "Step A · Save your font file", 18f, Ui.TEXT, bold = true),
            full(Ui.label(this, drawnNote, 14f, if (missing > 0) 0xFFB06000.toInt() else Ui.TEXT_SOFT), 6),
        )
        saveCard.addView(full(Ui.button(this, "Save font to Downloads") { saveFont() }, 14))
        saveCard.addView(full(savedLabel, 8))
        col.addView(saveCard)
        col.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(1, dp(16)) })

        // 2. Brand-specific steps
        val stepsCard = card(Ui.label(this, "Step B · Turn it on (${brandName()})", 18f, Ui.TEXT, bold = true))
        when (brand) {
            Brand.SAMSUNG -> samsungSteps(stepsCard)
            Brand.XIAOMI -> {
                stepsCard.addView(step(1, "Install the free app “Font2MTZ” from the Play Store."))
                stepsCard.addView(step(2, "In Font2MTZ, pick your font from Download › FontMaker. It makes a theme file from it."))
                stepsCard.addView(step(3, "Apply that theme in the Themes app (Font2MTZ opens it for you)."))
                stepsCard.addView(full(Ui.label(this,
                    "If your phone switches the font back after a minute, the free app “Zyper” keeps it applied.",
                    13f, Ui.TEXT_SOFT), 10))
                stepsCard.addView(full(Ui.button(this, "Get Font2MTZ") { openStore(pkg = "com.htetz.font2mtz") }, 14))
                stepsCard.addView(full(Ui.button(this, "Get zFont 3 (another option)", primary = false) { openStore(search = "zFont 3") }))
            }
            Brand.ZFONT_SUPPORTED -> {
                stepsCard.addView(step(1, "Install the free app “zFont 3” from the Play Store."))
                stepsCard.addView(step(2, "Open zFont 3, tap Local (or the + button), and pick your font from Download › FontMaker."))
                stepsCard.addView(step(3, "Choose your phone brand when zFont asks, then apply it. It may open your phone's Themes app to finish."))
                stepsCard.addView(full(Ui.button(this, "Get zFont 3") { openStore(search = "zFont 3") }, 14))
            }
            Brand.STOCK -> {
                stepsCard.addView(full(Ui.label(this,
                    "This phone (${brandName()}) runs standard Android, which doesn't let any app change the system font unless the phone is rooted.",
                    15f, Ui.TEXT), 8))
                stepsCard.addView(full(Ui.label(this,
                    "You can still use your font in the Font Maker keyboard (the ✍ My Font style), and in apps that accept font files.",
                    14f, Ui.TEXT_SOFT), 8))
            }
        }
        stepsCard.addView(full(Ui.button(this, "Open the font file with another app", primary = false) { openWith() }))
        stepsCard.addView(full(Ui.button(this, "Open Display settings", primary = false) {
            startActivity(Intent(Settings.ACTION_DISPLAY_SETTINGS))
        }))
        col.addView(stepsCard)
        col.addView(View(this).apply { layoutParams = LinearLayout.LayoutParams(1, dp(16)) })

        col.addView(card(
            Ui.label(this, "Good to know", 18f, Ui.TEXT, bold = true),
            full(Ui.label(this,
                "• This changes how text looks on your phone only. People you message still see their own phone's font.\n" +
                    "• If you draw more letters later, save the font again and re-apply it.\n" +
                    "• zFont 3, Font2MTZ and Zyper are made by other developers, not by Font Maker or your phone's maker.",
                14f, Ui.TEXT_SOFT), 6),
        ))

        return ScrollView(this).apply {
            setBackgroundColor(Ui.BG)
            addView(col)
        }
    }

    private fun warn(text: String) = full(Ui.label(this, text, 13f, 0xFFB06000.toInt(), bold = true), 10)
    private fun note(text: String) = full(Ui.label(this, text, 13f, Ui.TEXT_SOFT), 10)

    /** Samsung blocks custom fonts differently on each One UI version, so the steps depend on it. */
    private fun samsungSteps(c: LinearLayout) {
        val sdk = Build.VERSION.SDK_INT
        val oneUi = when {
            sdk >= 37 -> "One UI 9"
            sdk == 36 -> "One UI 8 / 8.5"
            else -> "One UI 7 or older"
        }
        val android = if (sdk >= 33) (sdk - 20).toString() else Build.VERSION.RELEASE
        c.addView(full(Ui.label(this, "Your phone: Android $android → $oneUi", 14f, Ui.PRIMARY, bold = true), 6))
        c.addView(full(Ui.button(this, "Check my One UI version", primary = false) {
            startActivity(Intent(Settings.ACTION_DEVICE_INFO_SETTINGS))
        }, 8))
        c.addView(note("Shown under Software information › One UI version."))

        when {
            sdk >= 37 -> {
                c.addView(warn("One UI 9 only allows this through a backup-and-restore trick. Follow the steps in order."))
                c.addView(step(1, "Make sure you're signed in to your Samsung account (Settings › Accounts and backup › Manage accounts)."))
                c.addView(step(2, "In the Galaxy Store, install the free “Samsung Sans” font, then pick it in Settings › Display › Font size and style › Font style."))
                c.addView(step(3, "Settings › Accounts and backup › Back up data. Untick everything except “Settings”, then tap Back up now."))
                c.addView(step(4, "Open zFont 3 (version 3.9.2.3 or newer) › Local tab › + button › pick your font from Download › FontMaker."))
                c.addView(step(5, "Tap Apply › “Auto (Recommended)”, then tap Install."))
                c.addView(step(6, "Back in Font style, choose “Default”."))
                c.addView(step(7, "Settings › Accounts and backup › Restore data. Tick only “Settings” and tap Restore."))
                c.addView(step(8, "When it reaches 100%, DON'T restart. Just press Home. Your handwriting should now be the phone font."))
                c.addView(note("If it switches back after a restart: set Font style to Default, delete your old backups in Samsung Cloud, and repeat from step 2."))
            }
            sdk == 36 -> {
                c.addView(warn("Back up your phone first. This method is experimental, and in rare cases it can make the phone get stuck restarting."))
                c.addView(step(1, "Make sure you're signed in to your Samsung account."))
                c.addView(step(2, "Install “zFont 3” (version 3.9.2.2 or newer)."))
                c.addView(step(3, "Open zFont 3 › Local tab › + button › pick your font from Download › FontMaker."))
                c.addView(step(4, "In the preview, tap the ✓ button and choose “One UI 8 (Experimental)”."))
                c.addView(step(5, "Tap Create. If it asks you to install a helper app (zFile), install it, then tap Create again."))
                c.addView(step(6, "Go to Settings › Display › Font size and style › Font style and pick your font."))
                c.addView(note("The first restart afterwards can be slow. That's normal for this method."))
            }
            else -> {
                c.addView(step(1, "Install the free app “zFont 3”."))
                c.addView(step(2, "Open zFont 3 › Local tab › + button › pick your font from Download › FontMaker."))
                c.addView(step(3, "Tap Apply and follow zFont's steps for Samsung."))
                c.addView(step(4, "Go to Settings › Display › Font size and style › Font style and pick your font."))
            }
        }
        c.addView(note("If the Play Store version of zFont 3 is older than the version above, its developer posts newer versions on the zFont GitHub page. Samsung updates have blocked these methods before and could again."))
        c.addView(full(Ui.button(this, "Get zFont 3") { openStore(pkg = "com.htetznaing.zfont2") }, 14))
    }

    private fun detectBrand(): Brand {
        val m = (Build.MANUFACTURER + " " + Build.BRAND).lowercase()
        return when {
            "samsung" in m -> Brand.SAMSUNG
            listOf("xiaomi", "redmi", "poco").any { it in m } -> Brand.XIAOMI
            listOf("oppo", "realme", "oneplus", "vivo", "iqoo", "huawei", "honor", "infinix", "tecno", "itel").any { it in m } -> Brand.ZFONT_SUPPORTED
            else -> Brand.STOCK
        }
    }

    private fun brandName(): String = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }

    private fun saveFont() {
        if (font.drawnCount == 0) {
            toast("Draw some letters first")
            return
        }
        try {
            val where = saveToDownloads(this, font)
            if (where != null) {
                savedLabel.text = "✓ Saved to $where"
            } else {
                // Android 8–9: let the user pick where to save.
                val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "application/octet-stream"
                    putExtra(Intent.EXTRA_TITLE, Sharing.safeFileName(font.name) + ".ttf")
                }
                @Suppress("DEPRECATION")
                startActivityForResult(intent, REQ_SAVE)
            }
        } catch (e: Exception) {
            toast("Couldn't save: ${e.message}")
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        val uri = data?.data
        if (requestCode == REQ_SAVE && resultCode == RESULT_OK && uri != null) {
            contentResolver.openOutputStream(uri)?.use { it.write(TtfWriter.write(font)) }
            savedLabel.text = "✓ Font saved"
        }
    }

    private fun openStore(pkg: String? = null, search: String? = null) {
        val q = Uri.encode(search ?: "")
        val market = if (pkg != null) "market://details?id=$pkg" else "market://search?q=$q&c=apps"
        val web = if (pkg != null) "https://play.google.com/store/apps/details?id=$pkg" else "https://play.google.com/store/search?q=$q&c=apps"
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(market)))
        } catch (e: ActivityNotFoundException) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(web)))
        }
    }

    private fun openWith() {
        if (font.drawnCount == 0) {
            toast("Draw some letters first")
            return
        }
        val uri = Sharing.uriFor(this, Sharing.exportTtf(this, font))
        val view = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "font/ttf")
            clipData = ClipData.newRawUri("", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            startActivity(Intent.createChooser(view, "Open font with"))
        } catch (e: ActivityNotFoundException) {
            Sharing.shareFile(this, Sharing.exportTtf(this, font), "font/ttf")
        }
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()

    companion object {
        private const val REQ_SAVE = 52

        /**
         * Writes the font to Download/FontMaker/<name>.ttf (Android 10+), replacing an older copy.
         * Returns the folder path shown to the user, or null on older Android versions.
         */
        fun saveToDownloads(ctx: Context, font: HandFont): String? {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
            val name = Sharing.safeFileName(font.name) + ".ttf"
            val folder = Environment.DIRECTORY_DOWNLOADS + "/FontMaker"
            val resolver = ctx.contentResolver
            val collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI
            resolver.delete(
                collection,
                "${MediaStore.MediaColumns.DISPLAY_NAME}=? AND ${MediaStore.MediaColumns.RELATIVE_PATH}=?",
                arrayOf(name, "$folder/"),
            )
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream")
                put(MediaStore.MediaColumns.RELATIVE_PATH, folder)
            }
            val uri = resolver.insert(collection, values) ?: throw IllegalStateException("Downloads folder unavailable")
            resolver.openOutputStream(uri)?.use { it.write(TtfWriter.write(font)) }
                ?: throw IllegalStateException("Couldn't write the file")
            return "Download › FontMaker › $name"
        }
    }
}
