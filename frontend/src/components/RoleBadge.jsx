// src/components/RoleBadge.jsx
export function RoleBadge({ role }) {
  if (!role) return null;
  return <span className={`badge badge--${role.toLowerCase()}`}>{role}</span>;
}
