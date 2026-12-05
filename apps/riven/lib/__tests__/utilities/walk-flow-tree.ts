import type { FlowChildJob, FlowJob } from "bullmq";

/**
 * Yields every descendant of a flow-tree node, depth first.
 */
export function* walkFlowChildren(
  node: FlowJob | FlowChildJob,
): Generator<FlowChildJob> {
  for (const child of node.children ?? []) {
    yield child;
    yield* walkFlowChildren(child);
  }
}

/**
 * Yields a flow-tree node and every one of its descendants, depth first.
 */
export function* walkFlowTree(
  node: FlowJob | FlowChildJob,
): Generator<FlowJob | FlowChildJob> {
  yield node;
  yield* walkFlowChildren(node);
}
