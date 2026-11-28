import { MediaItemSubtitleRequestedEvent } from "@repo/util-plugin-sdk/schemas/events/media-item.subtitle-requested.event";

import { flow } from "#message-queue/flows/producer.ts";
import { createPluginFlowJob } from "#message-queue/utilities/create-flow-plugin-job.ts";

import { createRequestSubtitlesJob } from "./request-subtitles.schema.ts";

import type { RivenPlugin } from "@repo/util-plugin-sdk";
import type { ParentOptions } from "bullmq";

export interface EnqueueRequestSubtitlesInput {
  item: MediaItemSubtitleRequestedEvent["item"];
  subscribers: RivenPlugin[];
  parent: ParentOptions;
}

export async function enqueueRequestSubtitles({
  item,
  subscribers,
  parent,
}: EnqueueRequestSubtitlesInput) {
  const rivenContext = { mediaItemId: item.id };

  const childNodes = subscribers.map((plugin) =>
    createPluginFlowJob(
      MediaItemSubtitleRequestedEvent,
      `Request subtitles for ${item.fullTitle}`,
      plugin.name.description ?? "unknown",
      { item },
      { ignoreDependencyOnFailure: true },
      [],
      rivenContext,
    ),
  );

  const rootNode = createRequestSubtitlesJob(
    `Requesting subtitles for ${item.fullTitle}`,
    {
      mediaItem: {
        id: item.id,
        fullTitle: item.fullTitle,
      },
    },
    {
      children: childNodes,
      opts: { parent, ignoreDependencyOnFailure: true, rivenContext },
    },
  );

  return flow.add(rootNode);
}
