export const title = 'Dot Screen Wake Lock Lifecycle';

export const colors = {
  idle: 'blue',
  pending: 'yellow',
  awake: 'teal',
  broken: 'orange',
};

function classify(v) {
  const held = v.osLocks.length > 0;
  const relSet = Array.isArray(v.relInFlight) ? v.relInFlight : [];
  const releasing = relSet.length > 0;
  const leaked = v.osLocks.some((id) => id !== v.sentinel && !relSet.includes(id));
  const zombie = !v.desired && !releasing && held;
  const mismatch = !v.disposed && v.reqInFlight === 0 && !releasing && v.uiActive !== held;
  return { held, releasing, leaked, zombie, mismatch };
}

export const state = (v) => {
  const { held, releasing, leaked, zombie, mismatch } = classify(v);
  if (leaked) return 'Leaked wake lock held';
  if (zombie) return 'Stopped with screen locked';
  if (mismatch) return 'Locked awake, UI says off';
  if (v.reqInFlight > 0) return v.desired ? 'Acquiring wake lock' : 'Stopped while acquire in flight';
  if (releasing) return 'Releasing wake lock';
  if (held) return 'Screen locked awake';
  return 'Screen unlocked';
};

export const group = (v) => {
  const { held, releasing, leaked, zombie, mismatch } = classify(v);
  if (leaked || zombie || mismatch) return 'broken';
  if (v.reqInFlight > 0 || releasing) return 'pending';
  if (held) return 'awake';
  return 'idle';
};

export const step = (action, from, to) => {
  const fromState = state(from);
  const toState = state(to);

  if (action === 'Done' || action === 'Dispose') {
    return null;
  }

  // Hide secondary edges into/out of mid-release states to keep the chart legible.
  if (
    (fromState === 'Acquiring wake lock' && toState === 'Releasing wake lock') ||
    (fromState === 'Stopped while acquire in flight' && toState === 'Releasing wake lock') ||
    (fromState === 'Releasing wake lock' && toState !== 'Screen unlocked')
  ) {
    return null;
  }

  if (action === 'PageHide') {
    if (
      toState === 'Screen unlocked' &&
      (fromState === 'Screen locked awake' ||
        fromState === 'Stopped with screen locked' ||
        fromState === 'Locked awake, UI says off' ||
        fromState === 'Leaked wake lock held')
    ) {
      return 'tab hidden (OS drops lock)';
    }
    return null;
  }

  if (action === 'PageShow') {
    if (fromState === 'Screen unlocked' && toState === 'Acquiring wake lock') {
      return 'tab returns (re-acquiring lock)';
    }
    return null;
  }

  switch (action) {
    case 'Enable':
      if (fromState === 'Stopped with screen locked') {
        return null;
      }
      return 'timer starts or resumes';
    case 'RequestResolves':
      if (fromState === 'Stopped with screen locked') {
        return null;
      }
      return 'browser grants wake lock';
    case 'RequestRejects':
      return 'browser denies wake lock';
    case 'DisableStart':
      if (fromState === 'Locked awake, UI says off') {
        return null;
      }
      return 'timer pauses or resets';
    case 'ReleaseCompletes':
      return 'browser finishes releasing lock';
    default:
      return action;
  }
};
