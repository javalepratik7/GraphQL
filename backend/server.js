// server.js
// Entry point. Builds an Express app, mounts Apollo Server on /graphql,
// adds a plain REST /health route, and starts listening.
import http from 'node:http';

import express from 'express';
import cors from 'cors';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@as-integrations/express5';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { makeExecutableSchema } from '@graphql-tools/schema';

import { env } from './config/env.js';
import { typeDefs } from './graphql/typeDefs/index.js';
import { resolvers } from './graphql/resolvers/index.js';
import { addResolverLogging, operationLoggerPlugin } from './utils/resolverLogger.js';
import { pingDB, closeDB, describeDB, explainDbError } from './config/db.js';
import { services } from './services/index.js';
import { getUserFromRequest } from './middleware/auth.js';
import { authDirectiveTransformer } from './graphql/directives/authDirective.js';
import { requestStoreMiddleware, getRequestStore } from './utils/requestStore.js';
import { queryCountPlugin } from './utils/queryCountPlugin.js';
import { createLoaders } from './graphql/dataloaders/index.js';

// ---- Database first ----------------------------------------------------------
// Check MySQL BEFORE accepting requests. If the password is wrong or MySQL is down,
// exit now with one readable line instead of failing later inside every resolver.
try {
  await pingDB();
  console.log(`🐬 MySQL connected (Drizzle): ${describeDB()}`);
} catch (err) {
  console.error(`✘ Cannot start: ${explainDbError(err)}`);
  await closeDB().catch(() => {});
  process.exit(1);
}

const app = express();

// We create the HTTP server ourselves (instead of app.listen) so that:
//  1. Apollo's drain plugin can wait for in-flight requests on shutdown, and
//  2. a later step can attach a WebSocket server for subscriptions (§13).
const httpServer = http.createServer(app);

// Build the schema ourselves (SDL + resolvers → one executable GraphQLSchema)
// instead of letting Apollo do it. Later steps transform this schema object:
// custom directives like @auth (step 6) and subscriptions over WebSocket (step 9).
// It also merges our arrays of typeDefs and resolver maps.
let schema = makeExecutableSchema({ typeDefs, resolvers });

// @auth(requires: ROLE) in the SDL → wrap those fields' resolvers with a role check.
// mapSchema returns a NEW schema object, so this must happen after makeExecutableSchema
// and before anything else wraps resolvers (the logger below).
schema = authDirectiveTransformer(schema);

const logResolvers = env.LOG_RESOLVERS !== 'false';
if (logResolvers) {
  addResolverLogging(schema, { includeDefaults: env.LOG_RESOLVERS === 'all' });
}

const server = new ApolloServer({
  schema,
  plugins: [
    ApolloServerPluginDrainHttpServer({ httpServer }),
    queryCountPlugin, // "[a1b2c3d4] GetFeed → 7 SQL queries, 15 ms" after every operation
    ...(logResolvers ? [operationLoggerPlugin] : []),
  ],
  // Apollo installs its own SIGINT/SIGTERM handlers by default; they would
  // race with (and cut short) our shutdown() below, so we turn them off.
  stopOnTerminationSignals: false,
});

// Apollo must be started before its middleware can handle requests.
await server.start();

// ---- REST: health check (outside GraphQL) ---------------------------------
// Load balancers, Docker, Kubernetes and uptime monitors just want a cheap
// "are you alive?" answer. They speak plain HTTP GET and look at the status
// code; they don't know how to build a GraphQL query, and GraphQL returns 200
// even for many failures (§6.3). So health checks stay REST (§17.4, §17.5).
// cors() is here too because the React app (a different origin) calls it.
const corsMiddleware = cors({ origin: env.CORS_ORIGIN });

app.get('/health', corsMiddleware, async (_req, res) => {
  const db = await pingDB().then(
    () => 'up',
    () => 'down'
  );
  // 503 tells a load balancer "don't send traffic here" while the DB is down.
  res.status(db === 'up' ? 200 : 503).json({
    status: db === 'up' ? 'ok' : 'degraded',
    db,
    uptime: process.uptime(), // seconds since the process started
    timestamp: new Date().toISOString(),
  });
});

// ---- GraphQL ---------------------------------------------------------------
// Middleware order matters: request store, CORS, JSON body parsing, then Apollo.
app.use(
  '/graphql',
  requestStoreMiddleware, // AsyncLocalStorage: { requestId, dbQueries } for this request
  corsMiddleware, // = cors({ origin: env.CORS_ORIGIN })
  express.json(),
  expressMiddleware(server, {
    // Runs once PER REQUEST (§7.5). Whatever we return here is the `context`
    // argument every resolver in this request receives.
    context: async ({ req }) => {
      // AUTHENTICATION happens here, once per request (§10.1): "Authorization:
      // Bearer <jwt>" → verified → the user row, or null. Never throws: an invalid
      // or expired token just means "logged out" (middleware/auth.js explains why).
      const user = await getUserFromRequest(req);
      return {
        requestId: getRequestStore().requestId,
        // The logged-in user (row without passwordHash) or null. Every resolver,
        // the @auth directive and every service decide with THIS value.
        user,
        // NEW loaders for EVERY request, built for this user: their cache must not
        // outlive the request or leak to another user (§9.6).
        loaders: createLoaders(user),
        // Resolvers reach the data only through here: context.services.posts.list(...)
        services,
      };
    },
  })
);

await new Promise((resolve, reject) => {
  httpServer.once('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      err.message = `Port ${env.PORT} is already in use. Stop the other process or set PORT in backend/.env.`;
    }
    reject(err);
  });
  httpServer.listen({ port: env.PORT }, resolve);
});
console.log(`🚀 GraphQL ready at http://localhost:${env.PORT}/graphql`);
console.log(`❤️  Health at http://localhost:${env.PORT}/health`);

// ---- Graceful shutdown -----------------------------------------------------
// Ctrl+C sends SIGINT; Docker/Kubernetes send SIGTERM. server.stop() stops
// accepting new requests and (thanks to the drain plugin) waits for running
// ones to finish before we exit.
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received, shutting down gracefully...`);
  try {
    await server.stop(); // finish in-flight requests first (they may still need the DB)...
    await closeDB(); //      ...then close the MySQL pool
    console.log('Server stopped. Bye 👋');
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
