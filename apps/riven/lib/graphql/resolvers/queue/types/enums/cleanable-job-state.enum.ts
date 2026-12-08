import { registerEnumType } from "type-graphql";

/**
 * The job states that can be cleaned from a queue, keyed by their GraphQL names.
 */
export const CleanableJobState = {
  COMPLETED: "completed",
  FAILED: "failed",
} as const;

export type CleanableJobState =
  (typeof CleanableJobState)[keyof typeof CleanableJobState];

registerEnumType(CleanableJobState, {
  name: "CleanableJobState",
  description: "A job state that can be cleaned from a queue.",
});
