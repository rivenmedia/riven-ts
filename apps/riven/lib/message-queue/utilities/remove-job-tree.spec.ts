import { setTimeout } from "node:timers/promises";
import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { ProcessMediaItemFlow } from "#message-queue/flows/process-media-item/process-media-item.schema.ts";
import { DownloadItemFlow } from "#message-queue/flows/process-media-item/steps/download/download-item.schema.ts";
import { FindValidTorrentFlow } from "#message-queue/flows/process-media-item/steps/download/steps/find-valid-torrent/find-valid-torrent.schema.ts";
import { flow } from "#message-queue/flows/producer.ts";
import { RequestStreamLinkFlow } from "#message-queue/flows/request-stream-link/request-stream-link.schema.ts";

import { createJobParentConfig } from "./create-job-parent-config.ts";
import { createQueue } from "./create-queue.ts";
import { removeJobTree } from "./remove-job-tree.ts";

import type { Job, Processor } from "bullmq";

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

it("waits for a running grandchild without waking up its parents", async ({
  createFlowWorker,
}) => {
  const grandchildStarted = Promise.withResolvers<undefined>();
  const childCancelled = Promise.withResolvers<undefined>();
  const parentProcessor = vi.fn<Processor>();
  const onGrandchildError = vi.fn<(error: Error) => void>();

  createFlowWorker(ProcessMediaItemFlow, parentProcessor);
  createFlowWorker(DownloadItemFlow, parentProcessor);

  const { worker: childWorker } = createFlowWorker(
    FindValidTorrentFlow,
    async ({ job }: { job: Job }) => {
      await flow.add({
        name: "grandchild",
        queueName: "request-stream-link",
        data: {},
        opts: { parent: createJobParentConfig(job) },
      });

      return new Promise(() => {
        // Never settles, like a processor that waits for its child
      });
    },
  );

  childWorker.on("failed", () => {
    childCancelled.resolve(undefined);
  });

  const { queue: grandchildQueue, worker: grandchildWorker } = createFlowWorker(
    RequestStreamLinkFlow,
    async () => {
      grandchildStarted.resolve(undefined);

      await childCancelled.promise;
      await setTimeout(500);

      return null;
    },
  );

  grandchildWorker.on("error", onGrandchildError);
  // The workers of sandboxed jobs only release a job once it has finished
  vi.spyOn(grandchildWorker, "cancelJob").mockReturnValue(true);

  const { job: root } = await flow.add({
    name: "root",
    queueName: "process-media-item",
    data: {},
    children: [
      {
        name: "parent",
        queueName: "download-item",
        data: {},
        opts: { continueParentOnFailure: true },
        children: [
          {
            name: "child",
            queueName: "download-item.find-valid-torrent",
            data: {},
            opts: { continueParentOnFailure: true },
          },
        ],
      },
    ],
  });

  expect.assert(root.id);

  await grandchildStarted.promise;

  await expect(removeJobTree("process-media-item", root.id)).resolves.toBe(
    true,
  );

  expect(parentProcessor).not.toHaveBeenCalled();
  expect(onGrandchildError).not.toHaveBeenCalled();

  await expect(grandchildQueue.getJobCountByTypes()).resolves.toBe(0);
});

it("leaves an unfinished plugin job that another item can be waiting for", async ({
  createPluginWorker,
}) => {
  const { queue: pluginQueue, worker } = createPluginWorker(
    "riven.media-item.download.requested",
    "test",
    vi.fn<Processor>(),
  );

  await worker.pause();

  const parentQueue = createQueue("process-media-item");

  const { job: parent } = await flow.add({
    name: "parent",
    queueName: parentQueue.name,
    data: {},
    children: [
      {
        name: "shared",
        queueName: pluginQueue.name,
        data: {},
        opts: { jobId: "info-hash" },
      },
      { name: "not shared", queueName: pluginQueue.name, data: {} },
    ],
  });

  expect.assert(parent.id);

  await expect(removeJobTree(parentQueue.name, parent.id)).resolves.toBe(true);

  const remainingJobs = await pluginQueue.getJobs();

  expect(remainingJobs.map(({ id }) => id)).toStrictEqual(["info-hash"]);
});

it("returns false for an unknown job", async () => {
  const queue = createQueue(ProcessMediaItemFlow.shape.name.value);

  await expect(removeJobTree(queue.name, "nope")).resolves.toBe(false);
});
