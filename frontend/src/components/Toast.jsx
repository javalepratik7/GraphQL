// src/components/Toast.jsx
// Small notifications in the corner. ToastProvider also listens for "networkError"
// events from the ErrorLink (src/services/apolloClient.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ToastContext } from '../context/toastContext.js';
import { setAppEventHandler } from '../services/appEvents.js';

const DURATION_MS = 5000;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (message, kind = 'info') => {
      const id = nextId.current++;
      // Same message already on screen (e.g. 3 queries failing at once)? Don't stack it.
      setToasts((list) => (list.some((t) => t.message === message) ? list : [...list, { id, message, kind }]));
      setTimeout(() => dismiss(id), DURATION_MS);
    },
    [dismiss]
  );

  useEffect(
    () =>
      setAppEventHandler('networkError', (error) =>
        show(`Can't reach the server: ${error?.message ?? 'network error'}`, 'error')
      ),
    [show]
  );

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.kind}`}>
            <span>{t.message}</span>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
