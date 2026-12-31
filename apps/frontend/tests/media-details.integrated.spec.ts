import { journeyFixtures } from "@repo/util-e2e";

import { http } from "msw/http";
import path from "node:path";

import { expect, test } from "#playwright/integrated-fixtures.ts";
import { trackSubscriptions } from "#playwright/track-subscriptions.ts";
import { waitForHydration } from "#playwright/wait-for-hydration.ts";

import type { AnyHandler } from "msw";

const { unrequestedMovie, unrequestedShow, season, episode } =
  journeyFixtures.mediaDetails;
const { movieRequest, manualScrape } = journeyFixtures;

test.use({ signedInAs: "user" });

/**
 * Holds the page's refreshes (its RSC requests to the Next.js server) while it's held,
 * so only a subscription can change what the page shows.
 *
 * @returns Functions that start and stop holding the refreshes
 */
const holdPageRefreshes = (network: {
  use: (...handlers: AnyHandler[]) => void;
}) => {
  let refreshes: PromiseWithResolvers<void> | undefined = undefined;

  network.use(
    http.get("*", async ({ request }) => {
      if (
        refreshes &&
        (request.headers.get("rsc") === "1" ||
          new URL(request.url).searchParams.has("_rsc"))
      ) {
        await refreshes.promise;
      }

      // Lets the request through, to the next handler or the Next.js server
      return undefined;
    }),
  );

  return {
    hold() {
      refreshes = Promise.withResolvers();
    },
    release() {
      refreshes?.resolve();
      refreshes = undefined;
    },
  };
};

test.describe("an unrequested movie", () => {
  test("shows the movie's details", async ({ page }) => {
    await page.goto(
      `/details/media/movie/${unrequestedMovie.tmdbId.toString()}`,
    );

    const main = page.getByRole("main");

    await expect(
      main.getByRole("heading", { level: 1, name: unrequestedMovie.title }),
    ).toBeVisible();
    await expect(main.getByText(unrequestedMovie.overview)).toBeVisible();
    await expect(
      main.getByRole("heading", { name: unrequestedMovie.cast[0].name }),
    ).toBeVisible();
    await expect(
      main.getByRole("heading", {
        name: unrequestedMovie.recommendation.title,
      }),
    ).toBeVisible();
    await expect(
      main.getByRole("heading", { name: unrequestedMovie.similar.title }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Request" })).toBeVisible();
  });
});

test.describe("an unrequested show", () => {
  test("navigates from the show to a season, then an episode", async ({
    page,
  }) => {
    const showPath = `/details/media/show/${unrequestedShow.tvdbId.toString()}`;

    await page.goto(showPath);

    for (const { name } of unrequestedShow.cast) {
      await expect(
        page.getByRole("main").getByRole("heading", { name }),
      ).toBeVisible();
    }

    await page.getByRole("link", { name: season.title }).click();

    await expect(page).toHaveURL(
      `${showPath}/seasons/${season.number.toString()}`,
    );
    await expect(
      page.getByRole("heading", { level: 1, name: season.title }),
    ).toBeVisible();

    await page.getByRole("link", { name: episode.title }).click();

    await expect(page).toHaveURL(
      `${showPath}/seasons/${season.number.toString()}/episodes/${episode.number.toString()}`,
    );
    await expect(
      page.getByRole("heading", { level: 1, name: episode.title }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("main")
        .getByRole("heading", { name: episode.cast[0].name }),
    ).toBeVisible();
  });
});

test.describe("a requested movie", () => {
  test.use({ scenario: "e2e-movie-request" });

  test("requesting the movie shows its state as it changes", async ({
    network,
    page,
    riven,
  }) => {
    const requestSubscriptions = trackSubscriptions(
      network,
      "OnItemRequestChanged",
    );
    const stateSubscriptions = trackSubscriptions(
      network,
      "OnMediaItemStateChanged",
    );
    const pageRefreshes = holdPageRefreshes(network);

    await page.goto(`/details/media/movie/${movieRequest.tmdbId.toString()}`);

    const requestButton = page.getByRole("button", { name: "Request" });

    await waitForHydration(requestButton);

    // The page refreshes to show the badge once Riven indexes the movie, which it learns of from this subscription
    await expect
      .poll(() => requestSubscriptions.size, {
        message: "Wait for the page to subscribe to the movie's request",
      })
      .toBeGreaterThan(0);

    await requestButton.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Request" })
      .click();

    await expect(page.getByText(/request successful/iu)).toBeVisible();

    // The scenario holds the scrape, so the movie stays indexed until the gate is released
    await expect(page.getByRole("status", { name: "Indexed" })).toBeVisible();
    await expect
      .poll(() => stateSubscriptions.size, {
        message: "Wait for the badge to subscribe to the movie's state",
      })
      .toBeGreaterThan(0);

    // Scraping also refreshes the page, as Riven moves the item request from completed (once indexed) to processing.
    // Holding the refresh means only the badge's subscription can show the change.
    pageRefreshes.hold();

    try {
      await riven.control.releaseGate(movieRequest.scrapeGateKey);

      // The scenario holds the download, so the movie stays scraped until the gate is released
      await expect(page.getByRole("status", { name: "Scraped" })).toBeVisible();
    } finally {
      pageRefreshes.release();
    }

    await riven.control.releaseGate(movieRequest.downloadGateKey);

    await expect(page.getByRole("status", { name: "Completed" })).toBeVisible();
  });
});

test.describe("manually scraping a completed movie", () => {
  test.use({ scenario: "e2e-manual-scrape" });

  const moviePath = `/details/media/movie/${manualScrape.movie.tmdbId.toString()}`;

  /** The torrent's title, which is its file name without the extension */
  const titleOf = ({ fileName }: { fileName: string }) =>
    path.parse(fileName).name;

  test.describe("as a manager", () => {
    test.use({ signedInAs: "manager" });

    test("downloads the ranked stream the manager picks", async ({
      page,
      riven,
    }) => {
      await page.goto(moviePath);

      const manualScrapeButton = page.getByRole("button", {
        name: "Manual scrape",
      });

      await waitForHydration(manualScrapeButton);
      await manualScrapeButton.click();

      const dialog = page.getByRole("dialog", {
        name: `Manual scrape: ${manualScrape.movie.title}`,
      });

      // Ranking drops the trash torrent, so only the ranked torrents are listed
      await expect(dialog.getByText("2 ranked streams")).toBeVisible();
      await expect(
        dialog.getByText(titleOf(manualScrape.trashTorrent)),
      ).toHaveCount(0);

      // Picks the stream Riven would try second, rather than the one it would download itself
      const secondRow = dialog.getByRole("row").filter({
        has: page.getByRole("button", { name: "Use stream #2" }),
      });
      const secondRowText = (await secondRow.textContent()) ?? "";
      const selectedTorrent = manualScrape.rankedTorrents.find((torrent) =>
        secondRowText.includes(titleOf(torrent)),
      );

      if (!selectedTorrent) {
        throw new Error(
          `Stream #2 isn't one of the ranked torrents: ${secondRowText}`,
        );
      }

      await secondRow.getByRole("button", { name: "Use stream #2" }).click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: "Download stream" })
        .click();

      await expect(
        page.getByText(
          `Downloading the selected stream for “${manualScrape.movie.title}”`,
        ),
      ).toBeVisible();
      await expect(dialog).toBeHidden();

      // The scenario holds the download, so the movie stays scraped until the gate is released
      await expect(page.getByRole("status", { name: "Scraped" })).toBeVisible();

      await riven.control.releaseGate(manualScrape.downloadGateKey);

      await expect(
        page.getByRole("status", { name: "Completed" }),
      ).toBeVisible();

      // The movie now uses the picked stream
      await manualScrapeButton.click();

      await expect(
        dialog
          .getByRole("row")
          .filter({
            hasText: titleOf(selectedTorrent),
          })
          .getByText("Active", { exact: true }),
      ).toBeVisible();
    });
  });

  test.describe("as a user", () => {
    test.use({ signedInAs: "user" });

    test("can't scrape the movie by hand", async ({ page }) => {
      await page.goto(moviePath);

      await expect(
        page.getByRole("status", { name: "Completed" }),
      ).toBeVisible();

      // The item actions render with the movie's heading, as they share its loading boundary
      await expect(
        page.getByRole("heading", { name: manualScrape.movie.title, level: 1 }),
      ).toBeVisible();

      await expect(
        page.getByRole("button", { name: "Manual scrape" }),
      ).toHaveCount(0);
    });
  });
});
