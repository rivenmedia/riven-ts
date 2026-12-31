import { journeyFixtures } from "@repo/util-e2e";

import { DateTime } from "luxon";

import { CompletedMovieSeeder } from "#database/seeders/movies/completed-movie.seeder.ts";

import { defineE2eScenario } from "./utilities/define-e2e-scenario.ts";
import { createMovieRequestHandlers } from "./utilities/movie-request-handlers.ts";

const { manualScrape } = journeyFixtures;

/**
 * A manager scrapes a completed movie by hand, which the baseline answers TMDB for, and picks a stream for Riven to download.
 *
 * Torrentio finds the ranked torrents and a trash torrent that ranking drops. StremThru has them all cached,
 * and its answer to adding the selected torrent waits for `manualScrape.downloadGateKey`, so the movie stays scraped until the test releases it.
 */
export const e2eManualScrapeScenario = defineE2eScenario({
  scenarioName: "e2e-manual-scrape",
  async seed(em) {
    // A movie is only completed once it has a stream and a file, which the seeder adds
    const movieSeeder = new CompletedMovieSeeder();

    await movieSeeder.run(em);

    const { movie } = movieSeeder.context;
    const itemRequest = await movie.itemRequest.loadOrFail();
    const releaseDate = DateTime.fromISO(manualScrape.movie.releaseDate);

    em.assign(itemRequest, {
      tmdbId: manualScrape.movie.tmdbId.toString(),
      imdbId: manualScrape.movie.imdbId,
    });
    em.assign(movie, {
      title: manualScrape.movie.title,
      tmdbId: manualScrape.movie.tmdbId.toString(),
      imdbId: manualScrape.movie.imdbId,
      releaseDate: releaseDate.toJSDate(),
      year: releaseDate.year,
    });

    await em.flush();
  },
  handlers: createMovieRequestHandlers({
    downloadGateKey: manualScrape.downloadGateKey,
    torrents: [...manualScrape.rankedTorrents, manualScrape.trashTorrent],
  }),
});
