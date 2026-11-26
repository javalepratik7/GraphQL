// graphql/resolvers/scalarResolvers.js
// `scalar DateTime` in the SDL only declares the name. This connects it to the
// implementation (serialize / parseValue / parseLiteral).
import { DateTime } from '../scalars/dateTime.js';

export const scalarResolvers = {
  DateTime,
};
