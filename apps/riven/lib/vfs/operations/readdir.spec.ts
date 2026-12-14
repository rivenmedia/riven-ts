import { MediaEntry, Movie, Season } from "@repo/util-plugin-sdk/dto/entities";

import Fuse from "@zkochan/fuse-native";
import { expect, vi } from "vitest";

import { it } from "#__tests__/test-context.ts";
import { FuseError } from "#vfs/errors/fuse-error.ts";

import { readDirSync } from "./readdir.ts";

type ReadDirCallback = Parameters<typeof readDirSync>[1];

it("returns persistent directory entries for the root path", async () => {
  const callback = vi.fn<ReadDirCallback>();

  readDirSync("/", callback);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, [
      "movies",
      "shows",
    ]);
  });
});

it("returns all shows for the /shows path", async ({
  completedShowContext: { completedShow },
}) => {
  const callback = vi.fn<ReadDirCallback>();

  readDirSync("/shows", callback);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, [
      completedShow.getPrettyName().replaceAll(".", ""),
    ]);
  });
});

it('does not return entries for the "all shows" path for shows that do not have any episodes with a media entry', async ({
  seeders: { seedScrapedShow },
}) => {
  await seedScrapedShow();

  const callback = vi.fn<ReadDirCallback>();

  readDirSync("/shows", callback);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, []);
  });
});

it("returns all movies for the /movies path", async ({
  em,
  seeders: { seedCompletedMovie },
}) => {
  await seedCompletedMovie(3);

  const callback = vi.fn<ReadDirCallback>();

  readDirSync("/movies", callback);

  const movies = await em.findAll(Movie);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith<[number, unknown[]]>(
      0,
      movies.map((movie) => movie.getPrettyName()),
    );
  });
});

it("returns all seasons for a single show path", async ({
  completedShowContext: { completedShow },
}) => {
  const seasons = await completedShow.seasons.load();

  const callback = vi.fn<ReadDirCallback>();

  readDirSync(`/shows/${completedShow.getPrettyName()}`, callback);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(
      0,
      seasons.map((season) => season.getPrettyName()),
    );
  });
});

it("does not return entries for a season that does not have any episodes with a media entry", async ({
  em,
  completedShowContext: { completedShow },
}) => {
  await em.nativeDelete(MediaEntry, {
    mediaItem: {
      type: "episode",
      season: {
        number: {
          $ne: 1,
        },
      },
    },
  });

  const callback = vi.fn<ReadDirCallback>();

  readDirSync(`/shows/${completedShow.getPrettyName()}`, callback);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, ["Season 01"]);
  });
});

it("returns all episodes for a single season path", async ({
  completedShowContext: { completedShow },
}) => {
  const mediaEntries = await completedShow.seasons[0]?.getMediaEntries();

  expect.assert(mediaEntries);

  const callback = vi.fn<ReadDirCallback>();

  readDirSync(`/shows/${completedShow.getPrettyName()}/Season 01`, callback);

  await vi.waitFor(async () => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(
      0,
      await Promise.all(
        mediaEntries.map(async (entry) => entry.getVfsFileName()),
      ),
    );
  });
});

it("returns all episodes for a specials (Season 00) path", async ({
  em,
  completedShowContext: { completedShow },
}) => {
  const [season] = completedShow.seasons;

  expect.assert(season);

  const mediaEntries = await season.getMediaEntries();

  await em.nativeUpdate(Season, { id: season.id }, { number: 0 });

  const callback = vi.fn<ReadDirCallback>();

  readDirSync(`/shows/${completedShow.getPrettyName()}/Season 00`, callback);

  await vi.waitFor(async () => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(
      0,
      await Promise.all(
        mediaEntries.map(async (entry) => entry.getVfsFileName()),
      ),
    );
  });
});

it("does not return entries for episodes that does not have a media entry when viewing a season path", async ({
  em,
  completedShowContext: { completedShow, episodes },
}) => {
  await em.nativeDelete(MediaEntry, {
    mediaItem: {
      type: "episode",
      number: {
        $ne: 1,
      },
    },
  });

  const [mediaEntry] = (await episodes[0]?.getMediaEntries()) ?? [];

  expect.assert(mediaEntry);

  const callback = vi.fn<ReadDirCallback>();

  readDirSync(`/shows/${completedShow.getPrettyName()}/Season 01`, callback);

  await vi.waitFor(async () => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, [
      await mediaEntry.getVfsFileName(),
    ]);
  });
});

it("returns the media entry's filename when viewing a single movie's directory", async ({
  completedMovieContext: { completedMovie },
}) => {
  const callback = vi.fn<ReadDirCallback>();

  const mediaEntries = await completedMovie.getMediaEntries();

  readDirSync(`/movies/${completedMovie.getPrettyName()}`, callback);

  await vi.waitFor(async () => {
    expect.assert(mediaEntries[0]);

    expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, [
      await mediaEntries[0].getVfsFileName(),
    ]);
  });
});

it('does not return entries for the "all movies" path when a movie does not have a media entry', async ({
  completedMovieContext: { completedMovie },
  seeders: { seedScrapedMovie },
}) => {
  await seedScrapedMovie(2);

  const callback = vi.fn<ReadDirCallback>();

  readDirSync("/movies", callback);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, [
      completedMovie.getPrettyName(),
    ]);
  });
});

it.for([
  {
    label: "special characters",
    unsanitisedTitle: "100% Awesome",
    sanitisedTitle: "100 Awesome",
  },
  {
    label: "underscores",
    unsanitisedTitle: "The_Best_Movie",
    sanitisedTitle: "TheBestMovie",
  },
  { label: "slashes", unsanitisedTitle: "V/H/S", sanitisedTitle: "VHS" },
  {
    label: "slashes",
    unsanitisedTitle: "V/H/S: Viral",
    sanitisedTitle: "VHS: Viral",
  },
  {
    label: "periods",
    unsanitisedTitle: "Mr. Robot",
    sanitisedTitle: "Mr Robot",
  },
] as const)(
  "does not include $label in movie titles ($unsanitisedTitle > $sanitisedTitle)",
  async (
    { unsanitisedTitle, sanitisedTitle },
    { em, completedMovieContext: { completedMovie } },
  ) => {
    const callback = vi.fn<ReadDirCallback>();

    em.assign(completedMovie, {
      title: unsanitisedTitle,
      year: 2016,
      tmdbId: "1234",
    });

    await em.flush();

    const mediaEntries = await completedMovie.getMediaEntries();

    readDirSync(`/movies`, callback);

    await vi.waitFor(() => {
      expect.assert(mediaEntries[0]);

      expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, [
        `${sanitisedTitle} (2016) {tmdb-1234}`,
      ]);
    });
  },
);

it.for([
  {
    label: "special characters",
    unsanitisedTitle: "100% Awesome",
    sanitisedTitle: "100 Awesome",
  },
  {
    label: "underscores",
    unsanitisedTitle: "The_Best_Movie",
    sanitisedTitle: "TheBestMovie",
  },
  { label: "slashes", unsanitisedTitle: "V/H/S", sanitisedTitle: "VHS" },
  {
    label: "slashes",
    unsanitisedTitle: "V/H/S: Viral",
    sanitisedTitle: "VHS: Viral",
  },
  {
    label: "periods",
    unsanitisedTitle: "Mr. Robot",
    sanitisedTitle: "Mr Robot",
  },
] as const)(
  "does not include $label in show titles ($unsanitisedTitle > $sanitisedTitle)",
  async (
    { unsanitisedTitle, sanitisedTitle },
    { em, completedShowContext: { completedShow } },
  ) => {
    const callback = vi.fn<ReadDirCallback>();

    em.assign(completedShow, {
      title: unsanitisedTitle,
      year: 2016,
      tvdbId: "1234",
    });

    const mediaEntries = await completedShow.getMediaEntries();

    for (const mediaEntry of mediaEntries) {
      em.persist(mediaEntry);

      // oxlint-disable-next-line no-underscore-dangle
      await mediaEntry._setPath();
    }

    await em.flush();

    readDirSync(`/shows`, callback);

    await vi.waitFor(() => {
      expect.assert(mediaEntries[0]);

      expect(callback).toHaveBeenCalledWith<[number, string[]]>(0, [
        `${sanitisedTitle} (2016) {tvdb-1234}`,
      ]);
    });
  },
);

it("returns the FUSE error code when listing a directory fails with a FUSE error", async ({
  services,
}) => {
  vi.spyOn(services.vfsService, "getDirectoryEntryPaths").mockRejectedValue(
    new FuseError(Fuse.EACCES, "Permission denied"),
  );

  const callback = vi.fn<ReadDirCallback>();

  readDirSync("/movies", callback);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith(Fuse.EACCES);
  });
});

it("returns EIO when listing a directory fails unexpectedly", async () => {
  const callback = vi.fn<ReadDirCallback>();

  readDirSync("/not-a-vfs-directory", callback);

  await vi.waitFor(() => {
    expect(callback).toHaveBeenCalledWith(Fuse.EIO);
  });
});
