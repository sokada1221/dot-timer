import type { AlertSettings, AppMode, PomodoroPhase } from '../timer/types';
import { getPhaseLabel } from '../timer/timerEngine';
import { playChime, playPreEndCue } from './soundEngine';

const GENTLE_VIBRATE_PATTERN = [110, 140, 170];
const PRE_END_VIBRATE_PATTERN = [60];

export function supportsVibration(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function supportsNotifications(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!supportsNotifications()) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!supportsNotifications()) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function triggerGentleVibration(pattern: number[] = GENTLE_VIBRATE_PATTERN): void {
  if (!supportsVibration()) {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore vibration denial in unsupported or silent contexts.
  }
}

async function sendBackgroundNotification(
  mode: AppMode,
  phase: PomodoroPhase,
  withVibrate: boolean,
): Promise<void> {
  if (!supportsNotifications() || Notification.permission !== 'granted') {
    return;
  }
  const label = getPhaseLabel(mode, phase);
  const title = mode === 'pomodoro' ? `${label} complete` : 'Time is up';
  const body =
    mode === 'pomodoro' && phase === 'focus'
      ? 'Ready for a calm break.'
      : mode === 'pomodoro'
        ? 'Ready to focus again.'
        : 'Your interval has ended.';

  const options: NotificationOptions & { vibrate?: number[] } = {
    body,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: 'dot-timer-complete',
    silent: false,
    ...(withVibrate ? { vibrate: GENTLE_VIBRATE_PATTERN } : {}),
  };

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch {
    // Ignore notification display failures when permissions or SW are unavailable.
  }
}

export async function triggerCompletionAlerts(
  alerts: AlertSettings,
  mode: AppMode,
  phase: PomodoroPhase,
): Promise<void> {
  if (alerts.vibrate) {
    triggerGentleVibration(GENTLE_VIBRATE_PATTERN);
  }

  const tasks: Promise<void>[] = [];
  if (alerts.chime) {
    tasks.push(playChime(alerts.tone, alerts.volume, phase));
  }
  if (alerts.notifications && typeof document !== 'undefined' && document.hidden) {
    tasks.push(sendBackgroundNotification(mode, phase, alerts.vibrate));
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

export async function triggerPreEndAlert(alerts: AlertSettings): Promise<void> {
  if (!alerts.preEndCue) {
    return;
  }
  if (alerts.vibrate) {
    triggerGentleVibration(PRE_END_VIBRATE_PATTERN);
  }
  if (alerts.chime) {
    await playPreEndCue(alerts.volume);
  }
}
