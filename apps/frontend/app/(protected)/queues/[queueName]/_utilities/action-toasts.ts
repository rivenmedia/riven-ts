import { toast } from "sonner";

import { batchResultToast } from "./action-copy.ts";

import type { BatchResult } from "./action-copy.ts";

/** Toasts the outcome of a Retry or Remove (D26). */
export function showBatchResult(
  action: "retry" | "remove",
  result: BatchResult,
) {
  const { kind, title, description } = batchResultToast(action, result);

  toast[kind](title, description === undefined ? {} : { description });
}

/** Toasts why an action couldn't run at all, e.g. Riven refused it or couldn't be reached. */
export function showActionError({
  error,
}: {
  error: { serverError?: string | undefined; thrownError?: Error | undefined };
}) {
  toast.error(
    error.serverError ?? error.thrownError?.message ?? "Something went wrong",
  );
}
