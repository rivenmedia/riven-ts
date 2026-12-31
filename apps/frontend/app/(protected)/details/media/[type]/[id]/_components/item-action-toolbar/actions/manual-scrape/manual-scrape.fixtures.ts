import type { RankedStream } from "./_components/ranked-stream-table.tsx";
import type { ManualScrapeMediaItemMutation } from "./_mutations/manual-scrape.mutation.typegen.ts";

export const rankedStreams = [
  {
    __typename: "RankedStream",
    infoHash: "3f8f219568b8b229581dddd7bc5a5e889e906a9b",
    rawTitle: "Inception.2010.2160p.UHD.BluRay.REMUX.HDR.HEVC.TrueHD.Atmos.7.1",
    parsedData: {
      resolution: "2160p",
      quality: "BluRay REMUX",
      remux: true,
      codec: "hevc",
      hdr: ["HDR"],
      audio: ["TrueHD", "Atmos"],
      channels: ["7.1"],
      languages: [],
      seasons: [],
      episodes: [],
    },
    rank: 27_500,
    isActive: false,
    blacklistedOn: [],
    cachedOn: [
      {
        __typename: "DownloaderProvider",
        plugin: "@repo/plugin-stremthru",
        displayName: "StremThru",
        provider: "torbox",
      },
    ],
    foundBy: ["@repo/plugin-torrentio", "@repo/plugin-comet"],
    previouslyFound: true,
  },
  {
    __typename: "RankedStream",
    infoHash: "08ada5a7a6183aae1e09d831df6748d566095a10",
    rawTitle: "Inception.2010.1080p.BluRay.x264.DTS-HD.MA.5.1-FGT",
    parsedData: {
      resolution: "1080p",
      quality: "BluRay",
      codec: "avc",
      audio: ["DTS Lossless"],
      channels: ["5.1"],
      languages: [],
      seasons: [],
      episodes: [],
    },
    rank: 12_000,
    isActive: true,
    blacklistedOn: [],
    cachedOn: [
      {
        __typename: "DownloaderProvider",
        plugin: "@repo/plugin-stremthru",
        displayName: "StremThru",
        provider: "torbox",
      },
    ],
    foundBy: ["@repo/plugin-torrentio"],
    previouslyFound: true,
  },
  {
    __typename: "RankedStream",
    infoHash: "c9e15763f722f23e98a29decdfae341b98d53056",
    rawTitle: "Inception (2010) 1080p WEB-DL DDP5.1 H.264 MULTi",
    parsedData: {
      resolution: "1080p",
      quality: "WEB-DL",
      codec: "avc",
      audio: ["Dolby Digital Plus"],
      channels: ["5.1"],
      languages: ["en", "fr", "de"],
      seasons: [],
      episodes: [],
    },
    rank: 9250,
    isActive: false,
    blacklistedOn: [
      {
        __typename: "DownloaderProvider",
        plugin: "@repo/plugin-stremthru",
        displayName: "StremThru",
        provider: "realdebrid",
      },
    ],
    cachedOn: [],
    foundBy: ["@repo/plugin-comet"],
    previouslyFound: false,
  },
] as const satisfies RankedStream[];

const withoutCache = (stream: RankedStream): RankedStream => ({
  ...stream,
  cachedOn: [],
});

/**
 * The ranked streams, as if none of the downloaders had them cached.
 */
export const uncachedRankedStreams = rankedStreams.map(withoutCache);

export const seasonPackStream = {
  __typename: "RankedStream",
  infoHash: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  rawTitle: "Breaking.Bad.S01.1080p.BluRay.x265.10bit.AAC.5.1",
  parsedData: {
    resolution: "1080p",
    quality: "BluRay",
    codec: "hevc",
    bitDepth: "10bit",
    audio: ["AAC"],
    channels: ["5.1"],
    languages: [],
    seasons: [1],
    episodes: [],
  },
  rank: 8000,
  isActive: false,
  blacklistedOn: [],
  cachedOn: [],
  foundBy: ["@repo/plugin-torrentio"],
  previouslyFound: false,
} as const satisfies RankedStream;

export const scraperNames: ReadonlyMap<string, string> = new Map([
  ["@repo/plugin-torrentio", "Torrentio"],
  ["@repo/plugin-comet", "Comet"],
]);

export const manualScrapeResult = {
  __typename: "ManualScrapeResult",
  scrapedAt: "2026-12-30T12:00:00.000Z",
  expiresAt: "2026-12-30T12:30:00.000Z",
  scrapers: [
    {
      __typename: "ScraperOutcome",
      plugin: "@repo/plugin-comet",
      displayName: "Comet",
      succeeded: true,
      streamCount: 41,
      error: null,
    },
    {
      __typename: "ScraperOutcome",
      plugin: "@repo/plugin-torrentio",
      displayName: "Torrentio",
      succeeded: true,
      streamCount: 87,
      error: null,
    },
    {
      __typename: "ScraperOutcome",
      plugin: "@repo/plugin-stremthru",
      displayName: "StremThru",
      succeeded: false,
      streamCount: 0,
      error: "Request timed out",
    },
  ],
  isCacheChecked: true,
  showCachedOnlyByDefault: true,
  streams: rankedStreams,
} as const satisfies ManualScrapeMediaItemMutation["manualScrapeMediaItem"];
