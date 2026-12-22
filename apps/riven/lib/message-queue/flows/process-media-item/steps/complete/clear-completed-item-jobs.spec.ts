import { MediaItem } from "@repo/util-plugin-sdk/dto/entities";

import assert from "node:assert";
import { expect } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";
import { ProcessMediaItemFlow } from "#message-queue/flows/process-media-item/process-media-item.schema.ts";
import { createQueue } from "#message-queue/utilities/create-queue.ts";

import { clearCompletedItemJobs } from "./clear-completed-item-jobs.ts";

const deduplicationFor = ({ id, type }: MediaItem) => ({
  id: `process-${type}-${id}`,
});

const it = baseIt
  .extend("queue", ({}, { onCleanup }) => {
    const queue = createQueue("process-media-item");

    onCleanup(async () => {
      await queue.close();
    });

    return queue;
  })
  .extend("addDelayedJobs", ({ queue }) => async (...items: MediaItem[]) => {
    for (const item of items) {
      await queue.add(
        item.fullTitle,
        {},
        { delay: 60_000, deduplication: deduplicationFor(item) },
      );
    }
  })
  .extend("getItemsWithJob", ({ queue }) => async (...items: MediaItem[]) => {
    const jobIds = await Promise.all(
      items.map(async (item) =>
        queue.getDeduplicationJobId(deduplicationFor(item).id),
      ),
    );

    return items.filter((_item, index) => jobIds[index]);
  })
  .extend(
    "clearJobsAfter",
    ({ em }) =>
      async ({ id }: MediaItem) =>
        clearCompletedItemJobs(
          await em.fork().getRepository(MediaItem).findOneOrFail(id),
        ),
  );

it("clears the jobs of a season and show that were completed by an episode", async ({
  completedShowContext: {
    completedShow,
    seasons: [season, otherSeason],
    episodes: [episode],
  },
  addDelayedJobs,
  clearJobsAfter,
  getItemsWithJob,
}) => {
  assert.ok(season && otherSeason && episode);

  const items = [completedShow, season, otherSeason, episode];

  await addDelayedJobs(...items);
  await clearJobsAfter(episode);

  // Neither the episode's own job, nor the jobs that it can't have made obsolete, are touched
  await expect(getItemsWithJob(...items)).resolves.toStrictEqual([
    otherSeason,
    episode,
  ]);
});

it("keeps the jobs of a season and show that are still incomplete", async ({
  seeders: { seedPartiallyCompletedShow },
  addDelayedJobs,
  clearJobsAfter,
  getItemsWithJob,
}) => {
  const {
    show,
    seasons: [season] = [],
    episodes: [, completedEpisode] = [],
  } = await seedPartiallyCompletedShow();

  assert.ok(season && completedEpisode);

  await addDelayedJobs(show, season);
  await clearJobsAfter(completedEpisode);

  await expect(getItemsWithJob(show, season)).resolves.toStrictEqual([
    show,
    season,
  ]);
});

it("clears the jobs of the episodes that were completed by a season", async ({
  seeders: { seedPartiallyCompletedShow },
  addDelayedJobs,
  clearJobsAfter,
  getItemsWithJob,
}) => {
  const {
    seasons: [season] = [],
    episodes: [incompleteEpisode, completedEpisode] = [],
  } = await seedPartiallyCompletedShow();

  assert.ok(season && incompleteEpisode && completedEpisode);

  const items = [season, incompleteEpisode, completedEpisode];

  await addDelayedJobs(...items);
  await clearJobsAfter(season);

  await expect(getItemsWithJob(...items)).resolves.toStrictEqual([
    season,
    incompleteEpisode,
  ]);
});

it("clears the jobs of the seasons and episodes that were completed by a show", async ({
  completedShowContext: {
    completedShow,
    seasons: [season],
    episodes: [episode],
  },
  addDelayedJobs,
  clearJobsAfter,
  getItemsWithJob,
}) => {
  assert.ok(season && episode);

  const items = [completedShow, season, episode];

  await addDelayedJobs(...items);
  await clearJobsAfter(completedShow);

  await expect(getItemsWithJob(...items)).resolves.toStrictEqual([
    completedShow,
  ]);
});

it("leaves a job alone while it is running", async ({
  completedShowContext: {
    seasons: [season],
    episodes: [episode],
  },
  clearJobsAfter,
  createFlowWorker,
}) => {
  assert.ok(season && episode);

  const started = Promise.withResolvers<undefined>();
  const finish = Promise.withResolvers<undefined>();

  const { queue } = createFlowWorker(ProcessMediaItemFlow, async () => {
    started.resolve(undefined);

    await finish.promise;

    return null;
  });

  await queue.add(
    season.fullTitle,
    {},
    { deduplication: deduplicationFor(season) },
  );
  await started.promise;

  await clearJobsAfter(episode);

  await expect(queue.getActiveCount()).resolves.toBe(1);

  finish.resolve(undefined);
});

it("does nothing for a movie", async ({
  completedMovieContext: { completedMovie },
  addDelayedJobs,
  clearJobsAfter,
  getItemsWithJob,
}) => {
  await addDelayedJobs(completedMovie);
  await clearJobsAfter(completedMovie);

  await expect(getItemsWithJob(completedMovie)).resolves.toStrictEqual([
    completedMovie,
  ]);
});
