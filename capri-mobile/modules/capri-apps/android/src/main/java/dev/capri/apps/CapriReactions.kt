package dev.capri.apps

import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONObject

/**
 * What she says when an app comes to the front, and when it has been there a long time. Only the app's
 * package and name are known (from usage stats): never what's on the screen. The lines come from the
 * app (in the user's language) as JSON: {"open":{"scroll":[...],"video":[...],"chat":[...],"music":[...],
 * "game":[...],"other":[...]},"long":[...],"idle":[...],"hello":[...]}, with {app}, {name} and {min}.
 */
object CapriReactions {
  enum class Kind(val key: String) { SCROLL("scroll"), VIDEO("video"), CHAT("chat"), MUSIC("music"), GAME("game"), OTHER("other") }

  private val KNOWN = mapOf(
    "com.zhiliaoapp.musically" to Kind.SCROLL,
    "com.ss.android.ugc.trill" to Kind.SCROLL,
    "com.instagram.android" to Kind.SCROLL,
    "com.twitter.android" to Kind.SCROLL,
    "com.facebook.katana" to Kind.SCROLL,
    "com.reddit.frontpage" to Kind.SCROLL,
    "com.pinterest" to Kind.SCROLL,
    "com.snapchat.android" to Kind.SCROLL,
    "com.google.android.youtube" to Kind.VIDEO,
    "com.netflix.mediaclient" to Kind.VIDEO,
    "tv.twitch.android.app" to Kind.VIDEO,
    "com.disney.disneyplus" to Kind.VIDEO,
    "com.amazon.avod.thirdpartyclient" to Kind.VIDEO,
    "com.hbo.hbonow" to Kind.VIDEO,
    "com.whatsapp" to Kind.CHAT,
    "org.telegram.messenger" to Kind.CHAT,
    "com.discord" to Kind.CHAT,
    "com.facebook.orca" to Kind.CHAT,
    "com.google.android.apps.messaging" to Kind.CHAT,
    "com.spotify.music" to Kind.MUSIC,
    "com.google.android.apps.youtube.music" to Kind.MUSIC,
    "deezer.android.app" to Kind.MUSIC,
    "com.soundcloud.android" to Kind.MUSIC
  )

  /** Never commented: the phone's own screens */
  private val SILENT_PREFIXES = listOf("com.android.systemui", "com.android.settings", "com.google.android.permissioncontroller", "com.android.permissioncontroller", "com.google.android.packageinstaller", "com.android.packageinstaller")

  data class App(val kind: Kind, val name: String)

  private var lines: JSONObject = JSONObject()
  private var launcher: String? = null

  fun setLines(json: String) {
    lines = try {
      JSONObject(json)
    } catch (_: Exception) {
      JSONObject()
    }
  }

  private fun homePackage(pm: PackageManager): String? {
    if (launcher == null) {
      val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
      launcher = pm.resolveActivity(home, PackageManager.MATCH_DEFAULT_ONLY)?.activityInfo?.packageName ?: ""
    }
    return launcher
  }

  /** Any app the user opens from the launcher, with its real name. Null for the home screen and system screens */
  fun classify(pm: PackageManager, pkg: String): App? {
    if (pkg == homePackage(pm) || SILENT_PREFIXES.any { pkg.startsWith(it) }) return null
    if (pm.getLaunchIntentForPackage(pkg) == null) return null
    return try {
      val info = pm.getApplicationInfo(pkg, 0)
      val label = pm.getApplicationLabel(info).toString()
      val kind = KNOWN[pkg]
        ?: if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && info.category == ApplicationInfo.CATEGORY_GAME) Kind.GAME
        else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && (info.category == ApplicationInfo.CATEGORY_VIDEO)) Kind.VIDEO
        else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && (info.category == ApplicationInfo.CATEGORY_SOCIAL)) Kind.SCROLL
        else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && (info.category == ApplicationInfo.CATEGORY_AUDIO)) Kind.MUSIC
        else Kind.OTHER
      App(kind, label)
    } catch (e: PackageManager.NameNotFoundException) {
      null
    }
  }

  private fun pick(arr: org.json.JSONArray?): String? {
    if (arr == null || arr.length() == 0) return null
    return arr.optString((0 until arr.length()).random(), null)
  }

  private fun fill(line: String, app: String, name: String, min: Int = 0): String =
    line.replace("{app}", app).replace("{name}", if (name.isBlank()) "" else ", $name").replace("{min}", min.toString())

  fun onOpen(app: App, name: String): String {
    val open = lines.optJSONObject("open") ?: return ""
    val line = pick(open.optJSONArray(app.kind.key)) ?: pick(open.optJSONArray("other")) ?: return ""
    return fill(line, app.name, name)
  }

  fun longTime(app: App, minutes: Int, name: String): String = pick(lines.optJSONArray("long"))?.let { fill(it, app.name, name, minutes) } ?: ""

  fun idle(): String = pick(lines.optJSONArray("idle")) ?: ""

  fun hello(name: String): String = pick(lines.optJSONArray("hello"))?.let { fill(it, "", name) } ?: ""

  fun text(key: String, fallback: String): String = lines.optString(key, fallback).ifBlank { fallback }
}
