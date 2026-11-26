// utils/dbLogger.js
// Drizzle calls logger.logQuery(sql, params) for EVERY statement it sends to MySQL.
// Having one central logger means there is exactly one place that sees all SQL:
//  - today: print it when DB_LOG=true, so you can watch what each GraphQL query costs;
//  - step 5: count statements per request to prove DataLoader removed the N+1;
//  - later: slow-query warnings or metrics, without touching a single service.
// (Drizzle.md §5 uses `logger: true`; this is the same hook with our own class.)

export class DbLogger {
  constructor({ enabled }) {
    this.enabled = enabled;
  }

  logQuery(query, params) {
    if (!this.enabled) return;
    const shown = params.length ? `  -- params: ${JSON.stringify(params)}` : '';
    console.log(`\x1b[36m[sql]\x1b[0m ${query}${shown}`);
  }
}
