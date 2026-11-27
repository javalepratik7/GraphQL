// src/components/Avatar.jsx
// avatarUrl is nullable, and an external image can fail to load (offline, blocked
// host): in both cases show initials instead of an empty circle.
import { useState } from 'react';

export function Avatar({ user, size = 32 }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const style = { width: size, height: size, fontSize: size * 0.4 };

  if (user.avatarUrl && failedUrl !== user.avatarUrl) {
    return (
      <img
        className="avatar"
        src={user.avatarUrl}
        alt=""
        style={style}
        onError={() => setFailedUrl(user.avatarUrl)}
      />
    );
  }

  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className="avatar avatar--initials" style={style} aria-hidden="true">
      {initials}
    </span>
  );
}
