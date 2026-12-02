import { journeyFixtures } from "@repo/util-e2e";

import { queueHref } from "#app/(protected)/queues/_utilities/queue-routes.ts";
import { expect, test } from "#playwright/integrated-fixtures.ts";
import { trackSubscriptions } from "#playwright/track-subscriptions.ts";
import { waitForHydration } from "#playwright/wait-for-hydration.ts";

import type { Locator, Page } from "@playwright/test";

const { movie, scrapeGateKey } = journeyFixtures.queues;

// Riven names a plugin's queues after the plugin's package
const torrentioScrapeQueue =
  "riven.media-item.scrape.requested.plugin[@repo/plugin-torrentio]";
const subdlSubtitleQueue =
  "riven.media-item.subtitle.requested.plugin[@repo/plugin-subdl]";

// A protected page that renders without loading any data
const pageWithoutData = "/explore";

test.use({ scenario: "e2e-queues" });

/** The queue page's jobs, with their state tabs */
const jobsRegion = (page: Page) => page.getByRole("region", { name: "Jobs" });

/** The rows of the queue page's jobs for the requested movie */
const movieJobRows = (page: Page) =>
  jobsRegion(page)
    .getByRole("row")
    .filter({
      has: page.getByRole("link", { name: movie.title, exact: true }),
    });

/** Requests the movie from its details page, which starts Riven's flow for it */
const requestMovie = async (page: Page) => {
  await page.goto(`/details/media/movie/${movie.tmdbId.toString()}`);

  const requestButton = page.getByRole("button", { name: "Request" });

  await waitForHydration(requestButton);
  await requestButton.click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Request" })
    .click();

  await expect(page.getByText(/request successful/iu)).toBeVisible();
};

/**
 * Waits for Riven to finish the movie's flows, so no job is still running when the next test resets the instance.
 * Post-processing, which requests the movie's subtitles, is the last flow Riven runs for it.
 */
const waitForPipelineToSettle = async (page: Page) => {
  await page.goto(queueHref("post-process-media-item", { state: "completed" }));

  await expect(movieJobRows(page)).toHaveCount(1, { timeout: 60_000 });
};

/** Opens a job from its row, which opens it in a new tab */
const openJob = async (page: Page, row: Locator) => {
  const popup = page.waitForEvent("popup");

  await row.getByRole("link", { name: /^Job /u }).click();

  return popup;
};

test.describe("as a user", () => {
  test.use({ signedInAs: "user" });

  test("the queues aren't linked from the sidebar", async ({ page }) => {
    await page.goto(pageWithoutData);

    await expect(
      page.getByRole("navigation", { name: "Main Navigation" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Queues" })).toBeHidden();
  });
});

test.describe("as a manager", () => {
  test.use({ signedInAs: "manager" });

  test("visiting the queues is unauthorized", async ({ page }) => {
    await page.goto("/queues");

    await expect(
      page.getByRole("heading", {
        name: "You're not authorized to access this page.",
      }),
    ).toBeVisible();
  });
});

test.describe("as an admin", () => {
  test.use({ signedInAs: "admin" });

  test("the queues are linked from the sidebar", async ({ page }) => {
    await page.goto(pageWithoutData);

    await page.getByRole("link", { name: "Queues" }).click();

    await expect(page).toHaveURL("/queues");
  });

  test("the overview lists every flow and sandboxed job queue", async ({
    page,
  }) => {
    await page.goto("/queues");

    // Nothing has run since the reset, so every queue is empty
    const showEmpty = page.getByRole("switch", { name: "Show empty queues" });

    await waitForHydration(showEmpty);
    await showEmpty.click();

    await expect(
      page.getByRole("columnheader", { name: "Flows · 10 queues" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Sandboxed jobs · 3 queues" }),
    ).toBeVisible();
  });

  test("a scrape job shows live, with its movie and its flow", async ({
    network,
    page,
    riven,
  }) => {
    test.slow();

    const jobSubscriptions = trackSubscriptions(network, "QueueJobsLive");

    await requestMovie(page);

    await page.goto(queueHref(torrentioScrapeQueue, { state: "active" }));

    // The plugin's name is encoded in the path, and the queue page still finds it
    expect(page.url()).toContain(
      encodeURIComponent("[@repo/plugin-torrentio]"),
    );

    await expect(
      page.getByRole("heading", { level: 1, name: "Scrape requested" }),
    ).toBeVisible();

    // The scenario holds Torrentio's answer, so the scrape job stays active until the gate is released
    const row = movieJobRows(page);

    // Riven indexes the movie and starts its flow first
    await expect(row).toHaveCount(1, { timeout: 30_000 });

    const jobPage = await openJob(page, row);
    const flow = jobPage.getByRole("region", { name: "Flow" });

    await expect(
      flow.getByRole("link", { name: /^process-media-item #/u }),
    ).toBeVisible();
    await expect(
      jobPage.getByText("Part of a flow. Act on its top-level job instead."),
    ).toBeVisible();
    // Only a flow's top-level job can be retried or removed
    await expect(jobPage.getByRole("button", { name: "Retry" })).toHaveCount(0);
    await expect(jobPage.getByRole("button", { name: "Remove" })).toHaveCount(
      0,
    );

    await jobPage.close();

    // Riven only sends the queue page a change once it's subscribed
    await expect
      .poll(() => jobSubscriptions.size, {
        message: "Wait for the queue page to subscribe to its jobs",
      })
      .toBeGreaterThan(0);

    await riven.control.releaseGate(scrapeGateKey);

    // Without a reload, only the subscription can empty the tab
    await expect(
      page
        .getByRole("navigation", { name: "Job states" })
        .getByRole("link", { name: /^Active/u }),
    ).toHaveText(/^Active\s*0$/u, { timeout: 15_000 });
    await expect(page.getByText("No jobs are running")).toBeVisible();

    await waitForPipelineToSettle(page);
  });

  test("a failed job that its flow ignored says so in the flow", async ({
    page,
    riven,
  }) => {
    test.slow();

    await requestMovie(page);
    await riven.control.releaseGate(scrapeGateKey);
    await waitForPipelineToSettle(page);

    // The scenario fails SubDL's subtitle search, and the subtitle request ignores the failure
    await page.goto(queueHref(subdlSubtitleQueue, { state: "failed" }));

    const row = movieJobRows(page);

    await expect(row).toHaveCount(1);

    const jobPage = await openJob(page, row);

    await expect(
      jobPage
        .getByRole("region", { name: "Flow" })
        .getByText("Failed · this job · parent ignored this failure"),
    ).toBeVisible();

    await jobPage.close();
  });

  test("pausing a queue shows it's paused until it's resumed", async ({
    page,
  }) => {
    await page.goto(queueHref("request-subtitles"));

    // Actions wait for the live connection
    const pauseButton = page.getByRole("button", { name: "Pause queue" });

    await expect(pauseButton).toBeEnabled();
    await pauseButton.click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Pause queue" })
      .click();

    const pausedNotice = page.getByText("Request subtitles is paused", {
      exact: true,
    });

    await expect(pausedNotice).toBeVisible();

    await page.goto("/queues");

    // The queue has no jobs, so the overview only lists it with the empty queues
    const showEmpty = page.getByRole("switch", { name: "Show empty queues" });

    await waitForHydration(showEmpty);
    await showEmpty.click();

    await expect(
      page.getByRole("row").filter({
        has: page.getByRole("link", { name: "Request subtitles", exact: true }),
      }),
    ).toContainText("Paused");

    await page.goto(queueHref("request-subtitles"));

    // The header has its own "Resume queue" button, so this finds the banner's: the elements around the notice that don't hold the page's heading
    const banner = page
      .locator("div", { has: pausedNotice })
      .filter({ hasNot: page.getByRole("heading", { level: 1 }) });
    const resumeButton = banner.getByRole("button", { name: "Resume queue" });

    await expect(resumeButton).toBeEnabled();
    await resumeButton.click();

    await expect(pausedNotice).toBeHidden();
  });

  test("cleaning a queue's completed jobs empties its completed tab", async ({
    page,
    riven,
  }) => {
    test.slow();

    await requestMovie(page);
    await riven.control.releaseGate(scrapeGateKey);
    await waitForPipelineToSettle(page);

    await page.goto(
      queueHref("scrape-item.parse-scrape-results", { state: "completed" }),
    );

    await expect(movieJobRows(page)).toHaveCount(1);

    const cleanButton = page.getByRole("button", { name: "Clean" });

    await expect(cleanButton).toBeEnabled();
    await cleanButton.click();
    await page.getByRole("menuitem", { name: "Clean completed jobs" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Clean 1 job" })
      .click();

    await expect(jobsRegion(page).getByText("No completed jobs")).toBeVisible();
  });
});
