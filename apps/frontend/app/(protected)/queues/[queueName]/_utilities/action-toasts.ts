import { unstable_rethrow } from "next/navigation";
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

/**
 * Toasts why an action couldn't run at all, e.g. Riven refused it or couldn't be reached.
 *
 * Actions are wrapped in {@link catchThrownErrors}, so a thrown error arrives as a server error. Only a validation
 * error, which the pages never send, arrives without one.
 */
export function showActionError({
  error,
}: {
  error: { serverError?: string | undefined };
}) {
  toast.error(error.serverError ?? "Something went wrong");
}

/**
 * Turns an action that throws, e.g. when its request can't reach the server, into a `serverError` with the thrown
 * message. Next.js navigation errors still propagate.
 *
 * `useAction` rethrows such errors after reporting them, which leaves an unhandled rejection.
 */
export function catchThrownErrors<
  Input,
  // A safe action's result, whose server error branch holds only `serverError`
  Result extends { serverError?: string | undefined },
>(action: (input: Input) => Promise<Result>) {
  return async (input: Input): Promise<Result> => {
    try {
      return await action(input);
    } catch (error) {
      // Next.js navigation, such as `notFound()`, works by throwing
      unstable_rethrow(error);

      const serverError =
        error instanceof Error ? error.message : String(error);

      return { serverError } as Result;
    }
  };
}
