import { expect, it, onTestFinished, vi } from "vitest";

import { getWsClient, resetLiveConnection } from "./ws-client.ts";

/** graphql-ws waits 1000 ms plus 300 to 3000 ms of jitter before its first retry. With no jitter, that's 1300 ms. */
const firstRetryBackoffMs = 1300;

it("ignores the old client's abandoned connection attempt when reset during a retry", async () => {
  expect.hasAssertions();

  // Nothing listens on port 1, so every connection attempt fails
  vi.stubGlobal("location", new URL("http://127.0.0.1:1/"));
  vi.spyOn(Math, "random").mockReturnValue(0);

  const unhandledRejections: unknown[] = [];
  const onUnhandledRejection = (reason: unknown) => {
    unhandledRejections.push(reason);
  };

  process.on("unhandledRejection", onUnhandledRejection);

  onTestFinished(() => {
    process.off("unhandledRejection", onUnhandledRejection);
    vi.unstubAllGlobals();
  });

  const client = getWsClient();

  expect.assert(client);

  const firstAttemptClosed = new Promise((resolve) => {
    client.on("closed", resolve);
  });
  const subscription = client.iterate({ query: "subscription { ping }" });

  void subscription.next();
  await firstAttemptClosed;

  // The client is now waiting to retry. Reset it, then unsubscribe, as a story unmounting would
  resetLiveConnection();

  await subscription.return?.();

  // Once the backoff ends, graphql-ws abandons the attempt that `dispose()` waits for, as nothing is subscribed
  await new Promise((resolve) => {
    setTimeout(resolve, firstRetryBackoffMs + 200);
  });

  expect(unhandledRejections).toStrictEqual([]);
});
