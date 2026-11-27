// src/components/DevPanel.jsx: DEV ONLY (not rendered in production builds).
// "Simulate failure": every mutation fails after 800 ms (src/services/apolloClient.js),
// to watch optimistic updates roll back.
import { useState } from 'react';
import { isFailureSimulated, setFailureSimulated } from '../services/devFlags.js';

export function DevPanel() {
  const [on, setOn] = useState(isFailureSimulated);
  if (!import.meta.env.DEV) return null;
  return (
    <label className={`dev-panel${on ? ' dev-panel--on' : ''}`}>
      <input
        type="checkbox"
        checked={on}
        onChange={(e) => {
          setFailureSimulated(e.target.checked);
          setOn(e.target.checked);
        }}
      />
      Simulate failure (dev)
    </label>
  );
}
