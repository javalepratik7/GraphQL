// graphql/directives/authDirective.js
// `directive @auth(requires: Role = READER) on FIELD_DEFINITION` (GraphQL.md §10.4)
//
//   createPost(...): Post!  @auth(requires: AUTHOR)
//
// The directive itself does nothing: it's just metadata in the schema. This
// transformer runs ONCE at startup (server.js): it walks every field of every object
// type with mapSchema, finds the ones marked @auth (getDirective), and wraps their
// resolver with a check that runs before the real resolver on every call:
//   not logged in               → UNAUTHENTICATED
//   role ranks below `requires` → FORBIDDEN   (READER < AUTHOR < ADMIN)
//
// What a directive can know: WHO is calling (context.user). What it can't know:
// WHICH ROW they're touching. "Only the author may edit THIS post" needs the loaded
// post, so ownership stays in the services (services/postService.js).
import { mapSchema, getDirective, MapperKind } from '@graphql-tools/utils';
import { defaultFieldResolver } from 'graphql';
import { requireRole } from '../../utils/authz.js';

export const authDirectiveTypeDefs = `#graphql
  """
  Only logged-in users whose role ranks at least \`requires\` may resolve this field
  (READER < AUTHOR < ADMIN). Not logged in → UNAUTHENTICATED; role too low → FORBIDDEN.
  Row-level rules (e.g. "only your own posts") are checked by the services.
  """
  directive @auth(requires: Role = READER) on FIELD_DEFINITION
`;

export function authDirectiveTransformer(schema, directiveName = 'auth') {
  return mapSchema(schema, {
    [MapperKind.OBJECT_FIELD]: (fieldConfig) => {
      const directive = getDirective(schema, fieldConfig, directiveName)?.[0];
      if (!directive) return fieldConfig; // unmarked fields are untouched

      const { requires } = directive; // the default READER is already applied
      const { resolve = defaultFieldResolver } = fieldConfig;
      return {
        ...fieldConfig,
        resolve(parent, args, context, info) {
          requireRole(context, requires); // throws UNAUTHENTICATED / FORBIDDEN
          return resolve(parent, args, context, info);
        },
      };
    },
  });
}
