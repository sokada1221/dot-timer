import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AmbientOverlay } from './components/AmbientOverlay';
import { ControlsBar } from './components/ControlsBar';
import {
  BellIcon,
  ExpandIcon,
  FlashIcon,
  GridIcon,
  MoonIcon,
  SettingsIcon,
  ShrinkIcon,
  VibrateIcon,
} from './components/Icons';
import { NumberDisplay } from './components/NumberDisplay';
import { PixelDisplay } from './components/PixelDisplay';
import { PresetDock } from './components/PresetDock';
import { SettingsSheet } from './components/SettingsSheet';
import { triggerCompletionAlerts, triggerPreEndAlert } from './services/alerts';
import { LocalWorkerScheduler, type TimerScheduler } from './services/scheduler';
import { disposeAudioEngine, primeAudio } from './services/soundEngine';
import { createWakeLockController, isWakeLockSupported } from './services/wakeLock';
import { computeBurnInOffset } from './timer/pixelGrid';
import {
  loadSettings,
  loadTimerState,
  saveSettings,
  saveTimerState,
} from './timer/storage';
import {
  advancePomodoroPhase,
  createInitialState,
  getPhaseLabel,
  parseLaunchIntent,
  pauseTimer,
  resetTimer,
  startQuickTimer,
  startTimer,
  tickTimer,
} from './timer/timerEngine';
import type { AppMode, AppSettings, TimerState } from './timer/types';
import './App.css';

function cycleAlertPreset(alerts: AppSettings['alerts']): AppSettings['alerts'] {
  if (alerts.chime) {
    return { ...alerts, chime: false, vibrate: true, flash: true };
  }
  if (alerts.vibrate) {
    return { ...alerts, chime: false, vibrate: false, flash: true };
  }
  return { ...alerts, chime: true, vibrate: true, flash: true };
}

function getAlertPresetLabel(alerts: AppSettings['alerts']): string {
  if (alerts.chime) {
    return 'Alerts: soft chime. Tap to switch to vibrate only.';
  }
  if (alerts.vibrate) {
    return 'Alerts: vibrate only. Tap to switch to silent flash.';
  }
  return 'Alerts: silent flash. Tap to switch to soft chime.';
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [timer, setTimer] = useState<TimerState>(() => {
    const initialSettings = loadSettings();
    const now = Date.now();
    const intent = parseLaunchIntent(window.location.search, initialSettings, now);
    if (intent) {
      return intent;
    }
    return loadTimerState(initialSettings, now).state;
  });

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ambient, setAmbient] = useState(false);
  const [burnInStep, setBurnInStep] = useState(0);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activityTick, setActivityTick] = useState(0);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const autoAdvanceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const schedulerRef = useRef<TimerScheduler | null>(null);
  const wakeLockRef = useRef<ReturnType<typeof createWakeLockController> | null>(null);
  const prevTimerRef = useRef<TimerState>(timer);

  const wakeLockSupported = isWakeLockSupported();

  const fullscreenSupported =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

  // Strip shortcut query params after reading them so reloads preserve live timer state.
  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    }
  }, []);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveTimerState(timer);
  }, [timer]);

  useEffect(() => {
    const controller = createWakeLockController(setWakeLockActive);
    wakeLockRef.current = controller;
    return () => {
      controller.dispose();
      wakeLockRef.current = null;
      setWakeLockActive(false);
    };
  }, []);

  useEffect(() => {
    return () => {
      disposeAudioEngine();
      if (autoAdvanceTimeoutRef.current !== null) {
        clearTimeout(autoAdvanceTimeoutRef.current);
      }
    };
  }, []);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimeoutRef.current !== null) {
      clearTimeout(autoAdvanceTimeoutRef.current);
      autoAdvanceTimeoutRef.current = null;
    }
  }, []);

  const scheduleAutoAdvance = useCallback(() => {
    clearAutoAdvance();
    autoAdvanceTimeoutRef.current = setTimeout(() => {
      autoAdvanceTimeoutRef.current = null;
      if (!settingsRef.current.pomodoro.autoStartNext) {
        return;
      }
      setTimer((current) => {
        if (current.status !== 'completed' || current.mode !== 'pomodoro') {
          return current;
        }
        return advancePomodoroPhase(current, settingsRef.current, Date.now(), true);
      });
    }, 2400);
  }, [clearAutoAdvance]);

  useEffect(() => {
    const prev = prevTimerRef.current;
    prevTimerRef.current = timer;

    if (!prev.preEndCueFired && timer.preEndCueFired && timer.status === 'running') {
      void triggerPreEndAlert(settingsRef.current.alerts);
    }

    if (prev.status === 'running' && timer.status === 'completed') {
      setAmbient(false);
      void triggerCompletionAlerts(
        settingsRef.current.alerts,
        timer.mode,
        timer.phase,
      );
      if (timer.mode === 'pomodoro' && settingsRef.current.pomodoro.autoStartNext) {
        scheduleAutoAdvance();
      }
    } else if (timer.status !== 'completed' || timer.mode !== 'pomodoro') {
      clearAutoAdvance();
    }
  }, [timer, scheduleAutoAdvance, clearAutoAdvance]);

  useEffect(() => {
    if (!settings.pomodoro.autoStartNext) {
      clearAutoAdvance();
    }
  }, [settings.pomodoro.autoStartNext, clearAutoAdvance]);

  const handleTick = useCallback((now: number) => {
    setTimer((prev) => tickTimer(prev, now).state);
  }, []);

  useEffect(() => {
    const scheduler = new LocalWorkerScheduler(handleTick, 500);
    schedulerRef.current = scheduler;
    return () => {
      scheduler.dispose();
      schedulerRef.current = null;
    };
  }, [handleTick]);

  useEffect(() => {
    const scheduler = schedulerRef.current;
    if (!scheduler) {
      return;
    }
    if (timer.status === 'running' && timer.endTime !== null) {
      scheduler.schedule({
        endTime: timer.endTime,
        label: getPhaseLabel(timer.mode, timer.phase),
        phase: timer.phase,
      });
    } else {
      scheduler.cancel();
    }
  }, [timer.status, timer.endTime, timer.mode, timer.phase]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleTick(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [handleTick]);

  useEffect(() => {
    const controller = wakeLockRef.current;
    if (!controller) {
      return;
    }
    if (timer.status === 'running' && settings.keepScreenAwake) {
      void controller.enable();
    } else {
      void controller.disable();
    }
  }, [timer.status, settings.keepScreenAwake]);

  useEffect(() => {
    if (timer.status !== 'running' || settingsOpen) {
      setAmbient(false);
      return;
    }
    if (!settings.ambientAutoDim || ambient) {
      return;
    }
    const id = setTimeout(() => {
      setAmbient(true);
    }, settings.ambientDelaySeconds * 1000);
    return () => clearTimeout(id);
  }, [
    timer.status,
    settings.ambientAutoDim,
    settings.ambientDelaySeconds,
    settingsOpen,
    ambient,
    activityTick,
  ]);

  useEffect(() => {
    if (!ambient) {
      setBurnInStep(0);
      return;
    }
    const id = setInterval(() => {
      setBurnInStep((step) => step + 1);
    }, 60_000);
    return () => clearInterval(id);
  }, [ambient]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', ambient ? '#000000' : '#121212');
    }
  }, [ambient]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const bumpActivity = useCallback(() => {
    setActivityTick((n) => n + 1);
  }, []);

  const handleModeSwitch = (nextMode: AppMode) => {
    if (nextMode === timer.mode) {
      return;
    }
    clearAutoAdvance();
    setAmbient(false);
    setTimer(createInitialState(nextMode, settings));
    bumpActivity();
  };

  const handleStartPreset = (minutes: number) => {
    if (settings.alerts.chime) {
      primeAudio();
    }
    clearAutoAdvance();
    setTimer(startQuickTimer(minutes, Date.now()));
    bumpActivity();
  };

  const handleStartOrResume = () => {
    if (settings.alerts.chime) {
      primeAudio();
    }
    clearAutoAdvance();
    setTimer((prev) => startTimer(prev, settings, Date.now()));
    bumpActivity();
  };

  const handlePause = () => {
    clearAutoAdvance();
    setAmbient(false);
    setTimer((prev) => pauseTimer(prev, Date.now()));
    bumpActivity();
  };

  const handleReset = () => {
    clearAutoAdvance();
    setAmbient(false);
    setTimer((prev) => resetTimer(prev, settings));
    bumpActivity();
  };

  const handleSkip = () => {
    clearAutoAdvance();
    setAmbient(false);
    setTimer((prev) => advancePomodoroPhase(prev, settings, Date.now(), false));
    bumpActivity();
  };

  const handleNextPhaseStart = () => {
    if (settings.alerts.chime) {
      primeAudio();
    }
    clearAutoAdvance();
    setTimer((prev) => advancePomodoroPhase(prev, settings, Date.now(), true));
    bumpActivity();
  };

  const handleRepeatQuick = () => {
    if (settings.alerts.chime) {
      primeAudio();
    }
    clearAutoAdvance();
    const minutes = Math.max(1, Math.round(timer.totalMs / 60_000));
    setTimer(startQuickTimer(minutes, Date.now()));
    bumpActivity();
  };

  const handleToggleDisplay = () => {
    setSettings((prev) => ({
      ...prev,
      displayMode: prev.displayMode === 'pixels' ? 'numbers' : 'pixels',
    }));
    bumpActivity();
  };

  const handleCycleAlert = () => {
    const nextAlerts = cycleAlertPreset(settings.alerts);
    if (nextAlerts.chime) {
      primeAudio();
    }
    setSettings((prev) => ({
      ...prev,
      alerts: cycleAlertPreset(prev.alerts),
    }));
    bumpActivity();
  };

  const handleSettingsChange = (next: AppSettings) => {
    if (!settings.alerts.chime && next.alerts.chime) {
      primeAudio();
    }
    if (!next.pomodoro.autoStartNext) {
      clearAutoAdvance();
    }
    setSettings(next);
    setTimer((prev) => {
      if (prev.status === 'idle' && prev.mode === 'pomodoro') {
        return resetTimer(prev, next);
      }
      return prev;
    });
  };

  const handleToggleFullscreen = async () => {
    if (!fullscreenSupported) {
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen request failures in restricted environments.
    }
    bumpActivity();
  };

  const burnInOffset = useMemo(
    () => (ambient ? computeBurnInOffset(burnInStep) : { x: 0, y: 0 }),
    [ambient, burnInStep],
  );

  const selectedQuickMinutes = Math.max(1, Math.round(timer.totalMs / 60_000));
  const phaseLabel = getPhaseLabel(timer.mode, timer.phase);
  const isBreak = timer.phase === 'shortBreak' || timer.phase === 'longBreak';

  return (
    <div
      className="app-shell"
      data-ambient={ambient}
      data-break={isBreak}
      onPointerDown={bumpActivity}
    >
      <header className="top-bar">
        <div className="mode-toggle" role="tablist" aria-label="Timer mode">
          <button
            type="button"
            role="tab"
            aria-selected={timer.mode === 'quick'}
            className="mode-btn"
            data-active={timer.mode === 'quick'}
            onClick={() => handleModeSwitch('quick')}
          >
            Quick
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={timer.mode === 'pomodoro'}
            className="mode-btn"
            data-active={timer.mode === 'pomodoro'}
            onClick={() => handleModeSwitch('pomodoro')}
          >
            Pomodoro
          </button>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={handleCycleAlert}
            aria-label={getAlertPresetLabel(settings.alerts)}
            title={getAlertPresetLabel(settings.alerts)}
          >
            {settings.alerts.chime ? (
              <BellIcon className="icon-sm" />
            ) : settings.alerts.vibrate ? (
              <VibrateIcon className="icon-sm" />
            ) : (
              <FlashIcon className="icon-sm" />
            )}
          </button>

          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => setAmbient(true)}
            disabled={timer.status !== 'running'}
            aria-label="Enter OLED ambient mode"
            title="OLED ambient mode"
          >
            <MoonIcon className="icon-sm" />
          </button>

          {fullscreenSupported && (
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={() => void handleToggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? (
                <ShrinkIcon className="icon-sm" />
              ) : (
                <ExpandIcon className="icon-sm" />
              )}
            </button>
          )}

          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            title="Settings"
          >
            <SettingsIcon className="icon-sm" />
          </button>
        </div>
      </header>

      <main className="stage">
        <div className="phase-strip" aria-live="polite">
          {timer.mode === 'pomodoro' ? (
            <>
              <span className="phase-label" data-break={isBreak}>
                {phaseLabel}
              </span>
              <div className="round-dots" aria-label={`Round ${timer.round} of ${settings.pomodoro.roundsPerCycle}`}>
                {Array.from({ length: settings.pomodoro.roundsPerCycle }).map((_, idx) => (
                  <span
                    key={idx}
                    className="round-dot"
                    data-filled={idx < timer.round}
                    data-current={idx === timer.round - 1}
                  />
                ))}
              </div>
            </>
          ) : (
            <span className="phase-label">
              {timer.status === 'idle'
                ? 'Tap a preset'
                : timer.status === 'completed'
                  ? 'Session complete'
                  : timer.status === 'paused'
                    ? 'Paused'
                    : wakeLockActive
                      ? 'Awake'
                      : 'Running'}
            </span>
          )}
        </div>

        <div
          className="display-frame"
          style={{
            transform: `translate3d(${burnInOffset.x}px, ${burnInOffset.y}px, 0)`,
          }}
        >
          {settings.displayMode === 'pixels' ? (
            <PixelDisplay
              totalMs={timer.totalMs}
              remainingMs={timer.remainingMs}
              status={timer.status}
              phase={timer.phase}
              flashEnabled={settings.alerts.flash}
              ambient={ambient}
              onToggleView={handleToggleDisplay}
            />
          ) : (
            <NumberDisplay
              remainingMs={timer.remainingMs}
              status={timer.status}
              phase={timer.phase}
              flashEnabled={settings.alerts.flash}
              ambient={ambient}
              onToggleView={handleToggleDisplay}
            />
          )}
        </div>

        <button
          type="button"
          className="view-pill"
          onClick={handleToggleDisplay}
          aria-label={
            settings.displayMode === 'pixels'
              ? 'Switch to number view'
              : 'Switch to pixel view'
          }
        >
          <GridIcon className="icon-xs" />
          <span>{settings.displayMode === 'pixels' ? 'Pixels' : 'Minutes'}</span>
        </button>
      </main>

      <footer className="bottom-dock">
        {timer.mode === 'quick' && timer.status === 'idle' ? (
          <PresetDock
            presets={settings.quickPresets}
            selectedMinutes={selectedQuickMinutes}
            onStartPreset={handleStartPreset}
          />
        ) : (
          <ControlsBar
            state={timer}
            settings={settings}
            onStart={handleStartOrResume}
            onPause={handlePause}
            onReset={handleReset}
            onSkip={handleSkip}
            onNextPhase={handleNextPhaseStart}
            onRepeatQuick={handleRepeatQuick}
          />
        )}
      </footer>

      <AmbientOverlay
        active={ambient}
        onWake={() => {
          setAmbient(false);
          bumpActivity();
        }}
      />

      <SettingsSheet
        open={settingsOpen}
        settings={settings}
        wakeLockSupported={wakeLockSupported}
        onChange={handleSettingsChange}
        onClose={() => {
          setSettingsOpen(false);
          bumpActivity();
        }}
      />
    </div>
  );
}

export default App;
