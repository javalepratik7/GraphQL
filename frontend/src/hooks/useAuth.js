// src/hooks/useAuth.js
// const { user, login, logout, initializing } = useAuth();
import { useContext } from 'react';
import { AuthContext } from '../context/authContext.js';

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth() must be used inside <AuthProvider>');
  return auth;
}
