// src/services/tokenStorage.js
// Where the JWT lives in the browser: localStorage (notes/step06.md, "Token storage").
// Simple and survives reloads; the trade-off is that any XSS could read it. React
// escapes everything it renders, and we never use dangerouslySetInnerHTML.
// Wrapped in try/catch: storage can be disabled (private mode, strict settings).
const KEY = 'inkwell.token';

export function getToken() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function saveToken(token) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    /* the session then lasts only until reload */
  }
}

export function removeToken() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
}
