import { MediaItem } from "@repo/util-plugin-sdk/dto/entities";
import { parse } from "@repo/util-rank-torrent-name/parser";

import { gql } from "@apollo/client";
import { faker } from "@faker-js/faker";
import { expect, vi } from "vitest";

import { it } from "#__tests__/test-context.ts";
import { mediaItemActionPermissions } from "#graphql/auth/media-item-action-permissions.ts";
import { StreamUnavailableError } from "#message-queue/flows/manual-scrape/errors/stream-unavailable-error.ts";
import * as runManualScrapeModule from "#message-queue/flows/manual-scrape/run-manual-scrape.ts";
import { ManualScrapeTimeoutError } from "#message-queue/flows/manual-scrape/run-manual-scrape.ts";
import * as assertStreamIsDownloadableModule from "#message-queue/flows/manual-scrape/utilities/assert-stream-is-downloadable.ts";
import * as clearProcessingJobsModule from "#message-queue/flows/process-item-request/utilities/clear-processing-jobs.ts";
import * as enqueueProcessMediaItemModule from "#message-queue/flows/process-media-item/enqueue-process-media-item.ts";

import type { ManualScrapeResult } from "#message-queue/flows/manual-scrape/manual-scrape.schema.ts";
import type {
  ManualScrapeResolverSpecManualScrapeMutation,
  ManualScrapeResolverSpecManualScrapeMutationVariables,
  ManualScrapeResolverSpecSelectStreamMutation,
  ManualScrapeResolverSpecSelectStreamMutationVariables,
} from "./manual-scrape.spec.typegen.ts";
import type { TypedDocumentNode } from "@apollo/client";

const MANUAL_SCRAPE: TypedDocumentNode<
  ManualScrapeResolverSpecManualScrapeMutation,
  ManualScrapeResolverSpecManualScrapeMutationVariables
> = gql`
  mutation ManualScrapeResolverSpecManualScrape($mediaItemId: ID!) {
    manualScrapeMediaItem(mediaItemId: $mediaItemId) {
      mediaItemId
      scrapedAt
      expiresAt
      scrapers {
        plugin
        displayName
        succeeded
        streamCount
        error
      }
      isCacheChecked
      showCachedOnlyByDefault
      streams {
        infoHash
        rawTitle
        rank
        isActive
        blacklistedOn {
          plugin
          displayName
          provider
        }
        cachedOn {
          plugin
          displayName
          provider
        }
        foundBy
        previouslyFound
      }
    }
  }
`;

const SELECT_STREAM: TypedDocumentNode<
  ManualScrapeResolverSpecSelectStreamMutation,
  ManualScrapeResolverSpecSelectStreamMutationVariables
> = gql`
  mutation ManualScrapeResolverSpecSelectStream(
    $mediaItemId: ID!
    $infoHash: String!
  ) {
    selectStream(mediaItemId: $mediaItemId, infoHash: $infoHash) {
      ... on MediaItem {
        id
        state
      }
    }
  }
`;

it("denies manual scraping to a caller without the manual scrape action's permissions", async ({
  gqlExecuteAs,
  indexedMovieContext: { indexedMovie },
  userWithout,
}) => {
  await expect(
    gqlExecuteAs(
      userWithout(mediaItemActionPermissions.manualScrape),
      MANUAL_SCRAPE,
      { mediaItemId: indexedMovie.id },
    ),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "manualScrapeMediaItem", code: "UNAUTHORIZED" }],
  });
});

it("denies selecting a stream to a caller without the manual scrape action's permissions", async ({
  gqlExecuteAs,
  indexedMovieContext: { indexedMovie },
  userWithout,
}) => {
  await expect(
    gqlExecuteAs(
      userWithout(mediaItemActionPermissions.manualScrape),
      SELECT_STREAM,
      { mediaItemId: indexedMovie.id, infoHash: faker.git.commitSha() },
    ),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "selectStream", code: "UNAUTHORIZED" }],
  });
});

it("returns the ranked streams of a manual scrape", async ({
  gqlExecuteAs,
  indexedMovieContext: { indexedMovie },
  userWith,
}) => {
  const rawTitle = `${indexedMovie.title} 1080p`;
  const result = {
    mediaItemId: indexedMovie.id,
    scrapedAt: "2026-12-30T12:00:00.000Z",
    expiresAt: "2026-12-30T12:30:00.000Z",
    scrapers: [
      {
        plugin: "@repo/plugin-torrentio",
        succeeded: true,
        streamCount: 1,
        error: null,
      },
    ],
    isCacheChecked: true,
    showCachedOnlyByDefault: false,
    streams: [
      {
        infoHash: faker.git.commitSha(),
        rawTitle,
        parsedData: parse(rawTitle),
        rank: 1500,
        isActive: false,
        blacklistedOn: [{ plugin: "@repo/plugin-tmdb", provider: null }],
        cachedOn: [{ plugin: "@repo/plugin-tmdb", provider: "torbox" }],
        foundBy: ["@repo/plugin-torrentio"],
        previouslyFound: false,
      },
    ],
  } satisfies ManualScrapeResult;

  const runManualScrapeSpy = vi
    .spyOn(runManualScrapeModule, "runManualScrape")
    .mockResolvedValue(result);

  const { data, errors } = await gqlExecuteAs(
    userWith(mediaItemActionPermissions.manualScrape),
    MANUAL_SCRAPE,
    { mediaItemId: indexedMovie.id },
  );

  expect(errors).toStrictEqual([]);
  expect(runManualScrapeSpy).toHaveBeenCalledWith(
    expect.objectContaining({
      item: expect.objectContaining({ id: indexedMovie.id }),
    }),
  );

  const [stream] = result.streams;

  expect.assert(stream);

  const { parsedData: _parsedData, ...expectedStream } = stream;

  expect(data?.manualScrapeMediaItem).toStrictEqual({
    ...result,
    // An installed plugin is shown by its title, and any other plugin by its name
    scrapers: [
      {
        ...result.scrapers[0],
        displayName: "@repo/plugin-torrentio",
      },
    ],
    streams: [
      {
        ...expectedStream,
        blacklistedOn: [
          { plugin: "@repo/plugin-tmdb", displayName: "TMDB", provider: null },
        ],
        cachedOn: [
          {
            plugin: "@repo/plugin-tmdb",
            displayName: "TMDB",
            provider: "torbox",
          },
        ],
      },
    ],
  });
});

it("reports a manual scrape that times out", async ({
  gqlExecuteAs,
  indexedMovieContext: { indexedMovie },
  userWith,
}) => {
  vi.spyOn(runManualScrapeModule, "runManualScrape").mockRejectedValue(
    new ManualScrapeTimeoutError(indexedMovie.fullTitle),
  );

  await expect(
    gqlExecuteAs(
      userWith(mediaItemActionPermissions.manualScrape),
      MANUAL_SCRAPE,
      { mediaItemId: indexedMovie.id },
    ),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "manualScrapeMediaItem", code: "MANUAL_SCRAPE_TIMEOUT" }],
  });
});

it("stops processing the item before selecting the stream, then enqueues a download of only that stream", async ({
  completedMovieContext: { completedMovie },
  gqlExecuteAs,
  services: { manualScrapeService },
  userWith,
}) => {
  const infoHash = faker.git.commitSha();

  await manualScrapeService.cacheResult(completedMovie.id, {
    streams: { [infoHash]: `${completedMovie.title} 2160p` },
  });

  const assertStreamIsDownloadableSpy = vi
    .spyOn(assertStreamIsDownloadableModule, "assertStreamIsDownloadable")
    .mockResolvedValue();
  const clearProcessingJobsSpy = vi
    .spyOn(clearProcessingJobsModule, "clearProcessingJobs")
    .mockResolvedValue();
  const selectStreamSpy = vi.spyOn(manualScrapeService, "selectStream");
  const enqueueProcessMediaItemSpy = vi
    .spyOn(enqueueProcessMediaItemModule, "enqueueProcessMediaItem")
    .mockResolvedValue(undefined);

  const { data, errors } = await gqlExecuteAs(
    userWith(mediaItemActionPermissions.manualScrape),
    SELECT_STREAM,
    { mediaItemId: completedMovie.id, infoHash },
  );

  expect(errors).toStrictEqual([]);
  expect(data?.selectStream).toStrictEqual({
    id: completedMovie.id,
    state: "scraped",
  });

  expect(assertStreamIsDownloadableSpy).toHaveBeenCalledWith(
    expect.objectContaining({
      item: expect.objectContaining({ id: completedMovie.id }),
      infoHash,
    }),
  );
  expect(clearProcessingJobsSpy).toHaveBeenCalledWith([
    expect.objectContaining({ id: completedMovie.id }),
  ]);
  expect(enqueueProcessMediaItemSpy).toHaveBeenCalledWith({
    id: completedMovie.id,
    step: "download",
    fanOut: false,
    pinnedInfoHash: infoHash,
  });

  const [checkOrder] = assertStreamIsDownloadableSpy.mock.invocationCallOrder;
  const [clearOrder] = clearProcessingJobsSpy.mock.invocationCallOrder;
  const [selectOrder] = selectStreamSpy.mock.invocationCallOrder;
  const [enqueueOrder] = enqueueProcessMediaItemSpy.mock.invocationCallOrder;

  expect.assert(checkOrder && clearOrder && selectOrder && enqueueOrder);
  expect(checkOrder).toBeLessThan(clearOrder);
  expect(clearOrder).toBeLessThan(selectOrder);
  expect(selectOrder).toBeLessThan(enqueueOrder);
});

it("reports a selected stream that isn't in the latest manual scrape, without stopping the item's processing", async ({
  gqlExecuteAs,
  indexedMovieContext: { indexedMovie },
  userWith,
}) => {
  const clearProcessingJobsSpy = vi
    .spyOn(clearProcessingJobsModule, "clearProcessingJobs")
    .mockResolvedValue();

  await expect(
    gqlExecuteAs(
      userWith(mediaItemActionPermissions.manualScrape),
      SELECT_STREAM,
      { mediaItemId: indexedMovie.id, infoHash: faker.git.commitSha() },
    ),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "selectStream", code: "MANUAL_SCRAPE_EXPIRED" }],
  });

  expect(clearProcessingJobsSpy).not.toHaveBeenCalled();
});

it("leaves the item as it is when the selected stream can't be downloaded", async ({
  completedMovieContext: { completedMovie },
  em,
  gqlExecuteAs,
  services: { manualScrapeService },
  userWith,
}) => {
  const infoHash = faker.git.commitSha();

  await manualScrapeService.cacheResult(completedMovie.id, {
    streams: { [infoHash]: `${completedMovie.title} 2160p` },
  });

  vi.spyOn(
    assertStreamIsDownloadableModule,
    "assertStreamIsDownloadable",
  ).mockRejectedValue(
    new StreamUnavailableError(
      "None of your downloaders has the selected stream cached",
    ),
  );

  const clearProcessingJobsSpy = vi
    .spyOn(clearProcessingJobsModule, "clearProcessingJobs")
    .mockResolvedValue();
  const selectStreamSpy = vi.spyOn(manualScrapeService, "selectStream");

  await expect(
    gqlExecuteAs(
      userWith(mediaItemActionPermissions.manualScrape),
      SELECT_STREAM,
      { mediaItemId: completedMovie.id, infoHash },
    ),
  ).resolves.toStrictEqual({
    data: null,
    errors: [{ path: "selectStream", code: "STREAM_UNAVAILABLE" }],
  });

  expect(clearProcessingJobsSpy).not.toHaveBeenCalled();
  expect(selectStreamSpy).not.toHaveBeenCalled();

  const item = await em.fork().findOneOrFail(MediaItem, completedMovie.id);

  expect(item.state).toBe("completed");
});
