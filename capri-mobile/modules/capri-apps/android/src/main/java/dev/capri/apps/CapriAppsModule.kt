package dev.capri.apps

import android.app.AppOpsManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.app.SearchManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.AlarmClock
import android.provider.Settings
import android.provider.MediaStore
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * What the phone side of Capri needs from Android that Expo doesn't give: the apps that can be opened
 * (so "open Duolingo" works for any installed app, not only a fixed list) and the clock app's timer
 * and alarm. Package visibility comes from the MAIN/LAUNCHER query the config plugin adds.
 */
class CapriAppsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("CapriApps")

    /** A line the floating Capri says: the app speaks it with her real voice */
    Events("onOverlayLine")

    OnCreate { instance = this@CapriAppsModule }
    OnDestroy { if (instance === this@CapriAppsModule) instance = null }

    /** Every app with an icon in the launcher: its name as the user sees it, and its package */
    AsyncFunction("listLaunchableApps") {
      val pm = context.packageManager
      val query = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val seen = HashSet<String>()
      pm.queryIntentActivities(query, 0).mapNotNull { info ->
        val pkg = info.activityInfo?.packageName ?: return@mapNotNull null
        if (pkg == context.packageName || !seen.add(pkg)) return@mapNotNull null
        mapOf("label" to info.loadLabel(pm).toString(), "packageName" to pkg)
      }
    }

    /** Opens an installed app by package: false when it isn't there */
    Function("openApp") { packageName: String ->
      val intent = context.packageManager.getLaunchIntentForPackage(packageName) ?: return@Function false
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        context.startActivity(intent)
        true
      } catch (e: ActivityNotFoundException) {
        false
      }
    }

    Function("isInstalled") { packageName: String ->
      try {
        context.packageManager.getPackageInfo(packageName, 0)
        true
      } catch (e: PackageManager.NameNotFoundException) {
        false
      }
    }

    /** A countdown in the phone's clock app, started without asking */
    Function("setTimer") { seconds: Int, label: String? ->
      val intent = Intent(AlarmClock.ACTION_SET_TIMER)
        .putExtra(AlarmClock.EXTRA_LENGTH, seconds)
        .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (!label.isNullOrBlank()) intent.putExtra(AlarmClock.EXTRA_MESSAGE, label)
      startOrFalse(intent)
    }

    /** An alarm in the phone's clock app at hour:minutes (24 h) */
    Function("setAlarm") { hour: Int, minutes: Int, label: String? ->
      val intent = Intent(AlarmClock.ACTION_SET_ALARM)
        .putExtra(AlarmClock.EXTRA_HOUR, hour)
        .putExtra(AlarmClock.EXTRA_MINUTES, minutes)
        .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (!label.isNullOrBlank()) intent.putExtra(AlarmClock.EXTRA_MESSAGE, label)
      startOrFalse(intent)
    }

    /** "Play X": the music app finds it and starts playing, no search screen in between */
    Function("playFromSearch") { query: String, packageName: String ->
      val intent = Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH)
        .setPackage(packageName)
        .putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*")
        .putExtra(SearchManager.QUERY, query)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (intent.resolveActivity(context.packageManager) == null) return@Function false
      startOrFalse(intent)
    }

    // ---------- Capri floating over other apps (CapriOverlayService) ----------

    /** "Display over other apps", granted by the user in settings */
    Function("canDrawOverlays") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(context) else true
    }

    /** Usage access: lets her know which app is in front (only its name) */
    Function("hasUsageAccess") { hasUsageAccess(context) }

    Function("openOverlaySettings") {
      startOrFalse(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    Function("openUsageSettings") {
      startOrFalse(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** Starts her service (hidden while the app is open) or updates how she talks */
    Function("startOverlay") { lang: String, name: String, voice: Boolean, visible: Boolean, lines: String ->
      val running = CapriOverlayService.instance
      if (running != null) {
        running.configure(lang, name, voice, lines)
        running.setVisible(visible)
        return@Function true
      }
      try {
        CapriOverlayService.start(context, lang, name, voice, visible, lines)
        true
      } catch (e: Exception) {
        // Android may refuse to start it from the background: it starts the next time the app opens
        false
      }
    }

    Function("stopOverlay") { CapriOverlayService.stop(context) }

    /** The app came to the front (hide her) or was left (show her) */
    Function("setOverlayVisible") { visible: Boolean ->
      CapriOverlayService.instance?.setVisible(visible) != null
    }

    Function("overlaySay") { line: String -> CapriOverlayService.instance?.say(line) }
  }

  companion object {
    @Volatile var instance: CapriAppsModule? = null

    fun emitOverlayLine(line: String) {
      try {
        instance?.sendEvent("onOverlayLine", mapOf("text" to line))
      } catch (_: Exception) {
      }
    }

    fun hasUsageAccess(context: Context): Boolean {
      val ops = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
      } else {
        @Suppress("DEPRECATION")
        ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
      }
      return mode == AppOpsManager.MODE_ALLOWED
    }
  }

  private fun startOrFalse(intent: Intent): Boolean =
    try {
      context.startActivity(intent)
      true
    } catch (e: ActivityNotFoundException) {
      false
    } catch (e: SecurityException) {
      false
    }
}
