import {
  Episode,
  MediaEntry,
  MediaItem,
  Movie,
  Season,
  Show,
} from "@repo/util-plugin-sdk/dto/entities";
import { MediaItemState } from "@repo/util-plugin-sdk/dto/enums/media-item-state.enum";
import { MediaItemDownloadError } from "@repo/util-plugin-sdk/schemas/events/media-item.download.error.event";
import { MediaItemDownloadErrorIncorrectState } from "@repo/util-plugin-sdk/schemas/events/media-item.download.incorrect-state.event";

import { NotFoundError, ref } from "@mikro-orm/core";
import { validateOrReject } from "class-validator";
import assert from "node:assert";

import { getValidationErrorMessage } from "#database/services/core/utilities/get-validation-error-message.ts";

import type { ValidTorrent } from "#message-queue/flows/process-media-item/steps/download/steps/find-valid-torrent/find-valid-torrent.schema.ts";
import type { EntityManager } from "@mikro-orm/core";
import type { UUID } from "node:crypto";

const videoExtensions = new Set([
  ".avi",
  ".m4v",
  ".mkv",
  ".mov",
  ".mp4",
  ".mpeg",
  ".mpg",
  ".ts",
  ".webm",
  ".wmv",
]);

function selectVideoFile(files: ValidTorrent["files"]) {
  const linkedFiles = files.filter((file) => file.link);
  const videoFiles = linkedFiles.filter((file) =>
    videoExtensions.has(
      file.name.slice(file.name.lastIndexOf(".")).toLowerCase(),
    ),
  );
  const candidates = videoFiles.length > 0 ? videoFiles : linkedFiles;

  return candidates.toSorted((a, b) => b.size - a.size)[0];
}

export async function persistDownloadResults(
  em: EntityManager,
  id: UUID,
  torrent: ValidTorrent,
  processedBy: string,
) {
  const existingItem = await em.getRepository(MediaItem).findOne(
    {
      streams: {
        infoHash: torrent.infoHash,
      },
      id,
    },
    {
      populate: ["streams.infoHash", "filesystemEntries:ref"],
    },
  );

  assert.ok(
    existingItem,
    new NotFoundError(
      `No media item found with ID ${id} and stream info hash ${torrent.infoHash}`,
    ),
  );

  const processableMediaItemStates = MediaItemState.extract([
    "scraped",
    "partially_completed",
  ]);

  assert.ok(
    processableMediaItemStates.safeParse(existingItem.state).success,
    new MediaItemDownloadErrorIncorrectState({
      item: existingItem,
    }),
  );

  try {
    const matchedStream = existingItem.streams.find(
      ({ infoHash }) => infoHash === torrent.infoHash,
    );

    assert.ok(
      matchedStream,
      new NotFoundError(
        `Media item with ID ${id} does not have a stream matching the torrent's info hash ${torrent.infoHash}`,
      ),
    );

    existingItem.activeStream = ref(matchedStream);

    if (existingItem instanceof Show) {
      for (const season of await existingItem.seasons.load()) {
        season.activeStream = ref(matchedStream);
      }
    }

    if (existingItem instanceof Movie || existingItem instanceof Episode) {
      const file = selectVideoFile(torrent.files);

      assert.ok(file?.link, "Download URL is missing for the matched file");

      existingItem.filesystemEntries.add(
        em.create(MediaEntry, {
          fileSize: file.size,
          originalFilename: file.name,
          mediaItem: ref(existingItem),
          provider: torrent.provider,
          providerDownloadId: torrent.torrentId,
          downloadUrl: file.link,
          plugin: processedBy,
        }),
      );
    }

    if (existingItem instanceof Show || existingItem instanceof Season) {
      const episodes = await em.getRepository(Episode).find({
        id: {
          $in: torrent.files.map((file) => file.matchedMediaItemId),
        },
      });

      const episodeMap = new Map<string, Episode>(
        episodes.map((episode) => [episode.id, episode]),
      );

      const processableItemStates = MediaItemState.exclude([
        "completed",
        "downloaded",
      ]);

      for (const file of torrent.files) {
        assert.ok(file.link, "Download URL is missing for the matched file");

        const episode = episodeMap.get(file.matchedMediaItemId);

        assert.ok(
          episode,
          new NotFoundError(
            `File ${file.name} does not correspond to a valid episode`,
          ),
        );

        if (!processableItemStates.safeParse(episode.state).success) {
          const { logger } = await import("#utilities/logger/logger.ts");

          logger.debug(
            `Skipping media entry creation for ${episode.fullTitle} due to "${episode.state}" state`,
          );

          continue;
        }

        episode.activeStream = ref(matchedStream);

        episode.filesystemEntries.add(
          em.create(MediaEntry, {
            fileSize: file.size,
            originalFilename: file.name,
            mediaItem: ref(episode),
            provider: torrent.provider,
            providerDownloadId: torrent.torrentId,
            downloadUrl: file.link,
            plugin: processedBy,
          }),
        );
      }
    }

    await validateOrReject(existingItem);

    return existingItem;
  } catch (error) {
    throw new MediaItemDownloadError({
      item: existingItem,
      error: getValidationErrorMessage(error),
    });
  }
}
