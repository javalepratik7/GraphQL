// src/services/devFlags.js
// DEV-ONLY switches for experiments, kept in localStorage so they survive reloads.
//   simulateFailure: every MUTATION fails with a fake network error after 800 ms,
//   so you can watch an optimistic update appear and then roll back.
const KEY = 'inkwell.dev.simulateFailure';

export function isFailureSimulated() {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setFailureSimulated(on) {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
