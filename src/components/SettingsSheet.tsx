import { useEffect, useState } from 'react';
import {
  getNotificationPermission,
  requestNotificationPermission,
  supportsNotifications,
  supportsVibration,
} from '../services/alerts';
import { playChime } from '../services/soundEngine';
import { clampMinutes } from '../timer/timerEngine';
import type { AppSettings, ChimeTone } from '../timer/types';
import { CloseIcon } from './Icons';

interface SettingsSheetProps {
  open: boolean;
  settings: AppSettings;
  wakeLockSupported: boolean;
  onChange: (next: AppSettings) => void;
  onClose: () => void;
}

const TONE_OPTIONS: { value: ChimeTone; label: string }[] = [
  { value: 'felt', label: 'Felt' },
  { value: 'wood', label: 'Wood' },
  { value: 'bowl', label: 'Bowl' },
];

const DELAY_OPTIONS = [10, 15, 30];

export function SettingsSheet({
  open,
  settings,
  wakeLockSupported,
  onChange,
  onClose,
}: SettingsSheetProps) {
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission(),
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    setNotifPerm(getNotificationPermission());
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const updateAlerts = (patch: Partial<AppSettings['alerts']>) => {
    onChange({ ...settings, alerts: { ...settings.alerts, ...patch } });
  };

  const updatePomodoro = (patch: Partial<AppSettings['pomodoro']>) => {
    onChange({ ...settings, pomodoro: { ...settings.pomodoro, ...patch } });
  };

  const handleNotificationToggle = async (checked: boolean) => {
    if (!checked) {
      updateAlerts({ notifications: false });
      return;
    }
    const perm = await requestNotificationPermission();
    setNotifPerm(perm);
    updateAlerts({ notifications: perm === 'granted' });
  };

  const vibrationSupported = supportsVibration();
  const notificationsSupported = supportsNotifications();

  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div
        className="settings-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Timer settings"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-header">
          <h2>Settings</h2>
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={onClose}
            aria-label="Close settings"
          >
            <CloseIcon className="icon-sm" />
          </button>
        </div>

        <div className="sheet-body">
          <section className="settings-section">
            <h3>Gentle Alerts</h3>

            <label className="setting-row">
              <span>Soft chime</span>
              <input
                type="checkbox"
                className="toggle"
                checked={settings.alerts.chime}
                onChange={(e) => updateAlerts({ chime: e.target.checked })}
              />
            </label>

            {settings.alerts.chime && (
              <div className="chime-controls">
                <div className="pill-row">
                  <div className="segmented-pills" role="group" aria-label="Chime tone">
                    {TONE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className="pill-btn"
                        data-active={settings.alerts.tone === opt.value}
                        onClick={() => {
                          updateAlerts({ tone: opt.value });
                          void playChime(opt.value, settings.alerts.volume, 'focus');
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() =>
                      void playChime(settings.alerts.tone, settings.alerts.volume, 'focus')
                    }
                  >
                    Preview
                  </button>
                </div>

                <label className="slider-row">
                  <span>Volume</span>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={settings.alerts.volume}
                    onChange={(e) => updateAlerts({ volume: Number(e.target.value) })}
                  />
                  <span className="slider-value">
                    {Math.round(settings.alerts.volume * 100)}%
                  </span>
                </label>
              </div>
            )}

            <label className="setting-row">
              <div>
                <span>Gentle vibrate</span>
                {!vibrationSupported && (
                  <p className="setting-hint">Not supported in this browser</p>
                )}
              </div>
              <input
                type="checkbox"
                className="toggle"
                checked={settings.alerts.vibrate}
                onChange={(e) => updateAlerts({ vibrate: e.target.checked })}
              />
            </label>

            <label className="setting-row">
              <span>Silent pixel flash</span>
              <input
                type="checkbox"
                className="toggle"
                checked={settings.alerts.flash}
                onChange={(e) => updateAlerts({ flash: e.target.checked })}
              />
            </label>

            <label className="setting-row">
              <div>
                <span>1-minute soft cue</span>
                <p className="setting-hint">Subtle nudge when 1 minute remains</p>
              </div>
              <input
                type="checkbox"
                className="toggle"
                checked={settings.alerts.preEndCue}
                onChange={(e) => updateAlerts({ preEndCue: e.target.checked })}
              />
            </label>

            {notificationsSupported && (
              <label className="setting-row">
                <div>
                  <span>Background notification</span>
                  <p className="setting-hint">
                    {notifPerm === 'denied'
                      ? 'Blocked in browser notification settings'
                      : 'Show a quiet banner when tabbed away'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  className="toggle"
                  checked={settings.alerts.notifications && notifPerm === 'granted'}
                  disabled={notifPerm === 'denied'}
                  onChange={(e) => void handleNotificationToggle(e.target.checked)}
                />
              </label>
            )}
          </section>

          <section className="settings-section">
            <h3>Pomodoro Cycle</h3>

            <div className="setting-row">
              <span>Focus</span>
              <div className="mini-stepper">
                <button
                  type="button"
                  onClick={() =>
                    updatePomodoro({
                      focusMinutes: clampMinutes(settings.pomodoro.focusMinutes - 5),
                    })
                  }
                  aria-label="Decrease focus minutes"
                >
                  −
                </button>
                <span>{settings.pomodoro.focusMinutes}m</span>
                <button
                  type="button"
                  onClick={() =>
                    updatePomodoro({
                      focusMinutes: clampMinutes(settings.pomodoro.focusMinutes + 5),
                    })
                  }
                  aria-label="Increase focus minutes"
                >
                  +
                </button>
              </div>
            </div>

            <div className="setting-row">
              <span>Short break</span>
              <div className="mini-stepper">
                <button
                  type="button"
                  onClick={() =>
                    updatePomodoro({
                      shortBreakMinutes: clampMinutes(settings.pomodoro.shortBreakMinutes - 1),
                    })
                  }
                  aria-label="Decrease short break minutes"
                >
                  −
                </button>
                <span>{settings.pomodoro.shortBreakMinutes}m</span>
                <button
                  type="button"
                  onClick={() =>
                    updatePomodoro({
                      shortBreakMinutes: clampMinutes(settings.pomodoro.shortBreakMinutes + 1),
                    })
                  }
                  aria-label="Increase short break minutes"
                >
                  +
                </button>
              </div>
            </div>

            <div className="setting-row">
              <span>Long break</span>
              <div className="mini-stepper">
                <button
                  type="button"
                  onClick={() =>
                    updatePomodoro({
                      longBreakMinutes: clampMinutes(settings.pomodoro.longBreakMinutes - 5),
                    })
                  }
                  aria-label="Decrease long break minutes"
                >
                  −
                </button>
                <span>{settings.pomodoro.longBreakMinutes}m</span>
                <button
                  type="button"
                  onClick={() =>
                    updatePomodoro({
                      longBreakMinutes: clampMinutes(settings.pomodoro.longBreakMinutes + 5),
                    })
                  }
                  aria-label="Increase long break minutes"
                >
                  +
                </button>
              </div>
            </div>

            <div className="setting-row">
              <span>Rounds before long break</span>
              <div className="mini-stepper">
                <button
                  type="button"
                  onClick={() =>
                    updatePomodoro({
                      roundsPerCycle: Math.max(2, settings.pomodoro.roundsPerCycle - 1),
                    })
                  }
                  aria-label="Decrease rounds"
                >
                  −
                </button>
                <span>{settings.pomodoro.roundsPerCycle}</span>
                <button
                  type="button"
                  onClick={() =>
                    updatePomodoro({
                      roundsPerCycle: Math.min(8, settings.pomodoro.roundsPerCycle + 1),
                    })
                  }
                  aria-label="Increase rounds"
                >
                  +
                </button>
              </div>
            </div>

            <label className="setting-row">
              <span>Auto-start next interval</span>
              <input
                type="checkbox"
                className="toggle"
                checked={settings.pomodoro.autoStartNext}
                onChange={(e) => updatePomodoro({ autoStartNext: e.target.checked })}
              />
            </label>
          </section>

          <section className="settings-section">
            <h3>Desk &amp; OLED</h3>

            <label className="setting-row">
              <div>
                <span>Keep screen awake</span>
                <p className="setting-hint">
                  {wakeLockSupported
                    ? 'Prevents sleep while a timer runs on your desk'
                    : 'Screen Wake Lock is not available in this browser'}
                </p>
              </div>
              <input
                type="checkbox"
                className="toggle"
                checked={settings.keepScreenAwake}
                disabled={!wakeLockSupported}
                onChange={(e) => onChange({ ...settings, keepScreenAwake: e.target.checked })}
              />
            </label>

            <label className="setting-row">
              <div>
                <span>Auto-dim OLED mode</span>
                <p className="setting-hint">
                  Pure black background with slow pixel shift to guard OLED screens
                </p>
              </div>
              <input
                type="checkbox"
                className="toggle"
                checked={settings.ambientAutoDim}
                onChange={(e) => onChange({ ...settings, ambientAutoDim: e.target.checked })}
              />
            </label>

            {settings.ambientAutoDim && (
              <div className="setting-row">
                <span>Dim after</span>
                <div className="segmented-pills" role="group" aria-label="Ambient dim delay">
                  {DELAY_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      className="pill-btn"
                      data-active={settings.ambientDelaySeconds === sec}
                      onClick={() => onChange({ ...settings, ambientDelaySeconds: sec })}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            )}

            <p className="sheet-footnote">
              Audio stays idle while counting down so Spotify and other music play undisturbed.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
