import { RequirePermissions } from "@repo/util-plugin-sdk";
import { MediaItemUnion } from "@repo/util-plugin-sdk/dto/unions/media-item.union";

import { ValidationError } from "@mikro-orm/core";
import chalk from "chalk";
import { GraphQLError } from "graphql";
import { Arg, Authorized, Ctx, ID, Mutation, Resolver } from "type-graphql";

import { ManualScrapeStreamNotFoundError } from "#database/services/manual-scrape/errors/manual-scrape-stream-not-found-error.ts";
import { mediaItemActionPermissions } from "#graphql/auth/media-item-action-permissions.ts";
import { CoreContext } from "#graphql/decorators/core-context.ts";
import { StreamUnavailableError } from "#message-queue/flows/manual-scrape/errors/stream-unavailable-error.ts";
import { getPluginEventSubscribers } from "#state-machines/main-runner/utilities/get-plugin-event-subscribers.ts";

import { ManualScrapeResult } from "./types/manual-scrape-result.type.ts";

import type { ApolloServerContext } from "#graphql/context.ts";
import type { MediaItem } from "@repo/util-plugin-sdk/dto/entities";
import type { UUID } from "node:crypto";

/**
 * Converts the errors a user can cause into errors with a message they can act on.
 */
async function withUserErrors<T>(operation: () => Promise<T>) {
  const { ManualScrapeTimeoutError } =
    await import("#message-queue/flows/manual-scrape/run-manual-scrape.ts");

  try {
    return await operation();
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new GraphQLError(error.message, {
        extensions: { code: "BAD_USER_INPUT" },
      });
    }

    if (error instanceof ManualScrapeStreamNotFoundError) {
      throw new GraphQLError(error.message, {
        extensions: { code: "MANUAL_SCRAPE_EXPIRED" },
      });
    }

    if (error instanceof StreamUnavailableError) {
      throw new GraphQLError(error.message, {
        extensions: { code: "STREAM_UNAVAILABLE" },
      });
    }

    if (error instanceof ManualScrapeTimeoutError) {
      throw new GraphQLError(error.message, {
        extensions: { code: "MANUAL_SCRAPE_TIMEOUT" },
      });
    }

    throw error;
  }
}

@Authorized()
@Resolver()
export class ManualScrapeResolver {
  @RequirePermissions(mediaItemActionPermissions.manualScrape)
  @Mutation(() => ManualScrapeResult, {
    description:
      "Scrapes the media item with every scraper now and returns the streams that pass ranking, in the order Riven would try them. Doesn't change the media item.",
  })
  public async manualScrapeMediaItem(
    @Arg("mediaItemId", () => ID) mediaItemId: UUID,
    @CoreContext() { services: { manualScrapeService } }: CoreContext,
    @Ctx() { plugins }: ApolloServerContext,
  ): Promise<ManualScrapeResult> {
    const { runManualScrape } =
      await import("#message-queue/flows/manual-scrape/run-manual-scrape.ts");

    return withUserErrors(async () => {
      const item =
        await manualScrapeService.getItemToManuallyScrape(mediaItemId);

      const result = await runManualScrape({
        item,
        subscribers: getPluginEventSubscribers(
          "riven.media-item.scrape.requested",
          plugins,
        ),
      });

      return {
        ...result,
        scrapedAt: new Date(result.scrapedAt),
        expiresAt: new Date(result.expiresAt),
      };
    });
  }

  @RequirePermissions(mediaItemActionPermissions.manualScrape)
  @Mutation(() => MediaItemUnion, {
    description:
      "Makes Riven download the given stream for the media item, replacing what it has now. The stream must be from the media item's latest manual scrape, or already stored on it, and a downloader must have it cached. Nothing changes if any of this isn't the case.",
  })
  public async selectStream(
    @Arg("mediaItemId", () => ID) mediaItemId: UUID,
    @Arg("infoHash", () => String) infoHash: string,
    @CoreContext() { services: { manualScrapeService } }: CoreContext,
    @Ctx() { logger, plugins }: ApolloServerContext,
  ): Promise<MediaItem> {
    const [
      { clearProcessingJobs },
      { enqueueProcessMediaItem },
      { assertStreamIsDownloadable },
    ] = await Promise.all([
      import("#message-queue/flows/process-item-request/utilities/clear-processing-jobs.ts"),
      import("#message-queue/flows/process-media-item/enqueue-process-media-item.ts"),
      import("#message-queue/flows/manual-scrape/utilities/assert-stream-is-downloadable.ts"),
    ]);

    return withUserErrors(async () => {
      // Everything that can stop the selection is checked first, so that a stream Riven can't download
      // doesn't cost the item what it has now.
      const itemToCheck = await manualScrapeService.getItemToSelectStreamFor(
        mediaItemId,
        infoHash,
      );

      await assertStreamIsDownloadable({
        item: itemToCheck,
        infoHash,
        plugins,
      });

      // Processing is stopped first, so that a download in progress can't store its results after the reset.
      await clearProcessingJobs(
        await manualScrapeService.getItemWithDescendants(mediaItemId),
      );

      const item = await manualScrapeService.selectStream(
        mediaItemId,
        infoHash,
      );

      await enqueueProcessMediaItem({
        id: item.id,
        step: "download",
        fanOut: false,
        pinnedInfoHash: infoHash,
      });

      logger.info(
        `Selected stream ${chalk.bold(infoHash)} for ${chalk.bold(item.fullTitle)} and enqueued it for download.`,
      );

      return item;
    });
  }
}
