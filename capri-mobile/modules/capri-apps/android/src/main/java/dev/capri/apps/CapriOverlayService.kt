package dev.capri.apps

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.PixelFormat
import android.graphics.drawable.AnimatedImageDrawable
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.view.animation.LinearInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import kotlin.math.abs
import kotlin.random.Random

/**
 * Capri outside the app: a small animated Capri over everything, like on the desktop. She walks along
 * the screen, naps, can be dragged, and a tap brings the app back. With usage access she knows which
 * app is in front (only its package) and comments on it. Runs as a foreground service (Android shows
 * its notification); the app hides her while it's open and shows her when it's left.
 */
class CapriOverlayService : Service() {
  companion object {
    private const val CHANNEL = "capri_overlay"
    private const val NOTIFICATION_ID = 4711
    private const val ACTION_STOP = "dev.capri.apps.overlay.STOP"
    private const val POLL_MS = 3000L
    private const val NAG_EVERY_MS = 20 * 60 * 1000L

    @Volatile var instance: CapriOverlayService? = null
      private set

    fun start(context: Context, lang: String, name: String, voice: Boolean, visible: Boolean, lines: String) {
      CapriReactions.setLines(lines)
      val intent = Intent(context, CapriOverlayService::class.java)
        .putExtra("lang", lang).putExtra("name", name).putExtra("voice", voice).putExtra("visible", visible)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, CapriOverlayService::class.java))
    }
  }

  private val main = Handler(Looper.getMainLooper())
  private lateinit var wm: WindowManager
  private var root: FrameLayout? = null
  private var sprite: ImageView? = null
  private var bubble: TextView? = null
  /** The ✕ at the bottom while she's dragged: dropped on it, she closes */
  private var closeTarget: TextView? = null
  private lateinit var closeParams: WindowManager.LayoutParams
  private var overClose = false
  private lateinit var spriteParams: WindowManager.LayoutParams
  private lateinit var bubbleParams: WindowManager.LayoutParams
  private val drawables = HashMap<String, Drawable>()
  private var mood = ""
  private var walker: ValueAnimator? = null

  private var lang = "es"
  private var name = ""
  private var voice = true
  private var wantVisible = false
  private var dragging = false
  private var talkingUntil = 0L
  private var idleSteps = 0

  // What's in front
  private var frontPkg = ""
  private var frontSince = 0L
  private var nextNagAt = 0L
  private var lastLineAt = 0L
  private val lastLineFor = HashMap<String, Long>()
  private var lastIdleLineAt = System.currentTimeMillis()

  private fun dp(v: Float): Int = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics).toInt()
  private val size by lazy { dp(150f) }
  private val screenW get() = resources.displayMetrics.widthPixels
  private val screenH get() = resources.displayMetrics.heightPixels

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopSelf()
      return START_NOT_STICKY
    }
    goForeground()
    intent?.let {
      lang = it.getStringExtra("lang") ?: lang
      name = it.getStringExtra("name") ?: name
      voice = it.getBooleanExtra("voice", voice)
      wantVisible = it.getBooleanExtra("visible", wantVisible)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
      stopSelf()
      return START_NOT_STICKY
    }
    if (root == null) {
      buildWindows()
      main.postDelayed(roam, 1500)
      main.postDelayed(poll, POLL_MS)
    }
    applyVisibility()
    return START_STICKY
  }

  override fun onDestroy() {
    instance = null
    main.removeCallbacksAndMessages(null)
    walker?.cancel()
    try {
      root?.let { wm.removeView(it) }
      bubble?.let { wm.removeView(it) }
      closeTarget?.let { wm.removeView(it) }
    } catch (_: Exception) {
    }
    root = null
    bubble = null
    closeTarget = null
    super.onDestroy()
  }

  // ---------- notification ----------

  private fun goForeground() {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, CapriReactions.text("channel", "Floating Capri"), NotificationManager.IMPORTANCE_LOW))
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val stop = PendingIntent.getService(this, 1, Intent(this, CapriOverlayService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
    val notification = builder
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(CapriReactions.text("notifTitle", "Capri is on your screen"))
      .setContentText(CapriReactions.text("notifText", "Tap to open the app"))
      .setContentIntent(open)
      .setOngoing(true)
      .addAction(Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, applicationInfo.icon), CapriReactions.text("hide", "Hide"), stop).build())
      .build()
    if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    else startForeground(NOTIFICATION_ID, notification)
  }

  // ---------- windows ----------

  private fun overlayType(): Int =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    else @Suppress("DEPRECATION") WindowManager.LayoutParams.TYPE_PHONE

  @SuppressLint("ClickableViewAccessibility")
  private fun buildWindows() {
    val image = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
    val frame = FrameLayout(this).apply { addView(image, FrameLayout.LayoutParams(size, size)) }
    spriteParams = WindowManager.LayoutParams(
      size, size, overlayType(),
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = screenW - size - dp(12f)
      y = (screenH * 0.62f).toInt()
    }
    frame.setOnTouchListener(touch)
    wm.addView(frame, spriteParams)

    val text = TextView(this).apply {
      setTextColor(Color.parseColor("#E6D6CB"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      maxWidth = dp(220f)
      setPadding(dp(10f), dp(7f), dp(10f), dp(7f))
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#F0110A0B"))
        setStroke(dp(1f), Color.parseColor("#FF5F57"))
        cornerRadius = dp(2f).toFloat()
      }
      visibility = View.GONE
    }
    bubbleParams = WindowManager.LayoutParams(
      WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, overlayType(),
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
      PixelFormat.TRANSLUCENT
    ).apply { gravity = Gravity.TOP or Gravity.START }
    wm.addView(text, bubbleParams)

    val closeSize = dp(64f)
    val close = TextView(this).apply {
      setText("✕")
      gravity = Gravity.CENTER
      setTextColor(Color.parseColor("#FF5F57"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#E6110A0B"))
        setStroke(dp(2f), Color.parseColor("#FF5F57"))
      }
      visibility = View.GONE
    }
    closeParams = WindowManager.LayoutParams(
      closeSize, closeSize, overlayType(),
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.START
      x = screenW / 2 - closeSize / 2
      y = screenH - closeSize - dp(96f)
    }
    wm.addView(close, closeParams)

    root = frame
    sprite = image
    bubble = text
    closeTarget = close
    setMood("standing")
  }

  private fun drawable(name: String): Drawable? {
    drawables[name]?.let { return it }
    val path = "capri/$name.webp"
    val d: Drawable? = try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        ImageDecoder.decodeDrawable(ImageDecoder.createSource(assets, path))
      } else {
        assets.open(path).use { BitmapDrawable(resources, BitmapFactory.decodeStream(it)) }
      }
    } catch (_: Exception) {
      null
    }
    if (d != null) drawables[name] = d
    return d
  }

  private fun setMood(next: String) {
    if (next == mood) return
    val d = drawable(next) ?: return
    mood = next
    val image = sprite ?: return
    (image.drawable as? AnimatedImageDrawable)?.stop()
    image.setImageDrawable(d)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) (d as? AnimatedImageDrawable)?.apply {
      repeatCount = AnimatedImageDrawable.REPEAT_INFINITE
      start()
    }
  }

  private fun face(right: Boolean) {
    // The sprites look left, like on the desktop: mirrored when she goes right
    sprite?.scaleX = if (right) -1f else 1f
  }

  private fun moveTo(x: Int, y: Int) {
    val frame = root ?: return
    spriteParams.x = x.coerceIn(0, screenW - size)
    spriteParams.y = y.coerceIn(0, screenH - size)
    try {
      wm.updateViewLayout(frame, spriteParams)
    } catch (_: Exception) {
    }
    placeBubble()
  }

  private fun applyVisibility() {
    val show = wantVisible
    root?.visibility = if (show) View.VISIBLE else View.GONE
    if (!show) {
      walker?.cancel()
      bubble?.visibility = View.GONE
    }
  }

  fun setVisible(visible: Boolean) {
    main.post {
      if (wantVisible == visible) return@post
      wantVisible = visible
      applyVisibility()
      // Out of the app: she says hi now and then
      if (visible && Random.nextInt(3) == 0) main.postDelayed({ say(CapriReactions.hello(name)) }, 900)
    }
  }

  fun configure(lang: String, name: String, voice: Boolean, lines: String) {
    CapriReactions.setLines(lines)
    main.post {
      this.lang = lang
      this.name = name
      this.voice = voice
    }
  }

  // ---------- walking around ----------

  private val roam: Runnable = object : Runnable {
    override fun run() {
      if (root == null) return
      if (wantVisible && !dragging && walker == null && System.currentTimeMillis() > talkingUntil) step()
      main.postDelayed(this, 1000L + Random.nextLong(3500))
    }
  }

  private fun step() {
    idleSteps++
    val roll = Random.nextInt(100)
    when {
      // A nap now and then
      idleSteps > 6 && roll < 15 -> {
        setMood("sleep")
        idleSteps = 0
        talkingUntil = System.currentTimeMillis() + 9000 + Random.nextLong(9000)
      }
      roll < 55 -> walk()
      roll < 75 -> setMood("idle")
      else -> setMood("standing")
    }
  }

  private fun walk() {
    val fromX = spriteParams.x
    val margin = dp(8f)
    var target = margin + Random.nextInt((screenW - size - 2 * margin).coerceAtLeast(1))
    if (abs(target - fromX) < dp(50f)) target = if (fromX > screenW / 2) fromX - dp(120f) else fromX + dp(120f)
    target = target.coerceIn(margin, screenW - size - margin)
    val speed = dp(55f) // per second
    val duration = (abs(target - fromX) * 1000L / speed.coerceAtLeast(1)).coerceAtLeast(400)
    face(target > fromX)
    setMood("walking")
    walker = ValueAnimator.ofInt(fromX, target).apply {
      this.duration = duration
      interpolator = LinearInterpolator()
      addUpdateListener { moveTo(it.animatedValue as Int, spriteParams.y) }
      addListener(object : android.animation.AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: android.animation.Animator) {
          walker = null
          if (!dragging) {
            face(false)
            setMood(if (Random.nextBoolean()) "standing" else "idle")
          }
        }
      })
      start()
    }
  }

  // ---------- drag and tap ----------

  // Lazy: ViewConfiguration needs the service's context, which exists only once it's created
  private val touch by lazy { object : View.OnTouchListener {
    private var downX = 0f
    private var downY = 0f
    private var startX = 0
    private var startY = 0
    private val slop = ViewConfiguration.get(this@CapriOverlayService).scaledTouchSlop

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouch(v: View, e: MotionEvent): Boolean {
      when (e.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          downX = e.rawX
          downY = e.rawY
          startX = spriteParams.x
          startY = spriteParams.y
          dragging = false
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = e.rawX - downX
          val dy = e.rawY - downY
          if (!dragging && (abs(dx) > slop || abs(dy) > slop)) {
            dragging = true
            walker?.cancel()
            walker = null
            face(false)
            setMood("curious")
            showClose(true)
          }
          if (dragging) {
            moveTo(startX + dx.toInt(), startY + dy.toInt())
            updateCloseHover()
          }
        }
        MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
          if (dragging) {
            dragging = false
            val close = overClose
            showClose(false)
            if (close) {
              // Dropped on the ✕: she's gone until the app is opened and left again
              stopSelf()
              return true
            }
            setMood("standing")
            talkingUntil = System.currentTimeMillis() + 2500
          } else if (e.actionMasked == MotionEvent.ACTION_UP) {
            openApp()
          }
        }
      }
      return true
    }
  } }

  private fun showClose(show: Boolean) {
    val close = closeTarget ?: return
    overClose = false
    close.scaleX = 1f
    close.scaleY = 1f
    close.visibility = if (show) View.VISIBLE else View.GONE
  }

  /** Near the ✕ it grows and fills: let go there and she closes */
  private fun updateCloseHover() {
    val close = closeTarget ?: return
    val cx = spriteParams.x + size / 2f
    val cy = spriteParams.y + size / 2f
    val tx = closeParams.x + closeParams.width / 2f
    val ty = closeParams.y + closeParams.height / 2f
    val near = Math.hypot((cx - tx).toDouble(), (cy - ty).toDouble()) < dp(120f)
    if (near == overClose) return
    overClose = near
    close.animate().scaleX(if (near) 1.3f else 1f).scaleY(if (near) 1.3f else 1f).setDuration(120).start()
    (close.background as? GradientDrawable)?.setColor(Color.parseColor(if (near) "#FF5F57" else "#E6110A0B"))
    close.setTextColor(Color.parseColor(if (near) "#140808" else "#FF5F57"))
  }

  private fun openApp() {
    val intent = packageManager.getLaunchIntentForPackage(packageName) ?: return
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    try {
      startActivity(intent)
    } catch (_: Exception) {
    }
  }

  // ---------- talking ----------

  private fun placeBubble() {
    val text = bubble ?: return
    if (text.visibility != View.VISIBLE) return
    text.measure(View.MeasureSpec.makeMeasureSpec(dp(240f), View.MeasureSpec.AT_MOST), View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
    val w = text.measuredWidth
    val h = text.measuredHeight
    bubbleParams.x = (spriteParams.x + size / 2 - w / 2).coerceIn(dp(4f), (screenW - w - dp(4f)).coerceAtLeast(dp(4f)))
    val above = spriteParams.y - h - dp(2f)
    bubbleParams.y = if (above > dp(24f)) above else spriteParams.y + size + dp(2f)
    try {
      wm.updateViewLayout(text, bubbleParams)
    } catch (_: Exception) {
    }
  }

  private val hideBubble = Runnable { bubble?.visibility = View.GONE }

  fun say(line: String) {
    if (line.isBlank()) return
    main.post {
      if (!wantVisible || root == null) return@post
      val text = bubble ?: return@post
      walker?.cancel()
      walker = null
      face(false)
      text.text = line
      text.visibility = View.VISIBLE
      placeBubble()
      val ms = (2500L + line.length * 60L).coerceAtMost(9000L)
      talkingUntil = System.currentTimeMillis() + ms
      setMood("talking")
      main.removeCallbacks(hideBubble)
      main.postDelayed(hideBubble, ms)
      main.postDelayed({ if (System.currentTimeMillis() >= talkingUntil - 50 && mood == "talking") setMood("standing") }, ms)
      lastLineAt = System.currentTimeMillis()
      // Her real voice (the PC's engine, Fish Audio or Edge TTS) is in the app: it says the line
      if (voice) CapriAppsModule.emitOverlayLine(line)
    }
  }

  // ---------- which app is in front ----------

  private val poll: Runnable = object : Runnable {
    override fun run() {
      if (root == null) return
      try {
        checkFrontApp()
      } catch (_: Exception) {
      }
      main.postDelayed(this, POLL_MS)
    }
  }

  private fun checkFrontApp() {
    if (!CapriAppsModule.hasUsageAccess(this)) return
    val usm = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val now = System.currentTimeMillis()
    val events = usm.queryEvents(now - 15_000, now)
    val ev = UsageEvents.Event()
    var latest: String? = null
    while (events.hasNextEvent()) {
      events.getNextEvent(ev)
      @Suppress("DEPRECATION")
      if (ev.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND) latest = ev.packageName
    }
    val pkg = latest
    if (pkg != null && pkg != frontPkg) {
      frontPkg = pkg
      frontSince = now
      nextNagAt = now + NAG_EVERY_MS
      if (pkg != packageName) onAppOpened(pkg, now)
    }
    // A long time on the same scroll, video or game app
    if (wantVisible && frontPkg.isNotEmpty() && frontPkg != packageName && now >= nextNagAt) {
      val app = CapriReactions.classify(packageManager, frontPkg)
      nextNagAt = now + NAG_EVERY_MS
      if (app != null && app.kind != CapriReactions.Kind.CHAT && app.kind != CapriReactions.Kind.MUSIC && app.kind != CapriReactions.Kind.OTHER) {
        say(CapriReactions.longTime(app, ((now - frontSince) / 60000L).toInt(), name))
      }
    }
    // Quiet for a long while: something small, rarely
    if (wantVisible && now - lastLineAt > 8 * 60_000L && now - lastIdleLineAt > 8 * 60_000L && Random.nextInt(4) == 0) {
      lastIdleLineAt = now
      say(CapriReactions.idle())
    }
  }

  private fun onAppOpened(pkg: String, now: Long) {
    if (!wantVisible) return
    val app = CapriReactions.classify(packageManager, pkg) ?: return
    // Not every time: once per app every 10 minutes, and never two lines back to back
    if (now - (lastLineFor[pkg] ?: 0L) < 10 * 60_000L || now - lastLineAt < 45_000L) return
    lastLineFor[pkg] = now
    main.postDelayed({ say(CapriReactions.onOpen(app, name)) }, 1200)
  }
}
