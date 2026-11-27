// src/services/appEvents.js
// A tiny bridge from the Apollo link chain (plain module code, created once, outside
// React) to React code that can navigate and show toasts. React components register
// handlers on mount (AuthProvider, ToastProvider); the ErrorLink calls them.
const handlers = {
  unauthenticated: null, // () => void   log out + go to /login
  networkError: null, //    (error) => void   show a toast
};

export function setAppEventHandler(name, fn) {
  handlers[name] = fn;
  return () => {
    if (handlers[name] === fn) handlers[name] = null;
  };
}

export function emitAppEvent(name, payload) {
  handlers[name]?.(payload);
}
