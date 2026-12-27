/** Debounce that still runs at least every `maxWait` ms while calls keep coming. */
export function debounce(action, delay, maxWait) {
  let timer;
  let waitingSince;
  const flush = () => {
    clearTimeout(timer);
    waitingSince = undefined;
    action();
  };
  const schedule = () => {
    const now = Date.now();
    waitingSince ??= now;
    clearTimeout(timer);
    timer = setTimeout(flush, Math.max(0, Math.min(delay, waitingSince + maxWait - now)));
  };
  return { schedule, flush };
}
