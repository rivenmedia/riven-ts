import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { expect, mocked, waitFor } from "storybook/test";
import { INITIAL_VIEWPORTS } from "storybook/viewport";

import { preview } from "#.storybook/preview.tsx";
import { useLiveConnection } from "#components/providers/live-connection/live-connection.tsx";
import {
  createQueueThroughputHandler,
  createQueuesLiveFeed,
  toQueuesLiveResult,
} from "#mocks/handlers/queues.handler.ts";

import { getQueues } from "./_fixtures/fixture-data.ts";
import { FIXTURE_NOW } from "./_fixtures/jobs.fixture.ts";
import { sampleThroughput } from "./_fixtures/throughput.fixture.ts";
import { useNow } from "./_hooks/use-now.ts";
import { formatCount } from "./_utilities/format.ts";
import { sumJobCounts } from "./_utilities/job-counts.ts";
import { QueuesOverviewPage } from "./page.client.tsx";

import type { QueuesLiveFeed } from "#mocks/handlers/queues.handler.ts";
import type { QueueSummary } from "./_types/job-queue.ts";
import type { Canvas } from "storybook/internal/types";

/** The story's live feed. Its loader creates one for each story, so no story shares another's subscribers. */
const feedOf = (loaded: { feed?: QueuesLiveFeed }) => {
  expect.assert(loaded.feed);

  return loaded.feed;
};

const withFailed = (queue: QueueSummary, failed: number): QueueSummary => ({
  ...queue,
  counts: { ...queue.counts, failed },
});

/** The queues with `scrape-item`'s failed count, which is 9, raised to `failed`. */
const withScrapeItemFailures = (failed: number) =>
  getQueues().map((queue) =>
    queue.name === "scrape-item" ? withFailed(queue, failed) : queue,
  );

const failedTotal = (queues: readonly QueueSummary[]) =>
  formatCount(sumJobCounts(queues.map(({ counts }) => counts)).failed, "en-GB");

const failedTile = (canvas: Canvas) =>
  canvas.getByText("Failed", { selector: "p" }).nextElementSibling;

/** Riven can't be reached: the socket has given up and nothing arrives. */
const mockDisconnected = () => {
  mocked(useLiveConnection).mockReturnValue({
    status: "disconnected",
    reconnectAttempts: 5,
    maxReconnectAttempts: 5,
  });
};

const meta = preview.meta({
  title: "Pages / Queues / Overview",
  component: QueuesOverviewPage,
  args: {
    queues: getQueues(),
    throughput: sampleThroughput({ range: "24h" }),
    serverNow: FIXTURE_NOW,
    locale: "en-GB",
  },
  parameters: {
    nextjs: { navigation: { pathname: "/queues" } },
  },
  loaders: [() => ({ feed: createQueuesLiveFeed() })],
  beforeEach({ loaded, msw }) {
    mocked(useNow).mockImplementation((serverNow) => serverNow);

    // Riven's throughput for each refetch
    msw.use(feedOf(loaded).handler, createQueueThroughputHandler());
  },
  async play({ loaded }) {
    // Riven sends the view as soon as the page subscribes
    await waitFor(async () => {
      await expect(feedOf(loaded).subscriberCount).toBeGreaterThan(0);
    });
  },
});

export const Default = meta.story();

Default.test(
  "Pauses and resumes live updates",
  async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole("heading", { name: "Queues", level: 1 }),
    ).toBeInTheDocument();

    await userEvent.click(
      canvas.getByRole("button", { name: "Pause updates" }),
    );

    await expect(
      canvas.getByRole("button", { name: "Resume updates" }),
    ).toBeInTheDocument();
  },
);

Default.test(
  "Ignores updates while paused, then catches up when resumed",
  async ({ canvas, loaded, userEvent }) => {
    const feed = feedOf(loaded);
    const tenFailures = withScrapeItemFailures(10);
    const elevenFailures = withScrapeItemFailures(11);

    feed.publish(toQueuesLiveResult(tenFailures));

    await waitFor(async () => {
      await expect(failedTile(canvas)).toHaveTextContent(
        failedTotal(tenFailures),
      );
    });

    await userEvent.click(
      canvas.getByRole("button", { name: "Pause updates" }),
    );

    await waitFor(async () => {
      await expect(feed.subscriberCount).toBe(0);
    });

    feed.publish(toQueuesLiveResult(elevenFailures));

    // Paused, the page keeps the last update rather than going back to the server's view
    await expect(failedTile(canvas)).toHaveTextContent(
      failedTotal(tenFailures),
    );
    await expect(canvas.getByText("Connected")).toBeVisible();

    await userEvent.click(
      canvas.getByRole("button", { name: "Resume updates" }),
    );

    await waitFor(async () => {
      await expect(failedTile(canvas)).toHaveTextContent(
        failedTotal(elevenFailures),
      );
    });
  },
);

Default.test("Shows the throughput of every queue", async ({ canvas }) => {
  const chart = canvas.getByRole("region", { name: "Throughput" });

  await expect(chart).toBeVisible();
  await expect(canvas.getByRole("button", { name: "24h" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

Default.test(
  "Changes the throughput range in the URL",
  async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "7d" }));

    await expect(getRouter().replace).toHaveBeenCalledWith("/queues?range=7d", {
      scroll: false,
    });
  },
);

export const ThroughputUnavailable = meta.story({
  args: { throughput: "unavailable" },
});

ThroughputUnavailable.test(
  "Shows the throughput again once a refetch succeeds",
  async ({ canvas, userEvent }) => {
    await expect(canvas.getByText("Queue data is unavailable")).toBeVisible();
    await expect(canvas.getByRole("table")).toBeVisible();

    await userEvent.click(
      canvas.getByRole("button", { name: "Pause updates" }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Resume updates" }),
    );

    // Resuming refetches straight away
    await waitFor(async () => {
      await expect(
        canvas.queryByText("Queue data is unavailable"),
      ).not.toBeInTheDocument();
    });
  },
);

export const LiveUpdate = meta.story({
  loaders: [
    () => {
      const feed = createQueuesLiveFeed();

      feed.publish(toQueuesLiveResult(withScrapeItemFailures(10)));

      return { feed };
    },
  ],
});

LiveUpdate.test("Shows the latest counts", async ({ canvas }) => {
  await expect(failedTotal(withScrapeItemFailures(10))).not.toBe(
    failedTotal(getQueues()),
  );

  await waitFor(async () => {
    await expect(failedTile(canvas)).toHaveTextContent(
      failedTotal(withScrapeItemFailures(10)),
    );
  });
});

export const Disconnected = meta.story({
  loaders: [() => ({ feed: createQueuesLiveFeed({ silent: true }) })],
  beforeEach: mockDisconnected,
});

Disconnected.test("Shows that the data is stale", async ({ canvas }) => {
  await expect(canvas.getByText(/^Showing data from/u)).toBeVisible();
  await expect(canvas.getByText("Disconnected")).toBeVisible();
});

export const Mobile = meta.story({
  parameters: { viewport: { options: INITIAL_VIEWPORTS } },
  globals: { viewport: { value: "mobile1", isRotated: false } },
});
