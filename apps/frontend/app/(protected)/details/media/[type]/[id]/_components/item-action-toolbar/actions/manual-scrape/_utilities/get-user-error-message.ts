import { CombinedGraphQLErrors } from "@apollo/client";

/**
 * The error codes Riven gives to manual scrape errors that the user can act on, with a message written for them.
 */
const userErrorCodes = new Set([
  "BAD_USER_INPUT",
  "MANUAL_SCRAPE_EXPIRED",
  "MANUAL_SCRAPE_TIMEOUT",
  "STREAM_UNAVAILABLE",
]);

/**
 * @returns Riven's message for an error the user can act on, or `null` for any other error
 */
export function getUserErrorMessage(error: unknown) {
  if (!CombinedGraphQLErrors.is(error)) {
    return null;
  }

  const userError = error.errors.find(({ extensions }) =>
    userErrorCodes.has(String(extensions?.["code"])),
  );

  return userError?.message ?? null;
}
