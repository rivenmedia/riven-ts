import { toMerged } from "es-toolkit";

import { flow } from "#message-queue/flows/producer.ts";

import { createDownloadItemJob } from "./download-item.schema.ts";
import { createFindValidTorrentJob } from "./steps/find-valid-torrent/find-valid-torrent.schema.ts";
import { createRankStreamsJob } from "./steps/rank-streams/rank-streams.schema.ts";

import type { MediaItem } from "@repo/util-plugin-sdk/dto/entities";
import type { FlowChildJob, FlowJob } from "bullmq";
import type { PartialDeep, SetRequired } from "type-fest";

export interface EnqueueDownloadItemInput {
  item: MediaItem;
  opts: SetRequired<NonNullable<FlowJob["opts"]>, "parent">;
  /**
   * A stream the user selected; when set, only this stream is attempted, and the item's streams aren't ranked.
   */
  pinnedInfoHash?: string;
}

async function createRankStreamsNode(item: MediaItem): Promise<FlowChildJob> {
  const streams = await item.streams.loadItems();

  return createRankStreamsJob(
    `Ranking streams for ${item.fullTitle}`,
    {
      id: item.id,
      streams: Object.fromEntries(
        streams.map((stream) => [stream.infoHash, stream.parsedData.rawTitle]),
      ),
    },
    { opts: { rivenContext: { mediaItemId: item.id } } },
  );
}

export async function enqueueDownloadItem({
  item,
  opts,
  pinnedInfoHash,
}: EnqueueDownloadItemInput) {
  const rivenContext = { mediaItemId: item.id };

  const findValidTorrentNode = createFindValidTorrentJob(
    `Finding valid torrent for ${item.fullTitle}`,
    {
      id: item.id,
      itemTitle: item.fullTitle,
      failedInfoHashes: [],
      ...(pinnedInfoHash && { pinnedInfoHash }),
    },
    {
      opts: {
        continueParentOnFailure: true,
        rivenContext,
      },
      children: pinnedInfoHash ? [] : [await createRankStreamsNode(item)],
    },
  );

  const rootNode = createDownloadItemJob(
    `Downloading ${item.fullTitle}`,
    { id: item.id },
    {
      children: [findValidTorrentNode],
      opts: {
        ...toMerged<
          NonNullable<FlowJob["opts"]>,
          PartialDeep<NonNullable<FlowJob["opts"]>>
        >(opts, {
          continueParentOnFailure: true,
        }),
        rivenContext,
      },
    },
  );

  return flow.add(rootNode);
}
