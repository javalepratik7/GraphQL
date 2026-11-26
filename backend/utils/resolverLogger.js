// utils/resolverLogger.js
// Learning aid: prints one line every time a resolver runs, so you can watch the
// resolver chain walk the query tree (§7.4). Enabled with LOG_RESOLVERS in .env:
//
//   LOG_RESOLVERS=true   only the resolvers WE wrote        → Post.author [posts,0,author]
//   LOG_RESOLVERS=all    also the default resolvers         · Post.title [posts,0,title] (default)
//
// How: after the schema is built, every field of every object type has a `resolve`
// function, or none (which means "use the default resolver", §7.3). We wrap them.
import { defaultFieldResolver, isObjectType } from 'graphql';

// info.path is a linked list from the leaf back to the root:
//   { key: 'author', prev: { key: 0, prev: { key: 'posts', prev: undefined } } }
// We turn it into ['posts', 0, 'author'].
export function pathToArray(path) {
  const keys = [];
  for (let p = path; p; p = p.prev) keys.unshift(p.key);
  return keys;
}

export function addResolverLogging(schema, { includeDefaults = false } = {}) {
  for (const type of Object.values(schema.getTypeMap())) {
    // Skip scalars/enums/unions (no fields) and introspection types like __Schema.
    if (!isObjectType(type) || type.name.startsWith('__')) continue;

    for (const field of Object.values(type.getFields())) {
      const isDefault = !field.resolve;
      if (isDefault && !includeDefaults) continue;

      const original = field.resolve ?? defaultFieldResolver;
      field.resolve = (parent, args, context, info) => {
        const keys = pathToArray(info.path);
        // Indent by nesting depth (list indexes don't count as a level).
        const depth = keys.filter((k) => typeof k === 'string').length - 1;
        const marker = isDefault ? '·' : '→';
        console.log(
          `${'  '.repeat(depth)}${marker} ${type.name}.${field.name} [${keys.join(',')}]` +
            (isDefault ? ' (default)' : '')
        );
        return original(parent, args, context, info);
      };
    }
  }
  return schema;
}

// Apollo Server plugin: prints a header line before each operation's resolver log,
// so separate requests are easy to tell apart. Sandbox's automatic schema polling
// (the IntrospectionQuery) is skipped to keep the log quiet.
export const operationLoggerPlugin = {
  async requestDidStart() {
    return {
      async executionDidStart({ operationName, operation, contextValue }) {
        if (operationName === 'IntrospectionQuery') return;
        const name = operationName ?? '(anonymous)';
        console.log(`\n── ${operation.operation} ${name}  [request ${contextValue.requestId.slice(0, 8)}]`);
      },
    };
  },
};
