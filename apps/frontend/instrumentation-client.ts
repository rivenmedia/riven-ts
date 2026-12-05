import { connectAfter } from "#components/providers/live-connection/connect-gate.ts";
import { configureLocale } from "#lib/utils/configure-luxon.ts";

configureLocale();

// `next.config.ts` inlines the server's `ENABLE_MOCKS`, so production builds drop this branch and the mocks with it
if (process.env.ENABLE_MOCKS === "true") {
  // Registered straight away, before React hydrates, so the first live connection waits for the worker to take over
  // `WebSocket`. Next.js requires this file synchronously, so awaiting here wouldn't hold hydration back.
  connectAfter(
    // oxlint-disable-next-line unicorn/prefer-top-level-await
    import("#mocks/browser.ts").then(async ({ startBrowserMocks }) => {
      await startBrowserMocks();
    }),
  );
}
