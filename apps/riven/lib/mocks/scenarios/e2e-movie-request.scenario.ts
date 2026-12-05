import { journeyFixtures } from "@repo/util-e2e";

import { defineE2eScenario } from "./utilities/define-e2e-scenario.ts";
import { createMovieRequestHandlers } from "./utilities/movie-request-handlers.ts";

const { movieRequest } = journeyFixtures;

/**
 * A user requests a movie, which Riven indexes from TMDB (in the baseline), scrapes, downloads from StremThru and completes.
 *
 * Two answers wait for the test to release their gate, so it can see the movie in each state:
 * Torrentio's waits for `movieRequest.scrapeGateKey`, so the movie stays indexed but not scraped,
 * and StremThru's answer to adding the torrent waits for `movieRequest.downloadGateKey`, so it stays scraped but not downloaded.
 */
export const e2eMovieRequestScenario = defineE2eScenario({
  scenarioName: "e2e-movie-request",
  handlers: createMovieRequestHandlers({
    scrapeGateKey: movieRequest.scrapeGateKey,
    downloadGateKey: movieRequest.downloadGateKey,
  }),
});
