import { expect, it } from "vitest";

import { getJob } from "../_fixtures/fixture-data.ts";
import {
  mediaItemDetailsPath,
  toFlowTree,
  toJobSummary,
  toQueueSummary,
  toThroughput,
} from "./map-queue-data.ts";

import type {
  JobFlowEntryFragment,
  JobMediaItemFragment,
  QueueJobFragment,
  QueueSummaryFragment,
  QueueThroughputFragment,
} from "./queue-fragments.typegen.ts";

const severanceEpisode = () =>
  ({
    __typename: "Episode",
    id: "5521",
    number: 7,
    seasonNumber: 2,
    show: {
      __typename: "Show",
      id: "88",
      title: "Severance",
      primaryExternalId: "s1",
    },
  }) satisfies JobMediaItemFragment;

const queueJob = (overrides: Partial<QueueJobFragment> = {}) =>
  ({
    __typename: "QueueJob",
    id: "48190",
    name: "Severance S02E07",
    queueName: "process-media-item",
    state: "WAITING_CHILDREN",
    attemptsMade: 0,
    maxAttempts: 3,
    createdAt: "2026-11-26T13:49:50.000Z",
    processedAt: null,
    finishedAt: null,
    runAt: null,
    delayReason: null,
    progress: null,
    failedReason: null,
    children: { __typename: "JobChildren", completed: 1, total: 2 },
    parent: null,
    mediaItem: severanceEpisode(),
    ...overrides,
  }) satisfies QueueJobFragment;

const flowEntry = (
  entry: Pick<
    JobFlowEntryFragment,
    "id" | "queueName" | "state" | "parentId" | "parentQueueName"
  >,
  failureIgnoredByParent = false,
) =>
  ({
    __typename: "JobFlowEntry",
    failureIgnoredByParent,
    hiddenChildCount: 0,
    queueKnown: true,
    ...entry,
  }) satisfies JobFlowEntryFragment;

it("rebuilds job 48213's flow from a flat list, with children in list order", () => {
  const entries = [
    flowEntry({
      id: "48177",
      queueName: "process-item-request",
      state: "COMPLETED",
      parentId: null,
      parentQueueName: null,
    }),
    flowEntry({
      id: "48190",
      queueName: "process-media-item",
      state: "WAITING_CHILDREN",
      parentId: "48177",
      parentQueueName: "process-item-request",
    }),
    flowEntry({
      id: "48213",
      queueName: "scrape-item",
      state: "FAILED",
      parentId: "48190",
      parentQueueName: "process-media-item",
    }),
    flowEntry(
      {
        id: "48214",
        queueName: "riven.media-item.scrape.requested.plugin[torrentio]",
        state: "FAILED",
        parentId: "48213",
        parentQueueName: "scrape-item",
      },
      true,
    ),
    flowEntry({
      id: "48215",
      queueName: "riven.media-item.scrape.requested.plugin[comet]",
      state: "COMPLETED",
      parentId: "48213",
      parentQueueName: "scrape-item",
    }),
    flowEntry({
      id: "48216",
      queueName: "parse-scrape-results",
      state: "COMPLETED",
      parentId: "48213",
      parentQueueName: "scrape-item",
    }),
  ];

  expect(toFlowTree(entries)).toStrictEqual(
    getJob("scrape-item", "48213")?.flow,
  );
});

it("links each job to its parent by queue and id, in any order", () => {
  const tree = toFlowTree([
    flowEntry({
      id: "9",
      queueName: "process-item-request",
      state: "FAILED",
      parentId: "7",
      parentQueueName: "scrape-item",
    }),
    flowEntry({
      id: "7",
      queueName: "process-item-request",
      state: "WAITING_CHILDREN",
      parentId: null,
      parentQueueName: null,
    }),
    flowEntry({
      id: "7",
      queueName: "scrape-item",
      state: "WAITING_CHILDREN",
      parentId: "7",
      parentQueueName: "process-item-request",
    }),
    flowEntry({
      id: "5",
      queueName: "parse-scrape-results",
      state: "COMPLETED",
      parentId: "7",
      parentQueueName: "process-item-request",
    }),
  ]);

  expect(tree).toMatchObject({
    id: "7",
    queueName: "process-item-request",
    children: [
      {
        id: "7",
        queueName: "scrape-item",
        children: [
          { id: "9", queueName: "process-item-request", children: [] },
        ],
      },
      { id: "5", queueName: "parse-scrape-results", children: [] },
    ],
  });
});

it("marks a flow job whose queue Riven doesn't know", () => {
  const tree = toFlowTree([
    flowEntry({
      id: "1",
      queueName: "riven.media-item.scrape.requested.plugin[stremthru]",
      state: "COMPLETED",
      parentId: null,
      parentQueueName: null,
    }),
    {
      ...flowEntry({
        id: "2",
        queueName: "some-unknown-queue",
        state: "COMPLETED",
        parentId: "1",
        parentQueueName: "riven.media-item.scrape.requested.plugin[stremthru]",
      }),
      queueKnown: false,
    },
  ]);

  expect(tree).not.toHaveProperty("queueKnown");
  expect(tree.children[0]).toMatchObject({
    queueName: "some-unknown-queue",
    queueKnown: false,
  });
});

it("builds a movie's details path", () => {
  expect(
    mediaItemDetailsPath({
      __typename: "Movie",
      id: "12",
      title: "Dune: Part Two",
      year: 2024,
      primaryExternalId: "693134",
    }),
  ).toBe("/details/media/movie/693134");
});

it("builds an episode's details path", () => {
  expect(mediaItemDetailsPath(severanceEpisode())).toBe(
    "/details/media/show/s1/seasons/2/episodes/7",
  );
});

it("maps WAITING_CHILDREN to waiting-children", () => {
  expect(toJobSummary(queueJob()).state).toBe("waiting-children");
});

it("leaves out progress when it's null", () => {
  expect(toJobSummary(queueJob())).not.toHaveProperty("progress");
  expect(
    toJobSummary(queueJob({ state: "ACTIVE", progress: 40 })).progress,
  ).toBe(40);
});

it("titles an episode by its show, with the season and episode", () => {
  expect(toJobSummary(queueJob()).mediaItem).toStrictEqual({
    title: "Severance",
    subtitle: "Season 2, episode 7",
    detailsPath: "/details/media/show/s1/seasons/2/episodes/7",
  });
});

const fetchQueueSummary = (overrides: Partial<QueueSummaryFragment> = {}) =>
  ({
    __typename: "QueueSummary",
    name: "@repo/plugin-stremthru-StremThruTorzAPI-fetch-queue",
    kind: "FETCH",
    isPaused: false,
    plugin: {
      __typename: "QueuePlugin",
      id: "@repo/plugin-stremthru",
      displayName: "StremThru",
    },
    counts: {
      __typename: "JobCounts",
      waiting: 1,
      prioritized: 0,
      waitingChildren: 0,
      active: 2,
      delayed: 0,
      failed: 0,
      completed: 40,
      paused: 0,
    },
    ...overrides,
  }) satisfies QueueSummaryFragment;

it("maps a fetch queue with the plugin it serves", () => {
  expect(toQueueSummary(fetchQueueSummary())).toStrictEqual({
    kind: "fetch",
    name: "@repo/plugin-stremthru-StremThruTorzAPI-fetch-queue",
    isPaused: false,
    counts: {
      waiting: 1,
      prioritized: 0,
      "waiting-children": 0,
      active: 2,
      delayed: 0,
      failed: 0,
      completed: 40,
      paused: 0,
    },
    plugin: { id: "@repo/plugin-stremthru", displayName: "StremThru" },
  });
});

it("refuses a fetch queue without its plugin", () => {
  expect(() => toQueueSummary(fetchQueueSummary({ plugin: null }))).toThrow(
    "Fetch queue @repo/plugin-stremthru-StremThruTorzAPI-fetch-queue has no plugin",
  );
});

it("maps a throughput result field for field", () => {
  const result = {
    __typename: "QueueThroughput",
    range: "TWO_WEEKS",
    availableRanges: ["ONE_HOUR", "ONE_DAY", "ONE_WEEK", "TWO_WEEKS"],
    retention: "TWO_WEEKS",
    recordingSince: "2026-11-20T09:13:00.000Z",
    slots: [
      {
        __typename: "ThroughputSlot",
        start: "2026-11-26T10:00:00.000Z",
        end: "2026-11-26T12:00:00.000Z",
        completed: 0,
        failed: 0,
        recorded: false,
      },
      {
        __typename: "ThroughputSlot",
        start: "2026-11-26T12:00:00.000Z",
        end: "2026-11-26T14:00:00.000Z",
        completed: 812,
        failed: 9,
        recorded: true,
      },
    ],
  } satisfies QueueThroughputFragment;

  expect(toThroughput(result)).toStrictEqual({
    range: "14d",
    availableRanges: ["1h", "24h", "7d", "14d"],
    retention: "TWO_WEEKS",
    recordingSince: "2026-11-20T09:13:00.000Z",
    slots: [
      {
        start: "2026-11-26T10:00:00.000Z",
        end: "2026-11-26T12:00:00.000Z",
        completed: 0,
        failed: 0,
        recorded: false,
      },
      {
        start: "2026-11-26T12:00:00.000Z",
        end: "2026-11-26T14:00:00.000Z",
        completed: 812,
        failed: 9,
        recorded: true,
      },
    ],
  });
});
