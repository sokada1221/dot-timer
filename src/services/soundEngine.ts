import type { ChimeTone, PomodoroPhase } from '../timer/types';

type WebAudioContextConstructor = typeof AudioContext;

let sharedCtx: AudioContext | null = null;
let suspendTimer: ReturnType<typeof setTimeout> | null = null;
let activePlaybackToken = 0;

function getAudioContextConstructor(): WebAudioContextConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as Window & { webkitAudioContext?: WebAudioContextConstructor };
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function getSharedAudioContext(): AudioContext | null {
  if (sharedCtx && sharedCtx.state !== 'closed') {
    return sharedCtx;
  }
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    return null;
  }
  try {
    sharedCtx = new AudioCtx();
    return sharedCtx;
  } catch {
    return null;
  }
}

function clearSuspendTimer(): void {
  if (suspendTimer !== null) {
    clearTimeout(suspendTimer);
    suspendTimer = null;
  }
}

async function resumeWithTimeout(ctx: AudioContext, timeoutMs: number): Promise<void> {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      ctx.resume().catch(() => {}),
      new Promise<void>((resolve) => {
        timerId = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

export function primeAudio(): void {
  const ctx = getSharedAudioContext();
  if (!ctx) {
    return;
  }
  const token = activePlaybackToken;
  try {
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
  }

  const suspendIfIdle = () => {
    if (
      token === activePlaybackToken &&
      suspendTimer === null &&
      sharedCtx === ctx &&
      ctx.state === 'running'
    ) {
      ctx.suspend().catch(() => {});
    }
  };

  if (ctx.state !== 'running') {
    void ctx.resume().then(suspendIfIdle).catch(() => {});
  } else {
    suspendIfIdle();
  }
}

export function disposeAudioEngine(): void {
  clearSuspendTimer();
  activePlaybackToken += 1;
  const ctx = sharedCtx;
  sharedCtx = null;
  if (ctx && ctx.state !== 'closed') {
    ctx.close().catch(() => {});
  }
}

function clampVolume(volume: number): number {
  return Math.max(0, Math.min(1, volume));
}

function scheduleFeltNote(
  ctx: AudioContext,
  destination: AudioNode,
  freq: number,
  startAt: number,
  gainPeak: number,
  decaySec: number,
): void {
  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const noteGain = ctx.createGain();
  const harmonicGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startAt);

  harmonic.type = 'triangle';
  harmonic.frequency.setValueAtTime(freq * 2, startAt);
  harmonicGain.gain.setValueAtTime(0.12, startAt);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1450, startAt);
  filter.Q.setValueAtTime(0.7, startAt);

  noteGain.gain.setValueAtTime(0.0001, startAt);
  noteGain.gain.linearRampToValueAtTime(gainPeak, startAt + 0.035);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, startAt + decaySec);

  osc.connect(filter);
  harmonic.connect(harmonicGain);
  harmonicGain.connect(filter);
  filter.connect(noteGain);
  noteGain.connect(destination);

  osc.start(startAt);
  harmonic.start(startAt);
  osc.stop(startAt + decaySec + 0.05);
  harmonic.stop(startAt + decaySec + 0.05);
}

function scheduleWoodNote(
  ctx: AudioContext,
  destination: AudioNode,
  freq: number,
  startAt: number,
  gainPeak: number,
): void {
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const overtoneGain = ctx.createGain();
  const env = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startAt);

  overtone.type = 'sine';
  overtone.frequency.setValueAtTime(freq * 2.756, startAt);
  overtoneGain.gain.setValueAtTime(0.18, startAt);

  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(gainPeak, startAt + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.42);

  osc.connect(env);
  overtone.connect(overtoneGain);
  overtoneGain.connect(env);
  env.connect(destination);

  osc.start(startAt);
  overtone.start(startAt);
  osc.stop(startAt + 0.48);
  overtone.stop(startAt + 0.48);
}

function scheduleBowlTone(
  ctx: AudioContext,
  destination: AudioNode,
  baseFreq: number,
  startAt: number,
  gainPeak: number,
): void {
  const freqs = [baseFreq, baseFreq + 1.4, baseFreq * 1.5];
  const weights = [0.65, 0.25, 0.14];

  freqs.forEach((f, idx) => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, startAt);

    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(gainPeak * weights[idx], startAt + 0.09);
    env.gain.exponentialRampToValueAtTime(0.0001, startAt + 2.3);

    osc.connect(env);
    env.connect(destination);
    osc.start(startAt);
    osc.stop(startAt + 2.4);
  });
}

async function runShortAudio(
  render: (ctx: AudioContext, master: GainNode, now: number) => number,
  volume: number,
): Promise<void> {
  const safeVolume = clampVolume(volume);
  if (safeVolume <= 0) {
    return;
  }

  clearSuspendTimer();
  const token = ++activePlaybackToken;

  const ctx = getSharedAudioContext();
  if (!ctx) {
    return;
  }

  try {
    if (ctx.state !== 'running') {
      await resumeWithTimeout(ctx, 1500);
    }
    if (token !== activePlaybackToken || sharedCtx !== ctx || ctx.state !== 'running') {
      return;
    }

    const master = ctx.createGain();
    master.gain.setValueAtTime(safeVolume * 0.45, ctx.currentTime);
    master.connect(ctx.destination);

    const durationSec = render(ctx, master, ctx.currentTime + 0.02);
    const suspendDelayMs = Math.ceil((durationSec + 0.25) * 1000);
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (token === activePlaybackToken && sharedCtx === ctx && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      }
    }, suspendDelayMs);
  } catch {
  }
}

export async function playChime(
  tone: ChimeTone,
  volume: number,
  phase: PomodoroPhase = 'focus',
): Promise<void> {
  const isBreakEnding = phase === 'shortBreak' || phase === 'longBreak';

  await runShortAudio((ctx, master, t0) => {
    if (tone === 'wood') {
      const notes = isBreakEnding ? [659.25, 523.25] : [587.33, 880];
      scheduleWoodNote(ctx, master, notes[0], t0, 0.9);
      scheduleWoodNote(ctx, master, notes[1], t0 + 0.2, 0.75);
      return 0.75;
    }

    if (tone === 'bowl') {
      const base = isBreakEnding ? 392.0 : 440.0;
      scheduleBowlTone(ctx, master, base, t0, 0.95);
      return 2.5;
    }

    const notes = isBreakEnding ? [783.99, 587.33] : [523.25, 783.99];
    scheduleFeltNote(ctx, master, notes[0], t0, 0.85, 1.5);
    scheduleFeltNote(ctx, master, notes[1], t0 + 0.24, 0.72, 1.8);
    return 2.15;
  }, volume);
}

export async function playPreEndCue(volume: number): Promise<void> {
  await runShortAudio((ctx, master, t0) => {
    scheduleWoodNote(ctx, master, 440, t0, 0.35);
    return 0.5;
  }, volume);
}
