export interface ConfirmCopy {
  title: string;
  description: string;
  confirmLabel: string;
}

/** "1 job" or "2 jobs". */
export function jobCountLabel(count: number) {
  return `${count.toString()} ${count === 1 ? "job" : "jobs"}`;
}

/** Up to three jobs are named; more are only counted. */
function describeJobs(jobIds: readonly string[]) {
  if (jobIds.length > 3) {
    return jobCountLabel(jobIds.length);
  }

  const names = jobIds.map((id) => `#${id}`);
  const last = names.at(-1);

  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${last ?? ""}`
    : (last ?? "");
}

export function removeConfirmCopy(
  jobIds: readonly string[],
  queueLabel: string,
): ConfirmCopy {
  const count = jobCountLabel(jobIds.length);

  return {
    title: `Remove ${count}?`,
    description: `This deletes ${describeJobs(jobIds)} and their child jobs from ${queueLabel}. Any of them that are running are stopped. Their media items stay in your library. You can't undo this.`,
    confirmLabel: `Remove ${count}`,
  };
}

export function cleanConfirmCopy(
  state: "completed" | "failed",
  count: number,
  queueLabel: string,
): ConfirmCopy {
  return {
    title: `Clean ${count.toString()} ${state} ${count === 1 ? "job" : "jobs"}?`,
    description: `This deletes every ${state} job in ${queueLabel}. You can't undo this.`,
    confirmLabel: `Clean ${jobCountLabel(count)}`,
  };
}

export function pauseConfirmCopy(queueLabel: string): ConfirmCopy {
  return {
    title: `Pause ${queueLabel}?`,
    description:
      "Jobs already running finish. New jobs wait here until you resume it. Flows waiting on this queue will stall until you resume it.",
    confirmLabel: "Pause queue",
  };
}

export interface BatchResult {
  succeeded: readonly string[];
  failed: readonly { id: string; reason: string }[];
}

export interface BatchToast {
  kind: "success" | "warning" | "error";
  title: string;
  description?: string;
}

const batchVerbs = {
  retry: { done: "Retried", failed: "Couldn't retry" },
  remove: { done: "Removed", failed: "Couldn't remove" },
} as const;

/** The toast for a Retry or Remove of several jobs, some of which Riven may have refused (D26). */
export function batchResultToast(
  action: "retry" | "remove",
  { succeeded, failed }: BatchResult,
): BatchToast {
  const verbs = batchVerbs[action];
  const [firstFailure] = failed;

  if (!firstFailure) {
    const title = `${verbs.done} ${jobCountLabel(succeeded.length)}`;

    return action === "retry"
      ? { kind: "success", title, description: "They're back in Waiting." }
      : { kind: "success", title };
  }

  const total = succeeded.length + failed.length;

  if (succeeded.length === 0) {
    return {
      kind: "error",
      title: `${verbs.failed} ${jobCountLabel(total)}`,
      description: firstFailure.reason,
    };
  }

  return {
    kind: "warning",
    title: `${verbs.done} ${succeeded.length.toString()} of ${jobCountLabel(total)}`,
    description: firstFailure.reason,
  };
}
