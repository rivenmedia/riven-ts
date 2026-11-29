export type QueueMetadata =
  | { kind: "flow" }
  | { kind: "sandboxed" }
  | { kind: "plugin"; pluginId: string }
  | { kind: "fetch"; pluginId: string };

/**
 * What runs each queue, recorded by the worker factories.
 *
 * The job queue page lists only the queues in this registry.
 */
export const queueMetadataRegistry = new Map<string, QueueMetadata>();
