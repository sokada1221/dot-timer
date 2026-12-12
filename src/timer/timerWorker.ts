export type WorkerCommand =
  | { type: 'start'; intervalMs: number }
  | { type: 'stop' };

export interface WorkerTickMessage {
  type: 'tick';
  now: number;
}

let timerId: ReturnType<typeof setInterval> | null = null;

function stopLoop(): void {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

self.addEventListener('message', (event: MessageEvent<WorkerCommand>) => {
  const command = event.data;
  if (command.type === 'start') {
    stopLoop();
    const interval = Math.max(150, command.intervalMs);
    timerId = setInterval(() => {
      const msg: WorkerTickMessage = { type: 'tick', now: Date.now() };
      self.postMessage(msg);
    }, interval);
  } else if (command.type === 'stop') {
    stopLoop();
  }
});
