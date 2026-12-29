import { queueMetadataRegistry } from "./queue-metadata-registry.ts";
import { queueRegistry } from "./queue-registry.ts";
import { workerRegistry } from "./worker-registry.ts";

import type { QueueMetadata } from "./queue-metadata-registry.ts";
import type { Queue, Worker } from "bullmq";

/**
 * Registers a queue (and optionally its worker) that was created outside `createQueue`,
 * such as a plugin data source's fetch queue, so that the job queue page lists it
 * and `removeJobTree` can cancel its active jobs.
 */
export function registerExternalQueue(
  queue: Queue,
  metadata: QueueMetadata,
  worker?: Worker,
) {
  queueRegistry.set(queue.name, queue);
  queueMetadataRegistry.set(queue.name, metadata);

  if (worker) {
    workerRegistry.set(worker.name, worker);
  }
}

/**
 * Removes a queue (and its worker, if registered) that `registerExternalQueue` registered,
 * so that the job queue page no longer lists it.
 */
export function unregisterExternalQueue(queueName: string) {
  queueRegistry.delete(queueName);
  queueMetadataRegistry.delete(queueName);
  workerRegistry.delete(queueName);
}
