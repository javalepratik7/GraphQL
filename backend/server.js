// server.js
// Entry point. Builds an Express app, mounts Apollo Server on /graphql,
// adds a plain REST /health route, and starts listening.
import http from 'node:http';
import { randomUUID } from 'node:crypto';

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

const app = express();

// We create the HTTP server ourselves (instead of app.listen) so that:
//  1. Apollo's drain plugin can wait for in-flight requests on shutdown, and
//  2. in step 9 we can attach a WebSocket server for subscriptions (§13).
const httpServer = http.createServer(app);

// Build the schema ourselves (SDL + resolvers → one executable GraphQLSchema)
// instead of letting Apollo do it. Later steps transform this schema object:
// custom directives like @auth (step 6) and subscriptions over WebSocket (step 9).
// It also merges our arrays of typeDefs and resolver maps.
const schema = makeExecutableSchema({ typeDefs, resolvers });

const logResolvers = env.LOG_RESOLVERS !== 'false';
if (logResolvers) {
  addResolverLogging(schema, { includeDefaults: env.LOG_RESOLVERS === 'all' });
}

const server = new ApolloServer({
  schema,
  plugins: [
    ApolloServerPluginDrainHttpServer({ httpServer }),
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

app.get('/health', corsMiddleware, (_req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(), // seconds since the process started
    timestamp: new Date().toISOString(),
  });
});

// ---- GraphQL ---------------------------------------------------------------
// Middleware order matters: CORS first, then JSON body parsing, then Apollo.
app.use(
  '/graphql',
  corsMiddleware, // = cors({ origin: env.CORS_ORIGIN })
  express.json(),
  expressMiddleware(server, {
    // Runs once PER REQUEST (§7.5). Whatever we return here is the `context`
    // argument every resolver in this request receives.
    context: async () => ({
      requestId: randomUUID(),
    }),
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
    await server.stop();
    console.log('Server stopped. Bye 👋');
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
