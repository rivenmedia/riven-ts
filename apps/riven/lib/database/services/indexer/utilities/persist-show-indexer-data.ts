import {
  Episode,
  ItemRequest,
  Season,
  Show,
} from "@repo/util-plugin-sdk/dto/entities";
import { ItemRequestState } from "@repo/util-plugin-sdk/dto/enums/item-request-state.enum";
import { DateTime } from "@repo/util-plugin-sdk/helpers/dates";
import { MediaItemIndexError } from "@repo/util-plugin-sdk/schemas/events/media-item.index.error.event";
import { MediaItemIndexErrorIncorrectState } from "@repo/util-plugin-sdk/schemas/events/media-item.index.incorrect-state.event";

import { validateOrReject } from "class-validator";
import assert from "node:assert";

import { getValidationErrorMessage } from "#database/services/core/utilities/get-validation-error-message.ts";

import type { EntityManager } from "@mikro-orm/core";
import type { MediaItemIndexRequestedShowResponse } from "@repo/util-plugin-sdk/schemas/events/media-item.index.requested.event";

export type ShowIndexData =
  NonNullable<MediaItemIndexRequestedShowResponse>["item"];

interface PersistSeasonOptions {
  show: Show;
  season: ShowIndexData["seasons"][number];
  existingSeason: Season | undefined;
  itemRequest: ItemRequest;
  indexedAt: Date;
}

async function persistSeason(
  em: EntityManager,
  {
    show,
    season,
    existingSeason,
    itemRequest,
    indexedAt,
  }: PersistSeasonOptions,
) {
  const seasonTitle = [
    `Season ${season.number.toString().padStart(2, "0")}`,
    season.title,
  ]
    .filter(Boolean)
    .join(" - ");

  const seasonEntry = em.create(Season, {
    title: seasonTitle,
    fullTitle: `${show.title} - S${season.number.toString().padStart(2, "0")}`,
    number: season.number,
    tvdbId: show.tvdbId,
    imdbId: show.imdbId ?? null,
    /**
     * If the item request has specific seasons requested, only mark this season as requested if it's included in that list.
     *
     * Otherwise, request all non-special seasons. This is the default behaviour of list ingestion.
     */
    isRequested: itemRequest.seasons
      ? itemRequest.seasons.includes(season.number)
      : season.number > 0,
    itemRequest,
    indexedAt,
    episodes: [],
  });

  if (existingSeason) {
    seasonEntry.id = existingSeason.id;
  }

  show.seasons.add(seasonEntry);

  await em.upsert(Season, seasonEntry, {
    onConflictExcludeFields: [
      "createdAt",
      "failedScrapeAttempts",
      "indexedAt",
      "scrapedAt",
      "scrapedTimes",
      "state",
    ],
  });

  for (const episode of season.episodes) {
    const existingEpisode = existingSeason?.episodes.find(
      ({ number }) => number === episode.number,
    );

    const episodeEntry = em.create(Episode, {
      title: episode.title,
      fullTitle: `${seasonEntry.fullTitle}E${episode.number.toString().padStart(2, "0")} - ${episode.title}`,
      number: episode.number,
      absoluteNumber: episode.absoluteNumber,
      contentRating: episode.contentRating,
      runtime: episode.runtime,
      releaseDate: episode.airedAt
        ? DateTime.fromISO(episode.airedAt).toJSDate()
        : null,
      tvdbId: seasonEntry.tvdbId,
      imdbId: seasonEntry.imdbId ?? null,
      isRequested: seasonEntry.isRequested,
      itemRequest,
      indexedAt,
      isSpecial: seasonEntry.isSpecial,
      imdbSeasonNumber: episode.imdbNumbering?.seasonNumber ?? null,
      imdbEpisodeNumber: episode.imdbNumbering?.episodeNumber ?? null,
    });

    if (existingEpisode) {
      episodeEntry.id = existingEpisode.id;
    }

    seasonEntry.episodes.add(episodeEntry);
    show.episodes.add(episodeEntry);

    await em.upsert(Episode, episodeEntry, {
      onConflictExcludeFields: [
        "createdAt",
        "failedScrapeAttempts",
        "indexedAt",
        "scrapedAt",
        "scrapedTimes",
        "state",
        // Unknown IMDb numbering (e.g. the lookup failed) keeps the stored value
        ...(episode.imdbNumbering === undefined
          ? (["imdbSeasonNumber", "imdbEpisodeNumber"] as const)
          : []),
      ],
    });
  }
}

export async function persistShowIndexerData(
  em: EntityManager,
  item: ShowIndexData,
) {
  const itemRequest = await em.findOneOrFail(ItemRequest, {
    id: item.id,
  });

  const processableStates = ItemRequestState.extract([
    "requested",
    "processing",
    "ongoing",
    "unreleased",
  ]);

  assert.ok(
    processableStates.safeParse(itemRequest.state).success,
    new MediaItemIndexErrorIncorrectState({
      item: itemRequest,
    }),
  );

  const existingShow = await em.getRepository(Show).findOne(
    {
      itemRequest: { id: itemRequest.id },
    },
    { populate: ["$infer", "seasons:ref", "seasons.episodes:ref"] },
  );

  const isAdditionalSeasonRequest = Boolean(
    await existingShow?.seasons.loadCount({
      where: {
        isRequested: true,
        isSpecial: false,
        scrapedTimes: 0,
        episodes: {
          $every: {
            scrapedTimes: 0,
          },
        },
      },
    }),
  );

  if (existingShow?.status === "ended" && itemRequest.state === "completed") {
    throw new MediaItemIndexError({
      item: itemRequest,
      error: `${existingShow.fullTitle} has already been ingested and will not be re-indexed.`,
    });
  }

  const { tvdbId } = itemRequest;

  assert.ok(
    tvdbId,
    new MediaItemIndexError({
      item: itemRequest,
      error: "Item request is missing tvdbId",
    }),
  );

  try {
    const indexedAt = DateTime.utc().toJSDate();
    const show = em.create(Show, {
      title: item.title,
      fullTitle: item.title,
      contentRating: item.contentRating,
      posterPath: item.posterUrl ?? existingShow?.posterPath ?? null,
      country: item.country ?? existingShow?.country ?? null,
      language: item.language ?? existingShow?.language ?? null,
      rating: item.rating ?? existingShow?.rating ?? null,
      status: item.status,
      tvdbId,
      imdbId: item.imdbId ?? itemRequest.imdbId ?? null,
      itemRequest,
      isRequested: true, // Shows will always be considered to be requested
      network: item.network,
      aliases: item.aliases,
      genres: item.genres.map((genre) => genre.toLowerCase()),
      nextAirDate: null, // Reset the next air date; it will be recalculated during episode processing
      indexedAt,
      seasons: [],
      episodes: [],
    });

    if (existingShow) {
      show.id = existingShow.id;
    }

    await em.upsert(Show, show, {
      onConflictExcludeFields: [
        "createdAt",
        "indexedAt",
        "failedScrapeAttempts",
        "scrapedAt",
        "scrapedTimes",
        "state",
      ],
    });

    for (const season of Object.values(item.seasons)) {
      await persistSeason(em, {
        show,
        season,
        existingSeason: existingShow?.seasons.find(
          ({ number }) => number === season.number,
        ),
        itemRequest,
        indexedAt,
      });
    }

    // Re-upsert to compute dynamic properties (e.g. nextAirDate) on the show
    await em.upsert(Show, show, {
      onConflictExcludeFields: [
        "createdAt",
        "failedScrapeAttempts",
        "indexedAt",
        "scrapedAt",
        "scrapedTimes",
        "state",
      ],
    });

    await validateOrReject(show);

    const isPartialRequest = itemRequest.seasons
      ? itemRequest.seasons.length > 0 &&
        itemRequest.seasons.length <
          show.seasons.filter((season) => !season.isSpecial).length
      : false;

    em.assign(itemRequest, {
      isPartialRequest,
      ...(!isPartialRequest && {
        // If the request is not a partial request, clear the seasons filter.
        // This allows future re-indexing to attempt downloads without user input.
        seasons: null,
      }),
      // Fill in any missing external IDs to prevent re-requests of the same item
      ...(!itemRequest.imdbId && show.imdbId && { imdbId: show.imdbId }),
      ...(!itemRequest.tvdbId && show.tvdbId && { tvdbId: show.tvdbId }),
    });

    return {
      item: show,
      isReindex: Boolean(existingShow),
      isAdditionalSeasonRequest,
    };
  } catch (error) {
    throw new MediaItemIndexError({
      item: itemRequest,
      error: getValidationErrorMessage(error),
    });
  }
}
