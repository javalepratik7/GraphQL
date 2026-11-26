// graphql/scalars/dateTime.js
// A custom scalar teaches GraphQL how to move a JS Date across the wire (§4.9).
// JSON has no date type, so on the wire a DateTime is an ISO-8601 string.
//
//   serialize     server value  ──► JSON for the client   (runs for every DateTime in a RESPONSE)
//   parseValue    JSON variable ──► server value          (runs when a client sends it as a $variable)
//   parseLiteral  inline literal in the query text ──► server value
//                                                         (runs when written directly: createdAfter: "2026-…")
import { GraphQLScalarType, GraphQLError, Kind } from 'graphql';

function toValidDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export const DateTime = new GraphQLScalarType({
  name: 'DateTime',
  description: 'ISO-8601 date-time string, always UTC.',

  // Outgoing. Our data stores Date objects (like a DB driver would return);
  // the client receives "2026-10-01T09:00:00.000Z".
  serialize(value) {
    const date = toValidDate(value);
    if (!date) throw new GraphQLError(`DateTime cannot represent an invalid date: ${value}`);
    return date.toISOString();
  },

  // Incoming via variables: { "after": "2026-10-01T00:00:00Z" }.
  // The resolver receives a real Date in args, never a string.
  parseValue(value) {
    const date = typeof value === 'string' ? toValidDate(value) : null;
    if (!date) {
      throw new GraphQLError(`DateTime must be an ISO-8601 string, got: ${JSON.stringify(value)}`);
    }
    return date;
  },

  // Incoming inline in the query text: posts(createdAfter: "2026-10-01T00:00:00Z").
  // We get an AST node, not a plain value, so we check its kind first.
  parseLiteral(ast) {
    const date = ast.kind === Kind.STRING ? toValidDate(ast.value) : null;
    if (!date) {
      throw new GraphQLError('DateTime must be an ISO-8601 string, e.g. "2026-10-01T00:00:00Z"', {
        nodes: [ast],
      });
    }
    return date;
  },
});
