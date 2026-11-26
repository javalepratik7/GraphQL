// utils/errorsAsData.js
// Bridges the two error styles (GraphQL.md §11.5). Services always THROW
// BAD_USER_INPUT with extensions.fieldErrors = { name: ['…'], … }. A mutation that
// returns `User | ValidationError` wraps its service call with this to turn that
// one kind of error into data:
//   { message, fieldErrors: [{ field: 'name', message: '…' }] }
// Every other error (UNAUTHENTICATED, NOT_FOUND, bugs) is rethrown unchanged.
export async function asValidationResult(fn) {
  try {
    return await fn();
  } catch (error) {
    if (error?.extensions?.code !== 'BAD_USER_INPUT') throw error;
    const fieldErrors = Object.entries(error.extensions.fieldErrors ?? {}).flatMap(
      ([field, messages]) => messages.map((message) => ({ field, message }))
    );
    return { message: error.message, fieldErrors };
  }
}
