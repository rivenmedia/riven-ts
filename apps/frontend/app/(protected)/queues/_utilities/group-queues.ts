import { sumJobCounts } from "./job-counts.ts";

import type {
  FetchQueueSummary,
  FlowQueueSummary,
  JobCounts,
  PluginQueueSummary,
  QueueSummary,
  SandboxedQueueSummary,
} from "../_types/job-queue.ts";

type PluginGroupQueue = PluginQueueSummary | FetchQueueSummary;

export interface PluginQueueGroup {
  plugin: { id: string; displayName: string };
  /** The plugin's hook queues, then its data sources' fetch queues. */
  queues: readonly PluginGroupQueue[];
  counts: JobCounts;
}

export interface QueueSections {
  flows: readonly FlowQueueSummary[];
  sandboxed: readonly SandboxedQueueSummary[];
  plugins: readonly PluginQueueGroup[];
}

const kindOrder = (queue: PluginGroupQueue) => (queue.kind === "fetch" ? 1 : 0);

/**
 * Splits queues into the overview's three sections. Flows and sandboxed queues
 * keep their input order; plugin and fetch queues are grouped per plugin, with
 * groups sorted by display name. Within a group the hook queues come first, then
 * the fetch queues, each sorted by name.
 */
export function groupQueues(queues: readonly QueueSummary[]): QueueSections {
  const flows: FlowQueueSummary[] = [];
  const sandboxed: SandboxedQueueSummary[] = [];
  const byPlugin = new Map<string, PluginGroupQueue[]>();

  for (const queue of queues) {
    if (queue.kind === "flow") {
      flows.push(queue);
    } else if (queue.kind === "sandboxed") {
      sandboxed.push(queue);
    } else {
      const group = byPlugin.get(queue.plugin.id) ?? [];

      group.push(queue);
      byPlugin.set(queue.plugin.id, group);
    }
  }

  const plugins = [...byPlugin.values()]
    .map((group) => {
      const sorted = group.toSorted(
        (left, right) =>
          kindOrder(left) - kindOrder(right) ||
          left.name.localeCompare(right.name),
      );

      return {
        plugin: sorted[0]?.plugin ?? { id: "", displayName: "" },
        queues: sorted,
        counts: sumJobCounts(sorted.map((queue) => queue.counts)),
      };
    })
    .toSorted((left, right) =>
      left.plugin.displayName.localeCompare(right.plugin.displayName),
    );

  return { flows, sandboxed, plugins };
}
