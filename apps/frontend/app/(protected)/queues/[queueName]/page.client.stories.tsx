import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { useState } from "react";
import { expect, mocked, waitFor, within } from "storybook/test";
import { INITIAL_VIEWPORTS } from "storybook/viewport";

import { preview } from "#.storybook/preview.tsx";
import { useLiveConnection } from "#components/providers/live-connection/live-connection.tsx";
import {
  createQueueJobsLiveFeed,
  createQueueThroughputHandler,
  queueBackendUnavailableResult,
  toQueueJobsLiveResult,
} from "#mocks/handlers/queues.handler.ts";

import {
  batchResult,
  queueResult,
} from "../_fixtures/action-results.fixture.ts";
import { getJobs, getQueue } from "../_fixtures/fixture-data.ts";
import { FIXTURE_NOW } from "../_fixtures/jobs.fixture.ts";
import { sampleThroughput } from "../_fixtures/throughput.fixture.ts";
import { useNow } from "../_hooks/use-now.ts";
import { cleanQueue } from "./_actions/clean-queue.action.ts";
import { pauseQueue } from "./_actions/pause-queue.action.ts";
import { removeJobs } from "./_actions/remove-jobs.action.ts";
import { resumeQueue } from "./_actions/resume-queue.action.ts";
import { retryJobs } from "./_actions/retry-jobs.action.ts";
import { QueuePage } from "./page.client.tsx";

import type { QueueJobsLiveFeed } from "#mocks/handlers/queues.handler.ts";
import type { JobState } from "../_utilities/job-states.ts";
import type { QueuePageProps } from "./page.client.tsx";

const props = (queueName: string, state: JobState) => {
  const queue = getQueue(queueName);

  if (!queue) {
    throw new Error(`Unknown fixture queue ${queueName}`);
  }

  return {
    queue,
    state,
    jobPage: getJobs(queueName, state, 1),
  };
};

/** The story's live feed. Its loader creates one for each story, so no story shares another's subscribers. */
const feedOf = (loaded: { feed?: QueueJobsLiveFeed }) => {
  expect.assert(loaded.feed);

  return loaded.feed;
};

/** Riven can't be reached: the socket has given up and nothing arrives. */
const mockDisconnected = () => {
  mocked(useLiveConnection).mockReturnValue({
    status: "disconnected",
    reconnectAttempts: 5,
    maxReconnectAttempts: 5,
  });
};

/** Riven's next view of `process-media-item`'s failed jobs, after job 49012 has left them. */
const withoutJob49012 = () => {
  const queue = getQueue("process-media-item");
  const jobPage = getJobs("process-media-item", "failed", 1);

  expect.assert(queue);

  return toQueueJobsLiveResult(
    { ...queue, counts: { ...queue.counts, failed: queue.counts.failed - 1 } },
    {
      ...jobPage,
      jobs: jobPage.jobs.filter(({ id }) => id !== "49012"),
      total: jobPage.total - 1,
    },
  );
};

/** Riven carries out every action in full. */
const mockActionsSucceed = () => {
  mocked(retryJobs).mockImplementation(async ({ jobIds }) =>
    Promise.resolve(batchResult(jobIds)),
  );
  mocked(removeJobs).mockImplementation(async ({ jobIds }) =>
    Promise.resolve(batchResult(jobIds)),
  );
  mocked(pauseQueue).mockImplementation(async ({ queueName }) =>
    Promise.resolve(queueResult(queueName, true)),
  );
  mocked(resumeQueue).mockImplementation(async ({ queueName }) =>
    Promise.resolve(queueResult(queueName, false)),
  );
  mocked(cleanQueue).mockResolvedValue({ data: 7 });
};

const expectToast = async (root: HTMLElement, text: string) => {
  const toasts = within(
    within(root).getByRole("region", { name: /notifications/iu }),
  );

  await waitFor(async () => {
    await expect(toasts.getByText(text)).toBeVisible();
  });
};

const meta = preview.meta({
  title: "Pages / Queues / Queue",
  component: QueuePage,
  args: {
    ...props("process-media-item", "failed"),
    throughput: sampleThroughput({ range: "24h" }),
    serverNow: FIXTURE_NOW,
    locale: "en-GB",
    canManage: true,
  },
  parameters: {
    nextjs: {
      navigation: {
        pathname: "/queues/process-media-item",
        query: { state: "failed" },
      },
    },
  },
  loaders: [() => ({ feed: createQueueJobsLiveFeed() })],
  beforeEach({ loaded, msw }) {
    mocked(useNow).mockImplementation((serverNow) => serverNow);
    mockActionsSucceed();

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

export const Failed = meta.story();

Failed.test("Shows the queue and its failed jobs", async ({ canvas }) => {
  await expect(
    canvas.getByRole("heading", { name: "Process media item", level: 1 }),
  ).toBeVisible();
  await expect(canvas.getByText("process-media-item · flow")).toBeVisible();
  await expect(canvas.getByRole("link", { name: "Failed 7" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    canvas.getByRole("checkbox", { name: "Select job 49012" }),
  ).toBeVisible();
  await expect(canvas.getByText("Showing 1–7 of 7")).toBeVisible();
});

Failed.test("Shows this queue's throughput", async ({ canvas }) => {
  await expect(
    canvas.getByRole("region", { name: "Throughput for this queue" }),
  ).toBeVisible();
  // The default range stays out of the links
  await expect(canvas.getByRole("link", { name: "Failed 7" })).toHaveAttribute(
    "href",
    "/queues/process-media-item?state=failed",
  );
});

export const WeekOfThroughput = meta.story({
  args: { throughput: sampleThroughput({ range: "7d" }) },
  parameters: {
    nextjs: {
      navigation: {
        pathname: "/queues/process-media-item",
        query: { state: "failed", range: "7d" },
      },
    },
  },
});

WeekOfThroughput.test(
  "Keeps the range when switching tabs",
  async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: /^Completed/u }),
    ).toHaveAttribute(
      "href",
      "/queues/process-media-item?state=completed&range=7d",
    );
  },
);

WeekOfThroughput.test(
  "Changes the range and keeps the state",
  async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "1h" }));

    await expect(getRouter().replace).toHaveBeenCalledWith(
      "/queues/process-media-item?state=failed&range=1h",
      { scroll: false },
    );
  },
);

Failed.test("Selects jobs", async ({ canvas, userEvent }) => {
  await userEvent.click(
    canvas.getByRole("checkbox", { name: "Select job 49012" }),
  );

  await expect(
    canvas.getByRole("checkbox", { name: "Select job 49012" }),
  ).toBeChecked();
  await expect(
    canvas.getByRole("checkbox", {
      name: "Select all 4 top-level jobs on this page",
    }),
  ).toHaveAttribute("aria-checked", "mixed");
});

export const ChildJobsFailed = meta.story({
  args: props("scrape-item", "failed"),
});

ChildJobsFailed.test("Has nothing to select", async ({ canvas }) => {
  await expect(
    canvas.getByRole("heading", { name: "Scrape item", level: 1 }),
  ).toBeVisible();
  await expect(canvas.queryAllByRole("checkbox")).toHaveLength(0);
});

export const PluginQueue = meta.story({
  args: props("riven.media-item.scrape.requested.plugin[torrentio]", "waiting"),
});

PluginQueue.test("Uses the plugin queue's display name", async ({ canvas }) => {
  await expect(
    canvas.getByRole("heading", { name: "Scrape requested", level: 1 }),
  ).toBeVisible();
});

export const FetchQueue = meta.story({
  args: {
    ...props("@repo/plugin-stremthru-StremThruTorzAPI-fetch-queue", "waiting"),
    // Fetch queues record no throughput, so the server page sends none
    throughput: undefined,
  },
});

FetchQueue.test("Shows no throughput chart", async ({ canvas }) => {
  await expect(
    canvas.getByRole("heading", { level: 1, name: /StremThru/u }),
  ).toBeVisible();
  await expect(
    canvas.queryByRole("region", { name: "Throughput for this queue" }),
  ).not.toBeInTheDocument();
  await expect(
    canvas.queryByText("Nothing recorded yet"),
  ).not.toBeInTheDocument();
});

export const PausedQueue = meta.story({
  args: props("request-subtitles", "paused"),
});

PausedQueue.test("Says the queue is paused", async ({ canvas }) => {
  await expect(canvas.getByText("Request subtitles is paused")).toBeVisible();
  await expect(
    canvas.getAllByRole("button", { name: "Resume queue" }),
  ).toHaveLength(2);
});

PausedQueue.test(
  "Resumes without asking",
  async ({ canvas, canvasElement, userEvent }) => {
    const [headerButton] = canvas.getAllByRole("button", {
      name: "Resume queue",
    });

    expect.assert(headerButton);

    await userEvent.click(headerButton);

    await expect(canvas.queryByRole("alertdialog")).not.toBeInTheDocument();
    await expectToast(canvasElement, "Resumed Request subtitles");
  },
);

PausedQueue.test(
  "Resumes from the banner",
  async ({ canvas, canvasElement, userEvent }) => {
    const banner = canvas.getByText("Request subtitles is paused").parentElement
      ?.parentElement;

    expect.assert(banner);

    await userEvent.click(
      within(banner).getByRole("button", { name: "Resume queue" }),
    );

    await expectToast(canvasElement, "Resumed Request subtitles");
  },
);

export const DisconnectedPaused = meta.story({
  args: props("request-subtitles", "paused"),
  loaders: [() => ({ feed: createQueueJobsLiveFeed({ silent: true }) })],
  beforeEach: mockDisconnected,
});

DisconnectedPaused.test("Turns resume off", async ({ canvas }) => {
  await expect(canvas.getByText(/^Showing data from/u)).toBeVisible();

  for (const button of canvas.getAllByRole("button", {
    name: "Resume queue",
  })) {
    await expect(button).toBeDisabled();
  }
});

export const Disconnected = meta.story({
  args: {
    ...props("process-media-item", "failed"),
    initialSelectedIds: ["49012", "48702"],
  },
  loaders: [() => ({ feed: createQueueJobsLiveFeed({ silent: true }) })],
  beforeEach: mockDisconnected,
});

Disconnected.test("Turns actions off", async ({ canvas }) => {
  await expect(canvas.getByText(/^Showing data from/u)).toBeVisible();

  for (const name of ["Retry", "Remove", "Pause queue", "Clean"]) {
    await expect(canvas.getByRole("button", { name })).toBeDisabled();
  }
});

export const BackendUnavailable = meta.story({
  args: { initialSelectedIds: ["49012", "48702"] },
  loaders: [
    () => {
      const feed = createQueueJobsLiveFeed();

      feed.publish({ queueJobsLive: queueBackendUnavailableResult });

      return { feed };
    },
  ],
});

BackendUnavailable.test(
  "Shows the last data as stale and turns actions off",
  async ({ canvas }) => {
    await expect(await canvas.findByText(/^Showing data from/u)).toBeVisible();
    await expect(canvas.getByText("Connection Error")).toBeVisible();
    await expect(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    ).toBeVisible();

    for (const name of ["Retry", "Remove", "Pause queue", "Clean"]) {
      await expect(canvas.getByRole("button", { name })).toBeDisabled();
    }
  },
);

export const LiveSelectionDrop = meta.story({
  args: { initialSelectedIds: ["49012"] },
});

LiveSelectionDrop.test(
  "Drops a selected job that leaves the page",
  async ({ canvas, loaded }) => {
    await expect(canvas.getByText("Selected")).toBeVisible();

    feedOf(loaded).publish(withoutJob49012());

    await waitFor(async () => {
      await expect(
        canvas.queryByRole("checkbox", { name: "Select job 49012" }),
      ).not.toBeInTheDocument();
    });
    await expect(canvas.queryByText("Selected")).not.toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Failed 6" })).toBeVisible();

    feedOf(loaded).publish(
      toQueueJobsLiveResult(
        getQueue("process-media-item") ?? expect.fail("Missing queue"),
        getJobs("process-media-item", "failed", 1),
      ),
    );

    // Back on the page, it isn't selected again
    await expect(
      await canvas.findByRole("checkbox", { name: "Select job 49012" }),
    ).not.toBeChecked();
    await expect(canvas.queryByText("Selected")).not.toBeInTheDocument();
  },
);

export const ReadOnly = meta.story({
  args: { canManage: false, initialSelectedIds: ["49012", "48702"] },
});

ReadOnly.test(
  "Turns actions off without the manage permission",
  async ({ canvas }) => {
    await expect(canvas.queryByText(/^Showing data from/u)).toBeNull();

    for (const name of ["Retry", "Remove", "Pause queue", "Clean"]) {
      await expect(canvas.getByRole("button", { name })).toBeDisabled();
    }
  },
);

export const ChildJobPreselected = meta.story({
  args: { initialSelectedIds: ["48998", "49012", "48702"] },
});

ChildJobPreselected.test(
  "Counts and acts on top-level jobs only",
  async ({ canvas, canvasElement, userEvent }) => {
    await expect(
      canvas.getByText("Selected").previousElementSibling,
    ).toHaveTextContent("2");

    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expectToast(canvasElement, "Retried 2 jobs");
  },
);

export const Mobile = meta.story({
  parameters: { viewport: { options: INITIAL_VIEWPORTS } },
  globals: { viewport: { value: "mobile1", isRotated: false } },
});

Failed.test(
  "Retries the selected jobs",
  async ({ canvas, canvasElement, userEvent }) => {
    for (const id of ["49012", "48702"]) {
      await userEvent.click(
        canvas.getByRole("checkbox", { name: `Select job ${id}` }),
      );
    }

    await expect(
      canvas.getByText("Selected").previousElementSibling,
    ).toHaveTextContent("2");

    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expectToast(canvasElement, "Retried 2 jobs");
    await waitFor(async () => {
      await expect(canvas.getByRole("region", { name: "Jobs" })).toHaveFocus();
    });
  },
);

Failed.test(
  "Removes the selected jobs after confirming",
  async ({ canvas, canvasElement, userEvent }) => {
    const body = within(
      canvas.getByRole("heading", { level: 1 }).ownerDocument.body,
    );

    for (const id of ["49012", "48702"]) {
      await userEvent.click(
        canvas.getByRole("checkbox", { name: `Select job ${id}` }),
      );
    }

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    await waitFor(async () => {
      await expect(
        body.getByRole("alertdialog", { name: "Remove 2 jobs?" }),
      ).toBeVisible();
    });

    await userEvent.click(body.getByRole("button", { name: "Remove 2 jobs" }));

    await expectToast(canvasElement, "Removed 2 jobs");
    await waitFor(async () => {
      await expect(canvas.getByRole("region", { name: "Jobs" })).toHaveFocus();
    });
    await expect(
      canvas.queryByRole("button", { name: "Clear selection" }),
    ).not.toBeInTheDocument();
  },
);

Failed.test(
  "Keeps the jobs an open confirmation was asked about",
  async ({ canvas, canvasElement, loaded, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    for (const id of ["49012", "48702"]) {
      await userEvent.click(
        canvas.getByRole("checkbox", { name: `Select job ${id}` }),
      );
    }

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    const dialog = await body.findByRole("alertdialog", {
      name: "Remove 2 jobs?",
    });

    feedOf(loaded).publish(withoutJob49012());

    await waitFor(async () => {
      await expect(
        canvas.queryByRole("checkbox", { name: "Select job 49012" }),
      ).not.toBeInTheDocument();
    });
    await expect(dialog).toBeVisible();
    await expect(within(dialog).getByText(/#49012 and #48702/u)).toBeVisible();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove 2 jobs" }),
    );

    await expectToast(canvasElement, "Removed 2 jobs");
  },
);

Failed.test(
  "Selecting all skips child jobs",
  async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("checkbox", {
        name: "Select all 4 top-level jobs on this page",
      }),
    );

    await expect(
      canvas.getByText("Selected").previousElementSibling,
    ).toHaveTextContent("4");

    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expectToast(canvasElement, "Retried 4 jobs");
  },
);

Failed.test(
  "Cleans failed jobs after confirming",
  async ({ canvas, canvasElement, userEvent }) => {
    const body = within(
      canvas.getByRole("heading", { level: 1 }).ownerDocument.body,
    );

    await userEvent.click(canvas.getByRole("button", { name: "Clean" }));
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Clean failed jobs" }),
    );

    await waitFor(async () => {
      await expect(
        body.getByRole("alertdialog", { name: "Clean 7 failed jobs?" }),
      ).toBeVisible();
    });

    await userEvent.click(body.getByRole("button", { name: "Clean 7 jobs" }));

    await expectToast(canvasElement, "Cleaned 7 failed jobs");
  },
);

Failed.test(
  "Pauses the queue after confirming",
  async ({ canvas, canvasElement, userEvent }) => {
    const body = within(
      canvas.getByRole("heading", { level: 1 }).ownerDocument.body,
    );

    await userEvent.click(canvas.getByRole("button", { name: "Pause queue" }));

    await waitFor(async () => {
      await expect(
        body.getByRole("alertdialog", {
          name: "Pause Process media item?",
        }),
      ).toBeVisible();
    });

    await userEvent.click(body.getByRole("button", { name: "Pause queue" }));

    await expectToast(canvasElement, "Paused Process media item");
  },
);

export const Waiting = meta.story({
  args: props("process-item-request", "waiting"),
});

Waiting.test("Offers Remove but not Retry", async ({ canvas, userEvent }) => {
  const [firstJob] = canvas.getAllByRole("checkbox", { name: /^Select job /u });

  expect.assert(firstJob);

  await userEvent.click(firstJob);

  await expect(canvas.getByRole("button", { name: "Remove" })).toBeVisible();
  await expect(
    canvas.queryByRole("button", { name: "Retry" }),
  ).not.toBeInTheDocument();
});

const SelectionResetHarness = (args: QueuePageProps) => {
  const [view, setView] = useState({
    state: "failed" as JobState,
    jobPage: getJobs("process-media-item", "failed", 1),
  });

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setView({
            state: "completed",
            jobPage: getJobs("process-media-item", "completed", 1),
          });
        }}
      >
        Switch to Completed
      </button>
      <QueuePage {...args} state={view.state} jobPage={view.jobPage} />
    </>
  );
};

export const SelectionReset = meta.story({
  render: (args) => <SelectionResetHarness {...args} />,
});

SelectionReset.test(
  "Clears the selection when the tab changes",
  async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    );
    await expect(canvas.getByText("Selected")).toBeVisible();

    await userEvent.click(
      canvas.getByRole("button", { name: "Switch to Completed" }),
    );

    await expect(canvas.queryByText("Selected")).not.toBeInTheDocument();

    for (const checkbox of canvas.queryAllByRole("checkbox")) {
      await expect(checkbox).not.toBeChecked();
    }
  },
);

export const PartialRetry = meta.story({
  args: { initialSelectedIds: ["49012", "48702"] },
  beforeEach() {
    mocked(retryJobs).mockResolvedValue(
      batchResult(["49012"], [{ id: "48702", reason: "Job not found" }]),
    );
  },
});

PartialRetry.test(
  "Warns about the jobs Riven refused and keeps them selected",
  async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expectToast(canvasElement, "Retried 1 of 2 jobs");
    await expectToast(canvasElement, "Job not found");
    await expect(mocked(retryJobs)).toHaveBeenCalledWith({
      queueName: "process-media-item",
      jobIds: ["49012", "48702"],
    });
    await expect(
      canvas.getByRole("checkbox", { name: "Select job 48702" }),
    ).toBeChecked();
    await expect(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    ).not.toBeChecked();
    await expect(
      canvas.getByText("Selected").previousElementSibling,
    ).toHaveTextContent("1");
  },
);

export const RemovePending = meta.story({
  args: { initialSelectedIds: ["49012", "48702"] },
  beforeEach() {
    // Riven is still stopping the jobs' children
    mocked(removeJobs).mockReturnValue(
      new Promise(() => {
        /* never settles */
      }),
    );
  },
  async play({ canvas, canvasElement, userEvent }) {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await userEvent.click(
      await body.findByRole("button", { name: "Remove 2 jobs" }),
    );
  },
});

RemovePending.test(
  "Holds the confirmation open with a spinner until Riven answers",
  async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = body.getByRole("alertdialog", { name: "Remove 2 jobs?" });
    const confirm = within(dialog).getByRole("button", {
      name: "Remove 2 jobs",
    });

    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    await expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeDisabled();
    await expect(dialog).toBeVisible();
  },
);

Failed.test(
  "Says why Riven couldn't remove any of the jobs",
  async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    mocked(removeJobs).mockResolvedValue(
      batchResult(
        [],
        [
          { id: "49012", reason: "Job is running" },
          { id: "48702", reason: "Job not found" },
        ],
      ),
    );

    for (const id of ["49012", "48702"]) {
      await userEvent.click(
        canvas.getByRole("checkbox", { name: `Select job ${id}` }),
      );
    }

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await userEvent.click(
      await body.findByRole("button", { name: "Remove 2 jobs" }),
    );

    await expectToast(canvasElement, "Couldn't remove 2 jobs");
    await expectToast(canvasElement, "Job is running");
    await waitFor(async () => {
      await expect(body.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    await expect(
      canvas.getByText("Selected").previousElementSibling,
    ).toHaveTextContent("2");
  },
);

Failed.test(
  "Says when an action fails",
  async ({ canvas, canvasElement, userEvent }) => {
    mocked(retryJobs).mockResolvedValue({
      serverError: "Something went wrong while executing the operation.",
    });

    await userEvent.click(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expectToast(
      canvasElement,
      "Something went wrong while executing the operation.",
    );
    await expect(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    ).toBeChecked();
  },
);

Failed.test(
  "Holds Remove while a Retry runs",
  async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    mocked(retryJobs).mockReturnValue(
      new Promise(() => {
        /* never settles */
      }),
    );

    await userEvent.click(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    const confirm = await body.findByRole("button", { name: "Remove 1 job" });

    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    await expect(mocked(removeJobs)).not.toHaveBeenCalled();
  },
);

Failed.test(
  "Says when an action throws",
  async ({ canvas, canvasElement, userEvent }) => {
    mocked(retryJobs).mockRejectedValue(new Error("Riven can't be reached"));

    await userEvent.click(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expectToast(canvasElement, "Riven can't be reached");
    await expect(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    ).toBeChecked();
  },
);

Failed.test(
  "Turns an open confirmation off when Riven can't be reached",
  async ({ canvas, canvasElement, loaded, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    const dialog = await body.findByRole("alertdialog", {
      name: "Remove 1 job?",
    });

    feedOf(loaded).publish({ queueJobsLive: queueBackendUnavailableResult });

    await waitFor(async () => {
      await expect(
        within(dialog).getByRole("button", { name: "Remove 1 job" }),
      ).toBeDisabled();
    });
    await expect(dialog).toBeVisible();
    await expect(mocked(removeJobs)).not.toHaveBeenCalled();
  },
);
