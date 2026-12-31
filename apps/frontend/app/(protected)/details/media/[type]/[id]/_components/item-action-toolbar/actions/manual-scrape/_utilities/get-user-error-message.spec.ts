import { CombinedGraphQLErrors } from "@apollo/client";
import { expect, it } from "vitest";

import { getUserErrorMessage } from "./get-user-error-message.ts";

it.for([
  "BAD_USER_INPUT",
  "MANUAL_SCRAPE_EXPIRED",
  "MANUAL_SCRAPE_TIMEOUT",
  "STREAM_UNAVAILABLE",
] as const)("returns Riven's message for a %s error", (code) => {
  const error = new CombinedGraphQLErrors({
    errors: [{ message: "Scrape again", extensions: { code } }],
  });

  expect(getUserErrorMessage(error)).toBe("Scrape again");
});

it("returns null for a GraphQL error the user can't act on", () => {
  const error = new CombinedGraphQLErrors({
    errors: [
      {
        message: "Unexpected error",
        extensions: { code: "INTERNAL_SERVER_ERROR" },
      },
    ],
  });

  expect(getUserErrorMessage(error)).toBeNull();
});

it("returns null for an error that isn't a GraphQL error", () => {
  expect(getUserErrorMessage(new Error("Network error"))).toBeNull();
});
