import assert from "node:assert";

import { LivePollers } from "./live-poller.ts";

import type { RivenSettings } from "#riven-settings.schema.ts";

/**
 * The bootstrap settings, imported by the first live subscription rather than with this
 * module, as the schema generation script runs without them.
 */
let bootstrapSettings:
  | Pick<RivenSettings, "queueLivePollIntervalSeconds">
  | undefined = undefined;

/** The live pollers of the queue pages. */
const queueLivePollers = new LivePollers({
  intervalMs: () => {
    assert.ok(bootstrapSettings, "The settings have not been loaded");

    return bootstrapSettings.queueLivePollIntervalSeconds * 1000;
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
  if (!bootstrapSettings) {
    const { settings } = await import("#utilities/settings.ts");

    bootstrapSettings = settings;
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
