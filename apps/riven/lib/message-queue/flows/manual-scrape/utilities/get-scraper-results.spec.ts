import { expect, vi } from "vitest";

import { it } from "#__tests__/test-context.ts";
import { flow } from "#message-queue/flows/producer.ts";

import { getScraperResults } from "./get-scraper-results.ts";

const createPluginNode = (
  pluginName: string,
  {
    returnvalue,
    failedReason,
  }: { returnvalue?: unknown; failedReason?: string },
) => ({
  job: {
    queueName: `riven.media-item.scrape.requested.plugin[${pluginName}]`,
    returnvalue,
    failedReason,
  },
});

it("reads each scraper's outcome and which scrapers found each info hash", async () => {
  vi.spyOn(flow, "getFlow").mockResolvedValue({
    job: {},
    children: [
      {
        job: { queueName: "scrape-item.parse-scrape-results" },
        children: [
          createPluginNode("@repo/plugin-torrentio", {
            returnvalue: {
              id: "c0ffee00-0000-4000-8000-000000000000",
              results: {
                ABCDEF1234567890ABCDEF1234567890ABCDEF12: "Movie 1080p",
                "1111111111111111111111111111111111111111": "Movie 720p",
              },
            },
          }),
          createPluginNode("@repo/plugin-comet", {
            failedReason: "Request timed out",
          }),
          createPluginNode("@repo/plugin-stremthru", {
            returnvalue: {
              id: "c0ffee00-0000-4000-8000-000000000000",
              results: {
                abcdef1234567890abcdef1234567890abcdef12: "Movie 1080p",
              },
            },
          }),
        ],
      },
    ],
  } as never);

  const { outcomes, foundBy } = await getScraperResults({
    id: "manual-scrape-job",
    queueName: "manual-scrape",
  });

  expect(outcomes).toStrictEqual([
    {
      plugin: "@repo/plugin-comet",
      succeeded: false,
      streamCount: 0,
      error: "Request timed out",
    },
    {
      plugin: "@repo/plugin-stremthru",
      succeeded: true,
      streamCount: 1,
      error: null,
    },
    {
      plugin: "@repo/plugin-torrentio",
      succeeded: true,
      streamCount: 2,
      error: null,
    },
  ]);

  expect(Object.fromEntries(foundBy)).toStrictEqual({
    abcdef1234567890abcdef1234567890abcdef12: [
      "@repo/plugin-torrentio",
      "@repo/plugin-stremthru",
    ],
    "1111111111111111111111111111111111111111": ["@repo/plugin-torrentio"],
  });
});

it("reports a scraper that returned an invalid response as failed", async () => {
  vi.spyOn(flow, "getFlow").mockResolvedValue({
    job: {},
    children: [
      {
        job: { queueName: "scrape-item.parse-scrape-results" },
        children: [
          createPluginNode("@repo/plugin-torrentio", {
            returnvalue: { unexpected: true },
          }),
        ],
      },
    ],
  } as never);

  const { outcomes } = await getScraperResults({
    id: "manual-scrape-job",
    queueName: "manual-scrape",
  });

  expect(outcomes).toStrictEqual([
    {
      plugin: "@repo/plugin-torrentio",
      succeeded: false,
      streamCount: 0,
      error: "The scraper didn't return any results",
    },
  ]);
});
