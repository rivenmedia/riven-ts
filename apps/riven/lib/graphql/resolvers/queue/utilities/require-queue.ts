import { GraphQLError } from "graphql";

import { findQueue } from "./load-queue-views.ts";

/** A queue that has metadata, or a `NOT_FOUND` error for an unknown queue. */
export function requireQueue(name: string) {
  const queue = findQueue(name);

  if (!queue) {
    throw new GraphQLError(`Unknown queue "${name}"`, {
      extensions: { code: "NOT_FOUND" },
    });
  }

  return queue;
}
