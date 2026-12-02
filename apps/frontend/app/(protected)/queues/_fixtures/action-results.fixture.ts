/** Riven's outcome for a Retry or Remove, as the server action returns it. */
export const batchResult = (
  succeeded: readonly string[],
  failed: readonly { id: string; reason: string }[] = [],
) => ({
  data: {
    __typename: "JobBatchResult" as const,
    succeeded: [...succeeded],
    failed: failed.map((failure) => ({
      __typename: "JobBatchFailure" as const,
      ...failure,
    })),
  },
});

/** Riven's summary of a queue after it was paused or resumed, as the server action returns it. */
export const queueResult = (name: string, isPaused: boolean) => ({
  data: { __typename: "QueueSummary" as const, name, isPaused },
});
