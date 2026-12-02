import { createUnionType } from "type-graphql";

import { JobSnapshot } from "./job-snapshot.type.ts";
import { QueueBackendUnavailable } from "./queue-backend-unavailable.type.ts";
import { QueueJobsSnapshot } from "./queue-jobs-snapshot.type.ts";
import { QueuesSnapshot } from "./queues-snapshot.type.ts";

import type { ClassType } from "type-graphql";

/** Tells a snapshot from the notice that Redis can't be read. */
const resolveLiveResult =
  (snapshot: ClassType) =>
  (value: object): ClassType =>
    "reason" in value ? QueueBackendUnavailable : snapshot;

export const QueuesLiveResult = createUnionType({
  name: "QueuesLiveResult",
  types: () => [QueuesSnapshot, QueueBackendUnavailable] as const,
  resolveType: resolveLiveResult(QueuesSnapshot),
});

export const QueueJobsLiveResult = createUnionType({
  name: "QueueJobsLiveResult",
  types: () => [QueueJobsSnapshot, QueueBackendUnavailable] as const,
  resolveType: resolveLiveResult(QueueJobsSnapshot),
});

export const JobLiveResult = createUnionType({
  name: "JobLiveResult",
  types: () => [JobSnapshot, QueueBackendUnavailable] as const,
  resolveType: resolveLiveResult(JobSnapshot),
});
