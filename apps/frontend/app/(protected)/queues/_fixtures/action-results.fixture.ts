import type {
  JobBatchResult,
  QueueSummary,
} from "#app/_types/__generated__/graphql.ts";

/** Riven's outcome for a Retry or Remove, as the server action returns it. */
export const batchResult = (
  succeeded: readonly string[],
  failed: readonly { id: string; reason: string }[] = [],
) => ({
  data: {
    __typename: "JobBatchResult",
    succeeded: [...succeeded],
    failed: failed.map((failure) => ({
      __typename: "JobBatchFailure",
      ...failure,
    })),
  } satisfies JobBatchResult,
});

/** Riven's summary of a queue after it was paused or resumed, as the server action returns it. */
export const queueResult = (name: string, isPaused: boolean) => ({
  data: {
    __typename: "QueueSummary" as const,
    name,
    isPaused,
  } satisfies Partial<QueueSummary>,
});
