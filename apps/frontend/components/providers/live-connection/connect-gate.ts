const gate: { ready: Promise<unknown> } = { ready: Promise.resolve() };

/**
 * Holds the browser's live connection back until `ready` settles.
 *
 * The browser's mock worker only takes over `WebSocket` once it has started, so a socket opened before then would
 * reach Riven. `instrumentation-client.ts` calls this before React hydrates, so it's in place before the first socket.
 */
export function connectAfter(ready: Promise<unknown>) {
  // If whatever held the connection back fails, it connects anyway
  gate.ready = ready.catch(() => undefined);
}

/** Settles once the browser can open a WebSocket. It never rejects. */
export async function whenReadyToConnect() {
  await gate.ready;
}
