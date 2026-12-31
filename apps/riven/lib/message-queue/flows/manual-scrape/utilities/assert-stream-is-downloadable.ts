import { Duration } from "luxon";
import { setTimeout } from "node:timers/promises";

import { getValidTorrentFiles } from "#message-queue/flows/process-media-item/steps/download/steps/find-valid-torrent/utilities/get-valid-torrent-files.ts";
import { InvalidTorrentError } from "#message-queue/sandboxed-jobs/jobs/validate-torrent-files/utilities/validate-torrent-files.ts";
import { getRuntimeSettings } from "#utilities/runtime-settings.ts";

import { StreamUnavailableError } from "../errors/stream-unavailable-error.ts";
import { getCachedStreams } from "./get-cached-streams.ts";

import type { ValidPluginMap } from "#types/plugins.ts";
import type { MediaItem } from "@repo/util-plugin-sdk/dto/entities";

/**
 * How long a caller waits for a stream to be checked before it's selected.
 */
export const STREAM_CHECK_TIMEOUT = Duration.fromObject({ seconds: 30 });

export interface AssertStreamIsDownloadableInput {
  item: MediaItem;
  infoHash: string;
  plugins: ValidPluginMap;
}

async function checkStream({
  item,
  infoHash,
  plugins,
}: AssertStreamIsDownloadableInput) {
  const { cachedOn, isChecked } = await getCachedStreams({
    infoHashes: [infoHash],
    plugins,
    rivenContext: { mediaItemId: item.id },
  });

  // The files are the torrent's, so they're the same on every downloader that has it cached
  const [cachedStream] = cachedOn.get(infoHash.toLowerCase()) ?? [];

  if (!cachedStream) {
    if (getRuntimeSettings().general.scraping.attemptUnknownDownloads) {
      return;
    }

    throw new StreamUnavailableError(
      isChecked
        ? "None of your downloaders has the selected stream cached, so Riven can't download it. Pick a cached stream instead."
        : "Riven couldn't check whether your downloaders have the selected stream cached. Try again in a moment.",
    );
  }

  try {
    await getValidTorrentFiles(item, infoHash, cachedStream.files, true);
  } catch (error) {
    if (error instanceof InvalidTorrentError) {
      throw new StreamUnavailableError(
        `The selected stream's files don't match ${item.fullTitle}: ${error.message}`,
        { cause: error },
      );
    }

    throw error;
  }
}

/**
 * Checks that Riven can download a stream, before anything about the media item changes.
 * A downloader must have the stream cached, unless Riven attempts unknown downloads, and the cached files must match the item.
 *
 * @throws {StreamUnavailableError} If Riven can't download the stream, or the check takes longer than {@link STREAM_CHECK_TIMEOUT}
 */
export async function assertStreamIsDownloadable(
  input: AssertStreamIsDownloadableInput,
) {
  const abortController = new AbortController();

  try {
    await Promise.race([
      checkStream(input),
      setTimeout(STREAM_CHECK_TIMEOUT.as("milliseconds"), null, {
        signal: abortController.signal,
      }).then(() => {
        throw new StreamUnavailableError(
          `Checking the selected stream took longer than ${STREAM_CHECK_TIMEOUT.toHuman()}. Try again in a moment.`,
        );
      }),
    ]);
  } finally {
    abortController.abort();
  }
}
