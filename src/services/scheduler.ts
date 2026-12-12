import type { PomodoroPhase } from '../timer/types';
import type { WorkerCommand, WorkerTickMessage } from '../timer/timerWorker';

export interface ScheduledTimer {
  endTime: number;
  label: string;
  phase: PomodoroPhase;
}

export interface TimerScheduler {
  schedule(timer: ScheduledTimer): void;
  cancel(): void;
  dispose(): void;
}

export class LocalWorkerScheduler implements TimerScheduler {
  private worker: Worker | null = null;
  private fallbackId: ReturnType<typeof setInterval> | null = null;
  private readonly onTick: (now: number) => void;
  private readonly intervalMs: number;

  constructor(onTick: (now: number) => void, intervalMs = 500) {
    this.onTick = onTick;
    this.intervalMs = intervalMs;
  }

  private ensureWorker(): Worker | null {
    if (this.worker) {
      return this.worker;
    }
    if (typeof Worker === 'undefined') {
      return null;
    }
    try {
      const worker = new Worker(new URL('../timer/timerWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.addEventListener('message', (event: MessageEvent<WorkerTickMessage>) => {
        if (event.data?.type === 'tick') {
          this.onTick(event.data.now);
        }
      });
      worker.addEventListener('error', () => {
        this.teardownWorker();
        this.startFallback();
      });
      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  private startFallback(): void {
    this.stopFallback();
    this.fallbackId = setInterval(() => {
      this.onTick(Date.now());
    }, this.intervalMs);
  }

  private stopFallback(): void {
    if (this.fallbackId !== null) {
      clearInterval(this.fallbackId);
      this.fallbackId = null;
    }
  }

  private teardownWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  schedule(_timer: ScheduledTimer): void {
    const worker = this.ensureWorker();
    if (worker) {
      this.stopFallback();
      const command: WorkerCommand = { type: 'start', intervalMs: this.intervalMs };
      worker.postMessage(command);
    } else {
      this.startFallback();
    }
  }

  cancel(): void {
    if (this.worker) {
      const command: WorkerCommand = { type: 'stop' };
      this.worker.postMessage(command);
    }
    this.stopFallback();
  }

  dispose(): void {
    this.cancel();
    this.teardownWorker();
  }
}
