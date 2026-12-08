import { registerEnumType } from "type-graphql";

export const JobDelayReason = {
  RETRY_BACKOFF: "retry-backoff",
  SCHEDULED: "scheduled",
} as const;

export type JobDelayReason =
  (typeof JobDelayReason)[keyof typeof JobDelayReason];

registerEnumType(JobDelayReason, {
  name: "JobDelayReason",
  description: "Why a delayed job is waiting to run.",
});
