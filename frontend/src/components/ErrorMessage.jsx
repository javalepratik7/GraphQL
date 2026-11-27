// src/components/ErrorMessage.jsx
// Shows error.message and, for GraphQL errors, extensions.code (UNAUTHENTICATED,
// NOT_FOUND, BAD_USER_INPUT…). Network errors show as NETWORK_ERROR.
import { describeError } from '../services/describeError.js';

export function ErrorMessage({ error, title = 'Something went wrong' }) {
  if (!error) return null;
  const { message, code } = describeError(error);
  return (
    <div className="error" role="alert">
      <strong>{title}</strong>
      <p>
        {message}
        {code && <code className="error__code">{code}</code>}
      </p>
    </div>
  );
}
