interface JourneyMovie {
  tmdbId: number;
  title: string;
  /** TMDB's `YYYY-MM-DD` release date */
  releaseDate: string;
}

interface JourneyShow {
  tmdbId: number;
  tvdbId: number;
  title: string;
  /** TMDB's `YYYY-MM-DD` first air date */
  firstAirDate: string;
}

const library = {
  movie: {
    tmdbId: 346_364,
    title: "It",
    releaseDate: "2017-09-08",
    year: 2017,
    posterUrl:
      "https://image.tmdb.org/t/p/w300/9E2y5Q7WlCVNEhP5GiVTjhEhx1o.jpg",
    state: "completed",
  },
  show: {
    tmdbId: 94_605,
    tvdbId: 371_028,
    title: "Arcane",
    firstAirDate: "2021-11-06",
    year: 2021,
    posterUrl:
      "https://image.tmdb.org/t/p/w300/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg",
    state: "indexed",
  },
} as const;

const { movie: libraryMovie, show: libraryShow } = library;

const movieRequest = {
  tmdbId: 157_336,
  imdbId: "tt0816692",
  title: "Interstellar",
  releaseDate: "2014-11-05",
  /** The one torrent the scrapers find, whose title is the file name without its extension */
  infohash: "5e2e5e2e5e2e5e2e5e2e5e2e5e2e5e2e5e2e5e2e",
  fileName: "Interstellar.2014.1080p.BluRay.x264-RIVEN.mkv",
  /** Holds Torrentio's answer to the scrape, so the movie stays indexed until the test releases it */
  scrapeGateKey: "movie-request.torrentio-streams",
  /** Holds StremThru's answer to adding the torrent, so the movie stays scraped until the test releases it */
  downloadGateKey: "movie-request.add-magnet",
} as const;

interface JourneyTorrent {
  infohash: string;
  /** The torrent's one file. The torrent's title is its name without the extension. */
  fileName: string;
}

const manualScrape = {
  /** The completed movie the manager scrapes by hand, which the baseline answers TMDB for */
  movie: {
    tmdbId: movieRequest.tmdbId,
    imdbId: movieRequest.imdbId,
    title: movieRequest.title,
    releaseDate: movieRequest.releaseDate,
  },
  /** The torrents Torrentio finds that pass ranking */
  rankedTorrents: [
    {
      infohash: "6e2e6e2e6e2e6e2e6e2e6e2e6e2e6e2e6e2e6e2e",
      fileName: "Interstellar.2014.1080p.BluRay.x264-RIVEN.mkv",
    },
    {
      infohash: "7e2e7e2e7e2e7e2e7e2e7e2e7e2e7e2e7e2e7e2e",
      fileName: "Interstellar.2014.1080p.WEB-DL.x264-RIVEN.mkv",
    },
  ],
  /** A torrent Torrentio finds that ranking drops as trash, so the dialog never shows it */
  trashTorrent: {
    infohash: "8e2e8e2e8e2e8e2e8e2e8e2e8e2e8e2e8e2e8e2e",
    fileName: "Interstellar.2014.CAM.x264-RIVEN.mkv",
  },
  /** Holds StremThru's answer to adding the selected torrent, so the movie stays scraped until the test releases it */
  downloadGateKey: "manual-scrape.add-magnet",
} as const;

/**
 * The data a journey's mock scenario serves and its spec asserts on, keyed by journey.
 * Each journey adds its own entry, so the scenario and the spec share one source.
 */
export const journeyFixtures = {
  /** What the library lists, and the details of its movie */
  library,
  /** What the settings pages list */
  settings: {
    /** The custom ranking profile that the ranking tests edit */
    customProfile: {
      name: "Mine",
      description: "My own tweaks.",
    },
    /** The ranking profile the tests create */
    newProfile: {
      name: "Anime",
      description: "Prefers dual audio releases.",
    },
  },
  /** What the home page shows from TMDB */
  home: {
    nowPlaying: {
      tmdbId: 603_692,
      title: "John Wick: Chapter 4",
      releaseDate: "2023-03-24",
    },
    trendingMoviesToday: {
      tmdbId: 299_534,
      title: "Avengers: Endgame",
      releaseDate: "2019-04-24",
    },
    trendingMoviesThisWeek: {
      tmdbId: 1_368_337,
      title: "The Odyssey",
      releaseDate: "2026-07-17",
    },
    trendingShows: {
      today: {
        tmdbId: 1396,
        tvdbId: 81_189,
        title: "Breaking Bad",
        firstAirDate: "2008-01-20",
      },
      // The library's show, so TMDB answers consistently for it
      thisWeek: libraryShow,
    },
  },
  /** The details of items that haven't been requested, which come from the library's movie and show */
  mediaDetails: {
    unrequestedMovie: {
      ...libraryMovie,
      overview:
        "In a small town in Maine, seven children known as The Losers Club come face to face with life problems, bullies and a monster that takes the shape of a clown called Pennywise.",
      cast: [
        {
          tmdbId: 1_500_001,
          name: "Jaeden Martell",
          character: "Bill Denbrough",
        },
      ],
      recommendation: { tmdbId: 1_500_002, title: "Clown in a Cornfield" },
      similar: { tmdbId: 1_500_003, title: "It Chapter 2" },
    },
    unrequestedShow: {
      ...libraryShow,
      overview:
        "Amid the stark discord of twin cities Piltover and Zaun, two sisters fight on rival sides of a war between magic technologies and clashing convictions.",
      cast: [
        { tmdbId: 1_500_101, name: "Ella Purnell", character: "Jinx" },
        { tmdbId: 1_500_102, name: "Hailee Steinfeld", character: "Vi" },
      ],
    },
    season: {
      tvdbId: 1_886_658,
      number: 1,
      title: "Season 1",
    },
    episode: {
      tvdbId: 8_001_007,
      number: 7,
      title: "The Boy Savior",
      airDate: "2021-11-20",
      cast: [{ tmdbId: 1_500_102, name: "Hailee Steinfeld", character: "Vi" }],
    },
  },
  /** The movie a user requests, which Riven scrapes, downloads and completes */
  movieRequest,
  /** What a manager sees when they scrape a completed movie by hand and pick a stream */
  manualScrape,
  /** What the queue pages show while an admin watches Riven process a requested movie */
  queues: {
    // The requested movie, as the baseline answers TMDB for it, and its details page renders through `"use cache"`
    movie: {
      tmdbId: movieRequest.tmdbId,
      imdbId: movieRequest.imdbId,
      title: movieRequest.title,
      releaseDate: movieRequest.releaseDate,
    },
    /** Holds Torrentio's answer to the scrape, so its scrape job stays active until the test releases it */
    scrapeGateKey: "queues.torrentio-streams",
  },
} as const satisfies {
  library: {
    movie: JourneyMovie & { year: number; posterUrl: string; state: string };
    show: JourneyShow & { year: number; posterUrl: string; state: string };
  };
  home: {
    nowPlaying: JourneyMovie;
    trendingMoviesToday: JourneyMovie;
    trendingMoviesThisWeek: JourneyMovie;
    trendingShows: Record<"today" | "thisWeek", JourneyShow>;
  };
  movieRequest: JourneyMovie & {
    imdbId: string;
    infohash: string;
    fileName: string;
    scrapeGateKey: string;
    downloadGateKey: string;
  };
  manualScrape: {
    movie: JourneyMovie & { imdbId: string };
    rankedTorrents: readonly [JourneyTorrent, JourneyTorrent];
    trashTorrent: JourneyTorrent;
    downloadGateKey: string;
  };
  queues: {
    movie: JourneyMovie & { imdbId: string };
    scrapeGateKey: string;
  };
} & Record<string, unknown>;
