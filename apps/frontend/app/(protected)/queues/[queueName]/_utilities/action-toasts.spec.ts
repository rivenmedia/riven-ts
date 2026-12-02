import { notFound } from "next/navigation";
import { expect, it } from "vitest";

import { catchThrownErrors } from "./action-toasts.ts";

it("returns a thrown error as a server error with its message", async () => {
  const action = catchThrownErrors(
    async (_input: { queueName: string }): Promise<{ serverError?: string }> =>
      Promise.reject(new Error("Riven can't be reached")),
  );

  await expect(action({ queueName: "scrape-item" })).resolves.toStrictEqual({
    serverError: "Riven can't be reached",
  });
});

it("passes a result through", async () => {
  const action = catchThrownErrors(
    async (_input: { queueName: string }): Promise<{ serverError?: string }> =>
      Promise.resolve({ serverError: "Denied" }),
  );

  await expect(action({ queueName: "scrape-item" })).resolves.toStrictEqual({
    serverError: "Denied",
  });
});

it("lets Next.js navigation errors through", async () => {
  const action = catchThrownErrors(
    (_input: { queueName: string }): Promise<{ serverError?: string }> => {
      notFound();
    },
  );

  await expect(action({ queueName: "scrape-item" })).rejects.toThrow(
    "NEXT_HTTP_ERROR_FALLBACK",
  );
});
