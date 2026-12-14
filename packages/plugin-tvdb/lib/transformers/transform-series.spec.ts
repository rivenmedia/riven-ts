import { expect, it } from "vitest";

import { transformSeries } from "./transform-series.ts";

it("uses the english title translation if the series language is not english", () => {
  const result = transformSeries(
    {
      id: 1,
      tvdbId: "123",
    } as never,
    {
      originalLanguage: "jpn",
      firstAired: "2020-01-01",
      translations: {
        nameTranslations: [
          {
            name: "English Title",
            language: "eng",
          },
        ],
      },
    },
    [],
    "Europe/London",
  );

  expect(result.title).toBe("English Title");
});

it("uses the series title translation if the series language is in English", () => {
  const result = transformSeries(
    {
      id: 1,
      tvdbId: "123",
    } as never,
    {
      name: "Show Title",
      originalLanguage: "eng",
      firstAired: "2020-01-01",
    },
    [],
    "Europe/London",
  );

  expect(result.title).toBe("Show Title");
});

it("includes english translations in the aliases", () => {
  const result = transformSeries(
    {
      id: 1,
      tvdbId: "123",
    } as never,
    {
      name: "Show Title",
      slug: "show-title",
      originalLanguage: "eng",
      firstAired: "2020-01-01",
      translations: {
        nameTranslations: [
          {
            name: "Alternative English Title",
            language: "eng",
          },
        ],
      },
    },
    [],
    "Europe/London",
  );

  expect(result.aliases).toStrictEqual({
    eng: ["show-title", "alternative english title"],
  });
});

it("ignores translations that are identical to the main title", () => {
  const result = transformSeries(
    {
      id: 1,
      tvdbId: "123",
    } as never,
    {
      name: "Show Title",
      slug: "show-title",
      originalLanguage: "eng",
      firstAired: "2020-01-01",
      translations: {
        nameTranslations: [
          {
            name: "Show Title",
            language: "fra",
          },
        ],
      },
    },
    [],
    "Europe/London",
  );

  expect(result.aliases).toStrictEqual({
    eng: ["show-title"],
  });
});

it("normalises alias languages and names to lowercase", () => {
  const result = transformSeries(
    {
      id: 1,
      tvdbId: "123",
    } as never,
    {
      name: "Show Title",
      slug: "show-title",
      originalLanguage: "eng",
      firstAired: "2020-01-01",
      translations: {
        nameTranslations: [
          {
            name: "Titre De La Série",
            language: "FRA",
          },
          {
            name: "titre de la série",
            language: "fra",
          },
        ],
      },
    },
    [],
    "Europe/London",
  );

  expect(result.aliases).toStrictEqual({
    eng: ["show-title"],
    fra: ["titre de la série"],
  });
});

it("sets the IMDb numbering of episodes that IMDb numbers differently", () => {
  const result = transformSeries(
    {
      id: 1,
      tvdbId: "75978",
    } as never,
    {
      name: "Family Guy",
      originalLanguage: "eng",
      firstAired: "1999-01-31",
    },
    [
      { id: 1, seasonNumber: 24, number: 15, name: "High School History" },
      { id: 2, seasonNumber: 25, number: 1, name: "Happy Hell-o-ween" },
      { id: 3, seasonNumber: 25, number: 2, name: "The Peter Clause" },
    ],
    "America/New_York",
    new Map([
      [1, { seasonNumber: 24, episodeNumber: 15 }],
      [2, { seasonNumber: 0, episodeNumber: 64 }],
    ]),
  );

  expect(
    Object.values(result.seasons).flatMap(({ episodes }) =>
      episodes.map(({ title, imdbNumbering }) => [title, imdbNumbering]),
    ),
  ).toStrictEqual([
    ["High School History", null],
    ["Happy Hell-o-ween", { seasonNumber: 0, episodeNumber: 64 }],
    ["The Peter Clause", null],
  ]);
});

it("leaves the IMDb numbering of episodes unknown when it could not be retrieved", () => {
  const result = transformSeries(
    {
      id: 1,
      tvdbId: "75978",
    } as never,
    {
      name: "Family Guy",
      originalLanguage: "eng",
      firstAired: "1999-01-31",
    },
    [{ id: 2, seasonNumber: 25, number: 1, name: "Happy Hell-o-ween" }],
    "America/New_York",
    null,
  );

  expect(result.seasons[25]?.episodes[0]?.imdbNumbering).toBeUndefined();
});
