import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { walkFlowChildren } from "#__tests__/utilities/walk-flow-tree.ts";
import { enqueuePostProcessMediaItem } from "#message-queue/flows/post-process-media-item/enqueue-post-process-media-item.ts";
import { enqueueRequestSubtitles } from "#message-queue/flows/post-process-media-item/steps/request-subtitles/enqueue-request-subtitles.ts";
import { enqueueProcessMediaItem } from "#message-queue/flows/process-media-item/enqueue-process-media-item.ts";
import { enqueueDownloadItem } from "#message-queue/flows/process-media-item/steps/download/enqueue-download-item.ts";
import { enqueueScrapeItem } from "#message-queue/flows/process-media-item/steps/scrape/enqueue-scrape-item.ts";
import { flow } from "#message-queue/flows/producer.ts";
import { enqueueValidateTorrentFiles } from "#message-queue/sandboxed-jobs/jobs/validate-torrent-files/enqueue-validate-torrent-files.ts";

import type { FlowChildJob, FlowJob } from "bullmq";

/**
 * Children that may leave their parent waiting when they fail.
 *
 * `download-item.rank-streams` sets no failure flag, so its parent can stay in
 * waiting-children for good. That is logged as a separate issue (D26 in
 * docs/superpowers/specs/2026-11-28-job-queue-integration-design.md).
 */
const CHILDREN_WITHOUT_FAILURE_POLICY = new Set(["download-item.rank-streams"]);

const it = baseIt
  .extend("parent", () => ({
    id: "parent-id",
    queue: "bull:process-media-item",
  }))
  .extend("subscribers", ({ mockFlowProcessorContext: { plugins } }) =>
    plugins
      .values()
      .map(({ config }) => config)
      .toArray(),
  )
  .extend("flowAddBulkSpy", () =>
    vi.spyOn(flow, "addBulk").mockResolvedValue([]),
  );

const hasFailurePolicy = ({ opts }: FlowJob | FlowChildJob) =>
  [
    opts?.ignoreDependencyOnFailure,
    opts?.continueParentOnFailure,
    opts?.removeDependencyOnFailure,
  ].some(Boolean);

function* walkChildren(roots: FlowJob[]) {
  for (const root of roots) {
    if (root.opts?.parent) {
      yield root;
    }

    yield* walkFlowChildren(root);
  }
}

it("sets a failure policy on every child of a media-item flow", async ({
  parent,
  subscribers,
  flowAddSpy,
  flowAddBulkSpy,
  indexedMovieContext: { indexedMovie },
  scrapedMovieContext: { scrapedMovie },
  completedMovieContext: { completedMovie },
}) => {
  await enqueueProcessMediaItem({ id: indexedMovie.id });
  await enqueueScrapeItem({
    item: indexedMovie,
    subscribers,
    parent,
    isRootItem: true,
  });
  await enqueueDownloadItem({ item: scrapedMovie, opts: { parent } });
  await enqueueValidateTorrentFiles({
    parent,
    mediaItemId: scrapedMovie.id,
    infoHash: "a".repeat(40),
    files: [{ name: "movie.mkv", path: "/movie.mkv", size: 1024 }],
    isCacheCheck: false,
  });
  await enqueuePostProcessMediaItem({ id: completedMovie.id });
  await enqueueRequestSubtitles({ item: completedMovie, subscribers, parent });

  const roots = [
    ...flowAddSpy.mock.calls.map(([node]) => node),
    ...flowAddBulkSpy.mock.calls.flatMap(([nodes]) => nodes),
  ];

  expect(flowAddSpy).toHaveBeenCalledTimes(4);
  expect(flowAddBulkSpy).toHaveBeenCalledTimes(2);

  const childrenWithoutFailurePolicy = walkChildren(roots)
    .filter(
      (node) =>
        !CHILDREN_WITHOUT_FAILURE_POLICY.has(node.queueName) &&
        !hasFailurePolicy(node),
    )
    .map(({ queueName, name }) => ({ queueName, name }))
    .toArray();

  expect(childrenWithoutFailurePolicy).toStrictEqual([]);
});
