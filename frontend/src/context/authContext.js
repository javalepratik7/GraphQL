// src/context/authContext.js
// The context object alone (no components), so AuthContext.jsx can export only
// components and keep Vite's fast refresh working.
import { createContext } from 'react';

export const AuthContext = createContext(null);
