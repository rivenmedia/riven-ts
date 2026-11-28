import assert from "node:assert";

import { LivePollers } from "./live-poller.ts";

import type { RivenSettings } from "#riven-settings.schema.ts";
import type { logger } from "#utilities/logger/logger.ts";

/**
 * The bootstrap settings and the logger, imported by the first live subscription rather
 * than with this module, as the schema generation script runs without the settings.
 */
let bootstrapSettings:
  | Pick<RivenSettings, "queueLivePollIntervalSeconds">
  | undefined = undefined;
let rivenLogger: Pick<typeof logger, "warn"> | undefined = undefined;

/** The live pollers of the queue pages. */
const queueLivePollers = new LivePollers({
  intervalMs: () => {
    assert.ok(bootstrapSettings, "The settings have not been loaded");

    return bootstrapSettings.queueLivePollIntervalSeconds * 1000;
  },
  onUnavailable: (key, error) => {
    rivenLogger?.warn(`A live queue view can't be read: ${key}`, {
      err: error,
    });
  },
});

/**
 * Subscribes to a view of the queue pages, once the settings have been loaded.
 *
 * @see LivePollers.subscribe
 */
export async function subscribeToQueueView<T>(
  key: string,
  queueName: string | null,
  load: () => Promise<T>,
) {
  if (!bootstrapSettings || !rivenLogger) {
    const [{ settings }, logging] = await Promise.all([
      import("#utilities/settings.ts"),
      import("#utilities/logger/logger.ts"),
    ]);

    bootstrapSettings = settings;
    rivenLogger = logging.logger;
  }

  return queueLivePollers.subscribe(key, queueName, load);
}

/**
 * Tells the live queue pages that a queue has changed, so that they refresh now.
 *
 * @param queueName The name of the queue that changed
 */
export function notifyQueueChanged(queueName: string) {
  queueLivePollers.poke(queueName);
}
