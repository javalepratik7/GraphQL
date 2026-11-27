// src/services/devFlags.js
// DEV-ONLY switches for experiments, kept in localStorage so they survive reloads.
//   simulateFailure: every MUTATION fails with a fake network error after 800 ms,
//                    so you can watch an optimistic update appear and then roll back.
//   keyArgsBug:      (step 9) Query.posts uses relayStylePagination(['orderBy'])
//                    WITHOUT 'filter', so every tag/search shares ONE cached list.
//                    Read once when the cache is created: changing it reloads the page.
const KEYS = {
  simulateFailure: 'inkwell.dev.simulateFailure',
  keyArgsBug: 'inkwell.dev.keyArgsBug',
};

function getFlag(name) {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem(KEYS[name]) === '1';
  } catch {
    return false;
  }
}

function setFlag(name, on) {
  try {
    if (on) localStorage.setItem(KEYS[name], '1');
    else localStorage.removeItem(KEYS[name]);
  } catch {
    /* ignore */
  }
}

export const isFailureSimulated = () => getFlag('simulateFailure');
export const setFailureSimulated = (on) => setFlag('simulateFailure', on);
export const isKeyArgsBugOn = () => getFlag('keyArgsBug');
export const setKeyArgsBug = (on) => setFlag('keyArgsBug', on);
