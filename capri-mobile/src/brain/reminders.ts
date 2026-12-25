/**
 * Timers and alarms on the iPhone. iOS doesn't let apps add them to the Clock app, so Capri schedules
 * a local notification instead: it shows up and plays the notification sound at the right time even
 * when the app is closed (not while the iPhone is on silent or in a Focus that hides Capri).
 * Local notifications only: no push, so no Apple push entitlement is needed to sign the app.
 */
import * as Notifications from 'expo-notifications'

let handlerSet = false

/** While Capri is open, her notifications still show up and ring */
function ensureHandler(): void {
  if (handlerSet) return
  handlerSet = true
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false })
  })
}

/** Asks for notifications the first time; false when the user said no */
async function allowed(): Promise<boolean> {
  ensureHandler()
  const now = await Notifications.getPermissionsAsync()
  if (now.granted) return true
  if (!now.canAskAgain) return false
  const asked = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } })
  return asked.granted
}

/** A notification `seconds` from now. False when notifications are off */
export async function scheduleTimer(seconds: number, title: string, body: string): Promise<boolean> {
  if (!(await allowed())) return false
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(1, Math.round(seconds)) }
  })
  return true
}

/** The next hour:minute from now: today if it's still ahead, otherwise tomorrow */
export function nextOccurrence(hour: number, minute: number, from: Date = new Date()): Date {
  const at = new Date(from)
  at.setHours(hour, minute, 0, 0)
  if (at.getTime() <= from.getTime()) at.setDate(at.getDate() + 1)
  return at
}

/** A notification at the next hour:minute. False when notifications are off */
export async function scheduleAlarm(hour: number, minute: number, title: string, body: string): Promise<boolean> {
  if (!(await allowed())) return false
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: nextOccurrence(hour, minute) }
  })
  return true
}
