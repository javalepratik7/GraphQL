// src/components/DevPanel.jsx: DEV ONLY (not rendered in production builds).
// "Simulate failure": every mutation fails after 800 ms (src/services/apolloClient.js),
// to watch optimistic updates roll back.
// "keyArgs bug" (step 9): the feed's cache policy forgets the filter, so different
// tags/searches overwrite each other's cached list. Reloads, because type policies are
// fixed when the cache is created.
import { useState } from 'react';
import { isFailureSimulated, setFailureSimulated, isKeyArgsBugOn, setKeyArgsBug } from '../services/devFlags.js';

export function DevPanel() {
  const [failing, setFailing] = useState(isFailureSimulated);
  const keyArgsBug = isKeyArgsBugOn();
  if (!import.meta.env.DEV) return null;
  return (
    <div className={`dev-panel${failing || keyArgsBug ? ' dev-panel--on' : ''}`}>
      <label>
        <input
          type="checkbox"
          checked={failing}
          onChange={(e) => {
            setFailureSimulated(e.target.checked);
            setFailing(e.target.checked);
          }}
        />
        Simulate failure (dev)
      </label>
      <label title="Query.posts: relayStylePagination(['orderBy']) instead of (['filter', 'orderBy'])">
        <input
          type="checkbox"
          checked={keyArgsBug}
          onChange={(e) => {
            setKeyArgsBug(e.target.checked);
            window.location.reload();
          }}
        />
        keyArgs bug: forget filter (dev)
      </label>
    </div>
  );
}
