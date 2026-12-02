import { journeyFixtures } from "@repo/util-e2e";

import { HttpResponse, http } from "msw/http";

import { defineE2eScenario } from "./utilities/define-e2e-scenario.ts";
import { createMovieRequestHandlers } from "./utilities/movie-request-handlers.ts";

const { queues } = journeyFixtures;

/**
 * An admin watches the queue pages while Riven processes a requested movie, which it indexes from TMDB (in the baseline),
 * scrapes, downloads from StremThru and completes, as in `e2e-movie-request`.
 *
 * Torrentio's answer waits for `queues.scrapeGateKey`, so its scrape job stays active until the test releases it.
 * The download isn't held. SubDL's subtitle search fails, so its subtitle job fails, and the flow it's part of ignores the failure.
 */
export const e2eQueuesScenario = defineE2eScenario({
  scenarioName: "e2e-queues",
  handlers: [
    // The scrapers swallow their errors, so a failed subtitle search is the failure a flow ignores
    http.get("https://api.subdl.com/api/v1/subtitles", ({ request }) =>
      new URL(request.url).searchParams.get("tmdb_id") ===
      queues.movie.tmdbId.toString()
        ? HttpResponse.json({
            status: false,
            error: "The E2E subtitle search failed",
          })
        : undefined,
    ),
    ...createMovieRequestHandlers({ scrapeGateKey: queues.scrapeGateKey }),
  ],
});
