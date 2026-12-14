// Starts collecting console errors and uncaught errors (first run), and returns what has been collected so far.
if (!window.__dqErr) {
  const a = (window.__dqErr = []);
  const oe = console.error;
  console.error = (...x) => { a.push(x.map((v) => (v && v.stack) || String(v)).join(' ')); oe(...x); };
  window.addEventListener('error', (e) => a.push('error: ' + e.message));
  window.addEventListener('unhandledrejection', (e) => a.push('rejection: ' + (e.reason?.stack ?? e.reason)));
}
return window.__dqErr;
