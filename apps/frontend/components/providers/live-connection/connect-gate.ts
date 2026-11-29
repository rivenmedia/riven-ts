import { logger } from "#lib/logger.ts";

/** How long the live connection waits for whatever holds it back, before it connects anyway. */
const readyTimeoutMs = 10_000;

const gate: { ready: Promise<unknown> } = { ready: Promise.resolve() };

/**
 * Holds the browser's live connection back until `ready` settles, or for 10 s at most.
 *
 * The browser's mock worker only takes over `WebSocket` once it has started, so a socket opened before then would
 * reach Riven. `instrumentation-client.ts` calls this before React hydrates, so it's in place before the first socket.
 * The time limit stops a worker that never starts from holding back every socket, and the client's `dispose()`, for
 * good.
 */
export function connectAfter(ready: Promise<unknown>) {
  const timedOut = Promise.withResolvers<undefined>();
  const timeout = setTimeout(() => {
    logger.warn(
      "The mock service worker didn't start within 10 s, so the live updates go to Riven",
    );

    timedOut.resolve(undefined);
  }, readyTimeoutMs);

  gate.ready = Promise.race([
    // If whatever held the connection back fails, it connects anyway
    ready.catch(() => undefined),
    timedOut.promise,
  ]).finally(() => {
    clearTimeout(timeout);
  });
}

/** Settles once the browser can open a WebSocket. It never rejects. */
export async function whenReadyToConnect() {
  await gate.ready;
}
