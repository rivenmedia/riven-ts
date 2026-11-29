import { queueMetadataRegistry } from "./queue-metadata-registry.ts";
import { queueRegistry } from "./queue-registry.ts";

import type { QueueMetadata } from "./queue-metadata-registry.ts";
import type { Queue } from "bullmq";

/**
 * Registers a queue that was created outside `createQueue`, such as a plugin data
 * source's fetch queue, so that the job queue page lists it.
 */
export function registerExternalQueue(queue: Queue, metadata: QueueMetadata) {
  queueRegistry.set(queue.name, queue);
  queueMetadataRegistry.set(queue.name, metadata);
}

/**
 * Removes a queue that `registerExternalQueue` registered, so that the job queue page
 * no longer lists it.
 */
export function unregisterExternalQueue(queueName: string) {
  queueRegistry.delete(queueName);
  queueMetadataRegistry.delete(queueName);
}
