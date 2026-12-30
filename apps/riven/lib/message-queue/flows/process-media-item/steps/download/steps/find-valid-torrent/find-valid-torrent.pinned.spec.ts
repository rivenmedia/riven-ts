import { DataSourceMap } from "@repo/util-plugin-sdk";
import { StatusCodes } from "@repo/util-plugin-sdk/utilities/status-codes";
import {
  createRankingModel,
  createSettings,
  rankTorrent,
} from "@repo/util-rank-torrent-name";

import { expect, vi } from "vitest";

import { it } from "#__tests__/test-context.ts";

import { findValidTorrentProcessor } from "./find-valid-torrent.processor.ts";
import { FindValidTorrentFlow } from "./find-valid-torrent.schema.ts";

import type { ParamsFor } from "@repo/util-plugin-sdk";
import type {
  MediaItemDownloadRequestedEvent,
  MediaItemDownloadRequestedResponse,
} from "@repo/util-plugin-sdk/schemas/events/media-item.download-requested.event";
import type { TypedJobNode } from "bullmq";

type DownloadRequestedJob = TypedJobNode<
  ParamsFor<MediaItemDownloadRequestedEvent>
>["job"];

it.beforeEach(async ({ createFlowWorker, mockFlowProcessorContext }) => {
  createFlowWorker(FindValidTorrentFlow, findValidTorrentProcessor);

  const { plugin: testPlugin } = await import("@repo/plugin-test");

  // Disable cache check and provider hooks to simplify tests
  testPlugin.hooks["riven.media-item.download.provider-list-requested"] =
    undefined;
  testPlugin.hooks["riven.media-item.download.cache-check-requested"] =
    undefined;

  mockFlowProcessorContext.plugins.set(testPlugin.name, {
    config: testPlugin,
    dataSources: new DataSourceMap(),
    status: "valid",
  });
});

it("only attempts the pinned stream, and does not fall back to the ranked streams", async ({
  createMockJob,
  createMockJobChildKey,
  createPluginWorker,
  mockFlowProcessorContext,
  mockSentryScope,
  scrapedMovieContext: {
    scrapedMovie,
    streams: [topRankedStream, pinnedStream],
  },
}) => {
  expect.assert(topRankedStream);
  expect.assert(pinnedStream);

  const downloadRequestedSpy = vi
    .fn<
      (job: DownloadRequestedJob) => Promise<MediaItemDownloadRequestedResponse>
    >()
    .mockResolvedValue({
      success: false,
      statusCode: StatusCodes.SERVICE_UNAVAILABLE,
    });

  createPluginWorker(
    "riven.media-item.download.requested",
    "@repo/plugin-test",
    downloadRequestedSpy,
  );

  const job = await createMockJob({
    failedInfoHashes: [],
    id: scrapedMovie.id,
    itemTitle: scrapedMovie.title,
    pinnedInfoHash: pinnedStream.infoHash,
  });

  vi.spyOn(job, "getChildrenValues").mockResolvedValue({
    [createMockJobChildKey("download-item.rank-streams")]: [
      rankTorrent(
        "Example.Torrent.2024.1080p.WEBRip.x264-GROUP",
        topRankedStream.infoHash,
        "Example Torrent",
        {},
        createSettings(),
        createRankingModel({ webrip: 0, avc: 0 }),
      ),
    ],
  });

  const result = await findValidTorrentProcessor(
    { job, scope: mockSentryScope, token: "test-token" },
    mockFlowProcessorContext,
  );

  expect(result).toBeNull();
  expect(
    downloadRequestedSpy.mock.calls.map(([{ data }]) => data.infoHash),
  ).toStrictEqual([pinnedStream.infoHash]);
});

it("blacklists a pinned stream whose torrent is dead", async ({
  createMockJob,
  createPluginWorker,
  mockFlowProcessorContext,
  mockSentryScope,
  scrapedMovieContext: {
    scrapedMovie,
    streams: [pinnedStream],
  },
  services: { streamService },
}) => {
  expect.assert(pinnedStream);

  createPluginWorker(
    "riven.media-item.download.requested",
    "@repo/plugin-test",
    vi.fn().mockResolvedValue({
      success: false,
      statusCode: StatusCodes.NOT_FOUND,
    }),
  );

  const job = await createMockJob({
    failedInfoHashes: [],
    id: scrapedMovie.id,
    itemTitle: scrapedMovie.title,
    pinnedInfoHash: pinnedStream.infoHash,
  });

  await findValidTorrentProcessor(
    { job, scope: mockSentryScope, token: "test-token" },
    mockFlowProcessorContext,
  );

  await expect(
    streamService.isStreamBlacklisted({
      mediaItem: scrapedMovie,
      stream: pinnedStream.infoHash,
      plugin: "@repo/plugin-test",
    }),
  ).resolves.toBe(true);
});
