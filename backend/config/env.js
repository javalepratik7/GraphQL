// config/env.js
// Reads settings from the .env file ONCE, checks them, and exports a frozen
// object. Every other file imports `env` from here instead of touching
// process.env directly, so all configuration lives in one place.
import dotenv from 'dotenv';

// quiet: true stops dotenv from printing its own banner on every start.
dotenv.config({ quiet: true });

// Variables the app cannot run without (GraphQL.md §17.5).
const REQUIRED = ['DATABASE_URL', 'JWT_SECRET'];

const missing = REQUIRED.filter((key) => !process.env[key]);
if (missing.length > 0) {
  // Fail fast at startup with a clear message, instead of crashing later
  // inside some resolver with a confusing "undefined" error.
  throw new Error(
    `Missing required environment variable(s): ${missing.join(', ')}. ` +
      'Copy backend/.env.example to backend/.env and fill them in.'
  );
}

// A short secret can be brute-forced offline from any token an attacker sees
// (HS256 = HMAC-SHA256). 32+ random bytes is the usual minimum.
if (process.env.JWT_SECRET.length < 32) {
  throw new Error(
    'JWT_SECRET is too short (need 32+ characters). Generate one with:\n' +
      '  node -e "console.log(require(\'node:crypto\').randomBytes(48).toString(\'base64url\'))"'
  );
}

export const env = Object.freeze({
  PORT: Number(process.env.PORT) || 4000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  // 'false' (default) | 'true' (our resolvers) | 'all' (also default resolvers)
  LOG_RESOLVERS: ['true', 'all'].includes(process.env.LOG_RESOLVERS)
    ? process.env.LOG_RESOLVERS
    : 'false',
  // mysql://user:password@host:port/database
  DATABASE_URL: process.env.DATABASE_URL,
  // Print every SQL statement Drizzle sends (see config/db.js).
  DB_LOG: process.env.DB_LOG === 'true',
  // Signs and verifies login tokens. Anyone who knows it can mint tokens for ANY user.
  JWT_SECRET: process.env.JWT_SECRET,
  // How long a token stays valid: '7d', '12h', '15m' (jsonwebtoken's ms format).
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  // Print why a token was rejected ("[auth] token rejected: jwt expired").
  AUTH_DEBUG: process.env.AUTH_DEBUG !== 'false',
});
