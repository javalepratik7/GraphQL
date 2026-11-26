// utils/validate.js
// GraphQL types only check SHAPE: `title: String!` accepts "", "  ", "x", or 50 000
// characters. Business rules (length, allowed characters, max 5 tags) need real
// validation. Services call validate() with a zod schema before writing anything
// (GraphQL.md §11.6).
import { z } from 'zod';
import { badInput } from './errors.js';

/**
 * Returns the parsed (trimmed, lower-cased, deduplicated…) data, or throws
 * BAD_USER_INPUT with extensions.fieldErrors = { title: ['…'], tags: ['…'] }.
 */
export function validate(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;

  // zod 4: z.flattenError (zod 3 used error.flatten()). Nested paths such as
  // tags[2] are grouped under their first key: fieldErrors.tags.
  const { formErrors, fieldErrors } = z.flattenError(result.error);
  throw badInput(formErrors[0] ?? 'Invalid input', fieldErrors);
}
