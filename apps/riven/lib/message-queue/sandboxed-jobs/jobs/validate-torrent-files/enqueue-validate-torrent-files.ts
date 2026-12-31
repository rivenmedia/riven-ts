import { flow } from "#message-queue/flows/producer.ts";
import { createMapItemsToFilesJob } from "#message-queue/sandboxed-jobs/jobs/map-items-to-files/map-items-to-files.schema.ts";

import { createValidateTorrentFilesJob } from "./validate-torrent-files.schema.ts";

import type { ValidateTorrentFilesSandboxedJob } from "./validate-torrent-files.schema.ts";
import type { DebridFile } from "@repo/util-plugin-sdk/schemas/torrents/debrid-file";
import type { ParentOptions, TypedJobNode } from "bullmq";
import type { UUID } from "node:crypto";

export interface EnqueueValidateTorrentFilesInput {
  /**
   * The job that waits for the validation, if any.
   */
  parent?: ParentOptions | undefined;
  mediaItemId: UUID;
  infoHash: string;
  files: DebridFile[];
  isCacheCheck: boolean;
}

export async function enqueueValidateTorrentFiles({
  parent,
  infoHash,
  files,
  mediaItemId,
  isCacheCheck,
}: EnqueueValidateTorrentFilesInput): Promise<
  TypedJobNode<
    ValidateTorrentFilesSandboxedJob["input"],
    ValidateTorrentFilesSandboxedJob["output"]
  >
> {
  const rivenContext = { mediaItemId };

  const mapItemsToFilesNode = createMapItemsToFilesJob(
    `Mapping items to file indexes for ${infoHash}`,
    { files },
    {
      opts: {
        jobId: `${mediaItemId}-${infoHash}-map-items-to-files-${isCacheCheck ? "cached" : "downloaded"}`,
        removeDependencyOnFailure: true,
        rivenContext,
      },
    },
  );

  const rootNode = createValidateTorrentFilesJob(
    `Validating torrent files for ${infoHash}`,
    {
      infoHash,
      id: mediaItemId,
      isCacheCheck,
    },
    {
      opts: {
        jobId: `${mediaItemId}-${infoHash}-validate-torrent-files-${isCacheCheck ? "cached" : "downloaded"}`,
        ...(parent && { parent }),
        removeDependencyOnFailure: true,
        rivenContext,
      },
      children: [mapItemsToFilesNode],
    },
  );

  return flow.add(rootNode);
}
