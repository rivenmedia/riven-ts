import { expect } from "vitest";

import { it } from "#__tests__/test-context.ts";

import { enqueueManualScrape } from "./enqueue-manual-scrape.ts";

it("creates a manual scrape job that parses the results of a scrape job for each scraper plugin", async ({
  mockFlowProcessorContext: { plugins },
  indexedMovieContext: { indexedMovie },
  getFirstAddedFlowJob,
}) => {
  await enqueueManualScrape({
    item: indexedMovie,
    subscribers: plugins
      .values()
      .map(({ config }) => config)
      .toArray(),
  });

  expect(getFirstAddedFlowJob()).toMatchObject({
    name: `Manual scrape: ${indexedMovie.fullTitle}`,
    queueName: "manual-scrape",
    data: { id: indexedMovie.id },
    opts: {
      attempts: 1,
      rivenContext: { mediaItemId: indexedMovie.id },
    },
    children: [
      {
        queueName: "scrape-item.parse-scrape-results",
        data: { id: indexedMovie.id, title: indexedMovie.fullTitle },
        opts: { failParentOnFailure: true },
        children: [
          {
            name: `@repo/plugin-test - Scrape ${indexedMovie.fullTitle}`,
            queueName:
              "riven.media-item.scrape.requested.plugin[@repo/plugin-test]",
            data: { item: indexedMovie.id },
            opts: { ignoreDependencyOnFailure: true },
          },
        ],
      },
    ],
  });
});
