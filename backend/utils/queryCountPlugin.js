// utils/queryCountPlugin.js
// Apollo Server plugin: after each GraphQL request, print how many SQL statements
// it caused and how long it took:
//
//   [a1b2c3d4] GetFeed → 7 SQL queries, 15.2 ms
//
// Apollo calls a plugin's hooks at fixed points of the request lifecycle (§3):
//   requestDidStart       once per HTTP request, before parsing. Returns an object
//                         with the per-request hooks below (a closure per request).
//   didResolveOperation   after parse + validate, once Apollo knows WHICH operation
//                         runs: operationName and operation type are available here.
//   willSendResponse      last hook, the response is complete: every resolver and
//                         every SQL statement has finished. The right moment to count.
//
// The counter itself lives in the AsyncLocalStorage store (utils/requestStore.js),
// filled by the Drizzle logger. The count includes the user lookup (1 query) when
// an Authorization: Bearer token is sent, because that SQL is part of this request too.
import { getRequestStore } from './requestStore.js';

export const queryCountPlugin = {
  async requestDidStart({ request }) {
    // What the client asked for; replaced by the resolved name once known. (If the
    // document fails to parse/validate, didResolveOperation never runs.)
    let operationName = request.operationName ?? '(anonymous)';

    return {
      async didResolveOperation({ operationName: name, operation }) {
        operationName = name ?? `(anonymous ${operation.operation})`;
      },

      async willSendResponse({ errors }) {
        // Sandbox polls the schema every few seconds; don't spam the log.
        if (operationName === 'IntrospectionQuery') return;
        const store = getRequestStore();
        if (!store) return;
        const ms = (performance.now() - store.startedAt).toFixed(1);
        const status = errors?.length ? ` (${errors.length} error${errors.length > 1 ? 's' : ''})` : '';
        console.log(
          `\x1b[33m[${store.requestId.slice(0, 8)}]\x1b[0m ${operationName} → ${store.dbQueries} SQL queries, ${ms} ms${status}`
        );
      },
    };
  },
};
