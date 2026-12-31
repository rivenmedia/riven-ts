import {
  BlacklistedStream,
  MediaItem,
  Season,
  Show,
  Stream,
} from "@repo/util-plugin-sdk/dto/entities";
import { parse } from "@repo/util-rank-torrent-name/parser";

import { ValidationError } from "@mikro-orm/core";
import {
  CreateRequestContext,
  Transactional,
} from "@mikro-orm/decorators/legacy";
import chalk from "chalk";
import { Duration } from "luxon";
import z from "zod";

import { BaseService } from "#database/services/core/base-service.ts";
import { ManualScrapeStreamNotFoundError } from "#database/services/manual-scrape/errors/manual-scrape-stream-not-found-error.ts";
import { resetMediaItem } from "#database/services/media-item/utilities/reset-media-item.ts";
import { redisCache } from "#utilities/redis-cache.ts";

import type { UUID } from "node:crypto";

/**
 * How long a manual scrape's streams can be selected for.
 */
export const MANUAL_SCRAPE_RESULT_TTL = Duration.fromObject({ minutes: 30 });

const CachedManualScrape = z.object({
  /**
   * The raw title of each ranked stream, keyed by info hash.
   */
  streams: z.record(z.string(), z.string()),
});

type CachedManualScrape = z.infer<typeof CachedManualScrape>;

const cacheKey = (mediaItemId: UUID) => `manual-scrape:${mediaItemId}`;

export class ManualScrapeService extends BaseService {
  public async cacheResult(mediaItemId: UUID, result: CachedManualScrape) {
    await redisCache.set(cacheKey(mediaItemId), JSON.stringify(result), {
      ttl: MANUAL_SCRAPE_RESULT_TTL.as("seconds"),
    });
  }

  public async getCachedResult(mediaItemId: UUID) {
    const cached = await redisCache.get(cacheKey(mediaItemId));

    if (!cached) {
      return null;
    }

    const { data } = CachedManualScrape.safeParse(JSON.parse(cached));

    return data ?? null;
  }

  @CreateRequestContext()
  public async getItemToManuallyScrape(id: UUID) {
    return this.#findItemToManuallyScrape(id);
  }

  async #findItemToManuallyScrape(id: UUID) {
    const item = await this.em.getRepository(MediaItem).findOneOrFail(id);

    if (!item.isRequested || item.state === "unreleased") {
      throw new ValidationError(
        `${chalk.bold(item.fullTitle)} is ${item.isRequested ? item.state : "not requested"} and cannot be manually scraped`,
        item,
      );
    }

    return item;
  }

  /**
   * @returns The item, followed by its seasons and episodes if it has any
   */
  @CreateRequestContext()
  public async getItemWithDescendants(id: UUID) {
    const item = await this.em.getRepository(MediaItem).findOneOrFail(id);
    const items: MediaItem[] = [item];

    if (item instanceof Show) {
      for (const season of await item.seasons.loadItems()) {
        items.push(season, ...(await season.episodes.loadItems()));
      }
    }

    if (item instanceof Season) {
      items.push(...(await item.episodes.loadItems()));
    }

    return items;
  }

  /**
   * Checks that the stream can be selected for the item, without changing anything.
   *
   * @returns The item
   * @throws {ManualScrapeStreamNotFoundError} If the stream isn't stored on the item or in its latest manual scrape
   */
  @CreateRequestContext()
  public async getItemToSelectStreamFor(id: UUID, infoHash: string) {
    const item = await this.#findItemToManuallyScrape(id);

    await this.#findParsedData(item, infoHash);

    return item;
  }

  /**
   * Replaces the item's streams with the selected stream, so that it is the only stream Riven downloads.
   *
   * The item and its descendants are reset first, and any blacklisting of the stream on them is removed,
   * because an item whose only stream is blacklisted is never downloaded.
   *
   * @returns The updated item
   */
  @CreateRequestContext()
  @Transactional()
  public async selectStream(id: UUID, infoHash: string) {
    const item = await this.#findItemToManuallyScrape(id);

    const parsedData = await this.#findParsedData(item, infoHash);

    const resetItems = await resetMediaItem(this.em, item);

    const stream = await this.em.upsert(
      Stream,
      { infoHash, parsedData },
      { onConflictAction: "ignore" },
    );

    item.streams.add(stream);

    const blacklistedStreams = await this.em.find(BlacklistedStream, {
      stream: infoHash,
      mediaItem: { $in: [...resetItems] },
    });

    this.em.remove(blacklistedStreams);

    return item;
  }

  async #findParsedData(item: MediaItem, infoHash: string) {
    const storedStreams = await item.streams.loadItems();
    const storedStream = storedStreams.find(
      (stream) => stream.infoHash === infoHash,
    );

    if (storedStream) {
      return storedStream.parsedData;
    }

    const cachedResult = await this.getCachedResult(item.id);
    const rawTitle = cachedResult?.streams[infoHash];

    if (!rawTitle) {
      throw new ManualScrapeStreamNotFoundError(infoHash, item.fullTitle);
    }

    return parse(rawTitle);
  }
}
