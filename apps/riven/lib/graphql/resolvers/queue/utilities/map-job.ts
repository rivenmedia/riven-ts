import { DateTime } from "luxon";

import { contextOf } from "#message-queue/utilities/job-context.ts";

import type { JobState } from "../types/enums/job-state.enum.ts";
import type { JobJson } from "../types/job-json.type.ts";
import type { QueueJob } from "../types/queue-job.type.ts";
import type { Job } from "bullmq";

const JSON_BYTE_LIMIT = 102_400;

const toDate = (millis: number) => DateTime.fromMillis(millis).toJSDate();

const toOptionalDate = (millis: number | undefined) =>
  millis === undefined ? undefined : toDate(millis);

/**
 * The parent of a job in a flow, with its queue name taken from its queue key.
 */
export const parentOf = ({ parent }: Job) =>
  parent?.id === undefined
    ? undefined
    : {
        id: parent.id,
        queueName: parent.queueKey.slice(parent.queueKey.indexOf(":") + 1),
      };

const delayReasonOf = (job: Job) =>
  job.attemptsMade > 0 ? "retry-backoff" : "scheduled";

/**
 * Maps a BullMQ job to the fields of a queue job that need no I/O.
 *
 * The loaders add `mediaItem` and `children`.
 *
 * @param options.delayedUntil When a delayed job runs, from its delayed set score.
 * BullMQ starts a retry's backoff when the attempt fails, but keeps `timestamp` as the
 * time the job was added, so `timestamp + delay` is only right for a scheduled job.
 */
export function mapJob(
  job: Job,
  state: JobState,
  { delayedUntil }: { delayedUntil?: number | undefined } = {},
) {
  const { opts, progress } = job;
  const isDelayed = state === "delayed";

  return {
    id: String(job.id),
    name: job.name,
    queueName: job.queueName,
    state,
    mediaItemId: contextOf(job).mediaItemId,
    attemptsMade: job.attemptsMade,
    // BullMQ defaults attempts to 0, which still runs the job once.
    maxAttempts: Math.max(opts.attempts ?? 1, 1),
    createdAt: toDate(job.timestamp),
    processedAt: toOptionalDate(job.processedOn),
    finishedAt: toOptionalDate(job.finishedOn),
    runAt: isDelayed
      ? toDate(delayedUntil ?? job.timestamp + job.delay)
      : undefined,
    delayReason: isDelayed ? delayReasonOf(job) : undefined,
    progress:
      typeof progress === "number" && progress > 0 ? progress : undefined,
    failedReason:
      state === "failed" && job.failedReason ? job.failedReason : undefined,
    parent: parentOf(job),
    failureIgnoredByParent:
      state === "failed" &&
      [
        opts.ignoreDependencyOnFailure,
        opts.continueParentOnFailure,
        opts.removeDependencyOnFailure,
      ].some(Boolean),
  } satisfies Omit<QueueJob, "mediaItem" | "children"> &
    Record<string, unknown>;
}

/**
 * Formats a JSON value with two-space indentation, capped at 100 KB of UTF-8.
 */
export function toJobJson(value: unknown): JobJson {
  const text = JSON.stringify(value ?? null, null, 2);
  const bytes = Buffer.from(text, "utf8");

  if (bytes.length <= JSON_BYTE_LIMIT) {
    return { text, truncated: false };
  }

  let end = JSON_BYTE_LIMIT;

  // Step back over continuation bytes so the cut never splits a character.
  while (end > 0 && (bytes[end] ?? 0) >= 0x80 && (bytes[end] ?? 0) < 0xc0) {
    end -= 1;
  }

  return { text: bytes.subarray(0, end).toString("utf8"), truncated: true };
}
