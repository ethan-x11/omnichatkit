// Keep core declarations independent of both DOM and Node ambient types.
const host = globalThis as unknown as {
  performance: { now(): number };
  requestAnimationFrame?: (callback: () => void) => number;
  cancelAnimationFrame?: (id: number) => void;
  setTimeout(callback: () => void, delay: number): unknown;
  clearTimeout(handle: unknown): void;
};

export function now() {
  return host.performance.now();
}

export function scheduleRetry(callback: () => void, delay: number) {
  const timer = host.setTimeout(callback, delay);
  return () => { host.clearTimeout(timer); };
}

/** Race the next paint against a deadline so suspended RAF cannot strand a batch. */
export function scheduleFlush(flush: () => void) {
  let pending = true;
  const run = () => {
    if (pending) flush();
  };
  const timer = host.setTimeout(run, 16);
  const frame = host.requestAnimationFrame?.(run);
  return () => {
    pending = false;
    host.clearTimeout(timer);
    if (frame !== undefined) host.cancelAnimationFrame?.(frame);
  };
}
