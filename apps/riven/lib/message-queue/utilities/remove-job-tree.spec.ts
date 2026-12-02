import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { ProcessMediaItemFlow } from "#message-queue/flows/process-media-item/process-media-item.schema.ts";
import { flow } from "#message-queue/flows/producer.ts";
import { RequestStreamLinkFlow } from "#message-queue/flows/request-stream-link/request-stream-link.schema.ts";

import { createQueue } from "./create-queue.ts";
import { removeJobTree } from "./remove-job-tree.ts";

const it = baseIt;

it("removes a flow whose child is active", async ({ createFlowWorker }) => {
  const childStarted = Promise.withResolvers<undefined>();

  const { queue: childQueue } = createFlowWorker(
    RequestStreamLinkFlow,
    ({ signal }: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        childStarted.resolve(undefined);

        signal?.addEventListener("abort", () => {
          reject(new Error("aborted"));
        });
      }),
  );

  const parentQueue = createQueue("process-media-item");

  const { job: parent, children } = await flow.add({
    name: "parent",
    queueName: "process-media-item",
    data: {},
    children: [{ name: "child", queueName: "request-stream-link", data: {} }],
  });

  const child = children?.[0]?.job;

  expect.assert(parent.id);
  expect.assert(child?.id);

  await childStarted.promise;
  await vi.waitFor(async () => {
    await expect(child.getState()).resolves.toBe("active");
  });

  await expect(removeJobTree("process-media-item", parent.id)).resolves.toBe(
    true,
  );

  await expect(parentQueue.getJob(parent.id)).resolves.toBeUndefined();
  await expect(childQueue.getJob(child.id)).resolves.toBeUndefined();
});

it("returns false for an unknown job", async () => {
  const queue = createQueue(ProcessMediaItemFlow.shape.name.value);

  await expect(removeJobTree(queue.name, "nope")).resolves.toBe(false);
});
