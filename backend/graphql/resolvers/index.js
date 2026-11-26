// graphql/resolvers/index.js
// Resolvers: one function per field that produces that field's value.
// The shape of this object mirrors the schema: Query.hello -> resolvers.Query.hello
// (GraphQL.md §7.1). Every resolver receives four arguments (§7.2).

export const resolvers = {
  Query: {
    hello: (parent, args, context, info) => {
      // Learning aid: show what a resolver actually receives.
      // Remove this log once you've seen it a few times.
      console.log('[resolver Query.hello]', {
        parent, // undefined: Query is the root, nothing came "before" it
        args, // { name: 'world' } — validated, defaults already applied
        contextKeys: Object.keys(context), // [ 'requestId' ] — built per request in server.js
        fieldName: info.fieldName, // 'hello'
      });

      return `Hello, ${args.name}!`;
    },

    serverTime: () => new Date().toISOString(),
  },
};
