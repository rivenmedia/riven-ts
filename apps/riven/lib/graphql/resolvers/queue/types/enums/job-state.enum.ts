import { registerEnumType } from "type-graphql";

/**
 * The BullMQ job states shown on the job queue page, keyed by their GraphQL names.
 */
export const JobState = {
  WAITING: "waiting",
  PRIORITIZED: "prioritized",
  WAITING_CHILDREN: "waiting-children",
  ACTIVE: "active",
  DELAYED: "delayed",
  FAILED: "failed",
  COMPLETED: "completed",
  PAUSED: "paused",
} as const;

export type JobState = (typeof JobState)[keyof typeof JobState];

registerEnumType(JobState, {
  name: "JobState",
  description: "The state of a job in a queue.",
});
