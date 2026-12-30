// oxlint-disable sonarjs/no-clear-text-protocols -- `.invalid` hosts never resolve, and MSW answers these requests in-process
import { journeyFixtures } from "@repo/util-e2e";

import { HttpResponse, http } from "msw/http";
import path from "node:path";

import { gates } from "#mocks/utilities/gates.ts";

const { movieRequest } = journeyFixtures;

const stremThru = "http://stremthru.e2e.invalid";

interface Torrent {
  infohash: string;
  /** The torrent's one file, whose name without the extension is the torrent's title */
  fileName: string;
}

const describeTorrent = ({ infohash, fileName }: Torrent) => {
  const file = { name: fileName, path: `/${fileName}`, size: 4_294_967_296 };

  return {
    infohash,
    name: path.parse(fileName).name,
    files: [file],
    // Once the store has downloaded the torrent, its file has a link to it, which Riven needs to keep the file
    downloadedFiles: [
      { ...file, link: `${stremThru}/e2e/files/${infohash}/${fileName}` },
    ],
  };
};

// Riven files movies under `movies` in the library, which the media servers find under their `/mount` default
const moviesLibraryPath = "/mount/movies";

const noContent = () => new HttpResponse(null, { status: 204 });

interface MovieRequestHandlersOptions {
  /** Holds Torrentio's answer to the scrape until the test releases it. Without one, the scrape isn't held. */
  scrapeGateKey?: string;
  /** Holds StremThru's answer to adding a torrent until the test releases it. Without one, the download isn't held. */
  downloadGateKey?: string;
  /** The torrents Torrentio finds, which are all cached on StremThru. By default, `movieRequest`'s one torrent. */
  torrents?: readonly Torrent[];
}

/**
 * The answers Riven needs to scrape, download and complete `journeyFixtures.movieRequest`'s movie, once it's indexed from TMDB (in the baseline).
 * Torrentio finds the torrents, the other scrapers find nothing, StremThru downloads the one Riven picks, and the media servers and notifications accept it.
 */
export const createMovieRequestHandlers = ({
  scrapeGateKey,
  downloadGateKey,
  torrents: torrentFixtures = [movieRequest],
}: MovieRequestHandlersOptions) => {
  const torrents = new Map(
    torrentFixtures.map((torrent) => [
      torrent.infohash,
      describeTorrent(torrent),
    ]),
  );

  return [
    // Scrape: Torrentio finds the torrents, and the other scrapers find nothing
    http.get("https://torrentio.strem.fun/*", async ({ request }) => {
      if (
        !new URL(request.url).pathname.endsWith(
          `/stream/movie/${movieRequest.imdbId}.json`,
        )
      ) {
        return undefined;
      }

      if (scrapeGateKey !== undefined && !(await gates.wait(scrapeGateKey))) {
        // The instance is being reset. Finding nothing ends the scrape without a retry.
        return HttpResponse.json({ streams: [] });
      }

      return HttpResponse.json({
        streams: torrents
          .values()
          .map(({ infohash, name }) => ({
            title: `${name}\n👤 120 💾 4 GB ⚙️ E2E`,
            infoHash: infohash,
          }))
          .toArray(),
      });
    }),
    http.get(
      `http://comet.e2e.invalid/stream/movie/${movieRequest.imdbId}.json`,
      () => HttpResponse.json({ streams: [] }),
    ),
    http.get(`${stremThru}/v0/torznab/api`, ({ request }) => {
      const { searchParams } = new URL(request.url);

      return searchParams.get("t") === "movie" &&
        searchParams.get("imdbid") === movieRequest.imdbId
        ? HttpResponse.json({ channel: { items: [] } })
        : undefined;
    }),

    // Download: the torrent is cached on the store, which has downloaded it once it's added
    http.get(`${stremThru}/v0/store/torz/check`, ({ request }) => {
      const hashes =
        new URL(request.url).searchParams.get("hash")?.split(",") ?? [];

      return HttpResponse.json({
        data: {
          items: hashes.flatMap((hash) => {
            const torrent = torrents.get(hash);

            return torrent
              ? [{ hash, status: "cached", files: torrent.files }]
              : [];
          }),
        },
      });
    }),
    http.post(`${stremThru}/v0/store/torz`, async ({ request }) => {
      const { link } = (await request.json()) as { link?: string };
      const torrent = link === undefined ? undefined : torrents.get(link);

      if (!torrent) {
        return undefined;
      }

      if (
        downloadGateKey !== undefined &&
        !(await gates.wait(downloadGateKey))
      ) {
        // The instance is being reset. Riven neither retries nor blacklists a 409, so the download ends without queueing more work.
        return HttpResponse.json(
          { error: { message: "The E2E instance was reset" } },
          { status: 409 },
        );
      }

      return HttpResponse.json({
        data: {
          id: `e2e-${torrent.infohash}`,
          status: "downloaded",
          files: torrent.downloadedFiles,
        },
      });
    }),

    // Once the movie downloads, the media servers refresh their libraries and a notification is sent
    http.post("http://jellyfin.e2e.invalid/Library/Media/Updated", noContent),
    http.get("http://plex.e2e.invalid/library/sections", () =>
      HttpResponse.json({
        MediaContainer: {
          Directory: [
            { key: "1", Location: [{ id: 1, path: moviesLibraryPath }] },
          ],
        },
      }),
    ),
    http.post(
      "http://plex.e2e.invalid/library/sections/:key/refresh",
      noContent,
    ),
    http.post("http://silo.e2e.invalid/api/v2/scan", () =>
      HttpResponse.json({
        status: "accepted",
        mode: "path",
        library_id: "e2e-movies",
      }),
    ),
    http.post("http://notifications.e2e.invalid/hook", noContent),
  ] as const;
};
