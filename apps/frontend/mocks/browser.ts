import { setupWorker } from "msw/browser";

import { logger } from "#lib/logger.ts";

import { browserHandlers } from "./handlers.ts";

import type { SetupWorker } from "msw/browser";

/**
 * Starts the browser's mock worker, which also mocks the live subscriptions. Anything it doesn't mock goes through.
 *
 * If the worker can't be set up or started, it logs why rather than rejecting, so the live connection still goes
 * ahead.
 */
export async function startBrowserMocks(
  createWorker: () => Pick<SetupWorker, "start"> = () =>
    setupWorker(...browserHandlers),
) {
  try {
    await createWorker().start({ onUnhandledFrame: "bypass", quiet: true });
  } catch (error) {
    logger.error(
      "The mock service worker didn't start, so the live updates go to Riven",
      error,
    );
  }
}
