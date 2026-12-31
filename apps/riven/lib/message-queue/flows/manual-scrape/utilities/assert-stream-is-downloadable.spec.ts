import { faker } from "@faker-js/faker";
import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import * as getValidTorrentFilesModule from "#message-queue/flows/process-media-item/steps/download/steps/find-valid-torrent/utilities/get-valid-torrent-files.ts";
import { InvalidTorrentError } from "#message-queue/sandboxed-jobs/jobs/validate-torrent-files/utilities/validate-torrent-files.ts";

import { StreamUnavailableError } from "../errors/stream-unavailable-error.ts";
import { assertStreamIsDownloadable } from "./assert-stream-is-downloadable.ts";
import * as getCachedStreamsModule from "./get-cached-streams.ts";

import type { CachedStreams } from "./get-cached-streams.ts";
import type { DebridFile } from "@repo/util-plugin-sdk/schemas/torrents/debrid-file";

const file = {
  name: "Movie.2024.2160p.mkv",
  size: 123_456_789,
  path: "/Movie.2024.2160p.mkv",
  link: "https://example.com/Movie.2024.2160p.mkv",
} satisfies DebridFile;

const it = baseIt
  .extend("infoHash", () => faker.git.commitSha())
  .extend(
    "mockCachedStreams",
    () => (cachedStreams: CachedStreams) =>
      vi
        .spyOn(getCachedStreamsModule, "getCachedStreams")
        .mockResolvedValue(cachedStreams),
  )
  .extend("spyOnGetValidTorrentFiles", () =>
    vi
      .spyOn(getValidTorrentFilesModule, "getValidTorrentFiles")
      .mockResolvedValue([]),
  )
  .extend(
    "check",
    ({ infoHash, scrapedMovieContext: { scrapedMovie } }) =>
      async () =>
        assertStreamIsDownloadable({
          item: scrapedMovie,
          infoHash,
          plugins: new Map(),
        }),
  );

it("accepts a cached stream whose files match the item", async ({
  check,
  infoHash,
  mockCachedStreams,
  scrapedMovieContext: { scrapedMovie },
  spyOnGetValidTorrentFiles,
}) => {
  mockCachedStreams({
    isChecked: true,
    cachedOn: new Map([
      [
        infoHash,
        [{ plugin: "@repo/plugin-test", provider: "torbox", files: [file] }],
      ],
    ]),
  });

  await expect(check()).resolves.toBeUndefined();

  expect(spyOnGetValidTorrentFiles).toHaveBeenCalledWith(
    expect.objectContaining({ id: scrapedMovie.id }),
    infoHash,
    [file],
    true,
  );
});

it("rejects a stream that no downloader has cached", async ({
  check,
  mockCachedStreams,
  spyOnGetValidTorrentFiles,
}) => {
  mockCachedStreams({ isChecked: true, cachedOn: new Map() });

  await expect(check()).rejects.toThrow(
    new StreamUnavailableError(
      "None of your downloaders has the selected stream cached, so Riven can't download it. Pick a cached stream instead.",
    ),
  );

  expect(spyOnGetValidTorrentFiles).not.toHaveBeenCalled();
});

it("accepts a stream that isn't cached when Riven attempts unknown downloads", async ({
  check,
  mockCachedStreams,
  overrideRuntimeSettings,
}) => {
  overrideRuntimeSettings({
    general: { scraping: { attemptUnknownDownloads: true } },
  });

  mockCachedStreams({ isChecked: true, cachedOn: new Map() });

  await expect(check()).resolves.toBeUndefined();
});

it("rejects a stream when no downloader's cache could be checked", async ({
  check,
  mockCachedStreams,
}) => {
  mockCachedStreams({ isChecked: false, cachedOn: new Map() });

  await expect(check()).rejects.toThrow(
    new StreamUnavailableError(
      "Riven couldn't check whether your downloaders have the selected stream cached. Try again in a moment.",
    ),
  );
});

it("rejects a cached stream whose files don't match the item", async ({
  check,
  infoHash,
  mockCachedStreams,
  scrapedMovieContext: { scrapedMovie },
  spyOnGetValidTorrentFiles,
}) => {
  mockCachedStreams({
    isChecked: true,
    cachedOn: new Map([
      [
        infoHash,
        [{ plugin: "@repo/plugin-test", provider: "torbox", files: [file] }],
      ],
    ]),
  });

  spyOnGetValidTorrentFiles.mockRejectedValue(
    new InvalidTorrentError("No video files found"),
  );

  await expect(check()).rejects.toThrow(
    new StreamUnavailableError(
      `The selected stream's files don't match ${scrapedMovie.fullTitle}: No video files found`,
    ),
  );
});
