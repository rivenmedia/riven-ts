import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { expect, mocked, spyOn, waitFor, within } from "storybook/test";
import { INITIAL_VIEWPORTS } from "storybook/viewport";

import { preview } from "#.storybook/preview.tsx";
import { useLiveConnection } from "#components/providers/live-connection/live-connection.tsx";
import {
  createJobLiveFeed,
  toJobLiveResult,
} from "#mocks/handlers/queues.handler.ts";

import { getJob, getJobs, getQueue } from "../../../_fixtures/fixture-data.ts";
import { FIXTURE_NOW } from "../../../_fixtures/jobs.fixture.ts";
import { useNow } from "../../../_hooks/use-now.ts";
import { jobHref } from "../../../_utilities/queue-routes.ts";
import { removeJobs } from "../../_actions/remove-jobs.action.ts";
import { retryJobs } from "../../_actions/retry-jobs.action.ts";
import { JobPage } from "./page.client.tsx";

import type { JobLiveFeed } from "#mocks/handlers/queues.handler.ts";
import type { JobDetail } from "../../../_types/job-queue.ts";

const props = (queueName: string, jobId: string) => {
  const queue = getQueue(queueName);
  const job = getJob(queueName, jobId);

  if (!queue || !job) {
    throw new Error(`Unknown fixture job ${queueName} #${jobId}`);
  }

  return { queue, job };
};

const activeJobId = getJobs("process-item-request", "active", 1).jobs[0]?.id;

if (!activeJobId) {
  throw new Error("Missing a generated active job");
}

/** The story's live feed. Its loader creates one for each story, so no story shares another's subscribers. */
const feedOf = (loaded: { feed?: JobLiveFeed }) => {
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

/** Riven's outcome for a Retry or Remove. */
const batchResult = (
  succeeded: readonly string[],
  failed: readonly { id: string; reason: string }[] = [],
) => ({
  data: {
    __typename: "JobBatchResult" as const,
    succeeded: [...succeeded],
    failed: failed.map((failure) => ({
      __typename: "JobBatchFailure" as const,
      ...failure,
    })),
  },
});

/** A live feed that has already sent `job`, so the page shows it rather than the fixture. */
const feedWith = (job: JobDetail | null) => () => {
  const feed = createJobLiveFeed();

  feed.publish(toJobLiveResult(job));

  return { feed };
};

const longLogsJob: JobDetail = {
  ...props("process-media-item", "49012").job,
  logs: {
    lines: Array.from(
      { length: 500 },
      (_, index) => `13:49:52  Checked stream ${(index + 101).toString()}`,
    ),
    total: 600,
  },
};

const truncatedDataJob: JobDetail = {
  ...props("process-media-item", "49012").job,
  data: { text: '{\n  "streams": [\n    "a",', truncated: true },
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
  title: "Pages / Queues / Job",
  component: JobPage,
  args: {
    ...props("scrape-item", "48213"),
    serverNow: FIXTURE_NOW,
    locale: "en-GB",
    canManage: true,
  },
  parameters: { layout: "fullscreen" },
  loaders: [() => ({ feed: createJobLiveFeed() })],
  beforeEach({ loaded, msw }) {
    mocked(useNow).mockImplementation((serverNow) => serverNow);
    mocked(retryJobs).mockImplementation(async ({ jobIds }) =>
      Promise.resolve(batchResult(jobIds)),
    );
    mocked(removeJobs).mockImplementation(async ({ jobIds }) =>
      Promise.resolve(batchResult(jobIds)),
    );

    msw.use(feedOf(loaded).handler);
  },
  async play({ loaded }) {
    // Riven sends the view as soon as the page subscribes
    await waitFor(async () => {
      await expect(feedOf(loaded).subscriberCount).toBeGreaterThan(0);
    });
  },
});

export const ChildJob = meta.story();

ChildJob.test("Shows the job and its state", async ({ canvas }) => {
  const heading = canvas.getByRole("heading", { name: "Job #48213", level: 1 });

  expect.assert(heading.parentElement);

  await expect(heading).toBeVisible();
  await expect(within(heading.parentElement).getByText("Failed")).toBeVisible();
  await expect(
    canvas.getByRole("link", { name: "Scrape item" }),
  ).toHaveAttribute("href", "/queues/scrape-item");
});

ChildJob.test(
  "Names the media item and queue in the subtitle",
  async ({ canvas }) => {
    await expect(
      canvas.getByText("Severance", { selector: "p" }),
    ).toHaveTextContent("Severance in scrape-item");
  },
);

ChildJob.test("Summarises the job", async ({ canvas }) => {
  const summary = within(canvas.getByRole("region", { name: "Summary" }));

  await expect(summary.getByText("Severance S02E07")).toBeVisible();
  await expect(summary.getByText("3 of 3")).toBeVisible();
  await expect(summary.getByText("32.4 s")).toBeVisible();
  await expect(
    summary.getByRole("link", { name: "process-media-item #48190" }),
  ).toHaveAttribute("href", jobHref("process-media-item", "48190"));
  await expect(summary.queryByText("Progress")).toBeNull();
});

ChildJob.test("Sends actions to the top-level job", async ({ canvas }) => {
  await expect(
    canvas.getByText("Part of a flow. Act on its top-level job instead."),
  ).toBeVisible();
  await expect(
    within(canvas.getByRole("note")).getByRole("link", {
      name: "process-item-request #48177",
    }),
  ).toHaveAttribute("href", jobHref("process-item-request", "48177"));
  await expect(canvas.queryByRole("button", { name: "Retry" })).toBeNull();
  await expect(canvas.queryByRole("button", { name: "Remove" })).toBeNull();
});

ChildJob.test("Shows the failure, logs and flow", async ({ canvas }) => {
  await expect(
    canvas.getAllByText("No streams passed ranking (0 of 41)").length,
  ).toBeGreaterThan(0);
  await expect(canvas.getByText("5 lines")).toBeVisible();
  await expect(canvas.getByText(/"step": "scrape"/u)).toBeVisible();
  await expect(canvas.getByText("Media item")).toBeVisible();
});

ChildJob.test(
  "Copies the link",
  async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Copy link" }));

    await expectToast(canvasElement, "Link copied");
  },
);

ChildJob.test(
  "Says when the link can't be copied",
  async ({ canvas, canvasElement, userEvent }) => {
    const writeText = spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("denied"),
    );

    await userEvent.click(canvas.getByRole("button", { name: "Copy link" }));

    await expectToast(canvasElement, "Couldn't copy the link");

    writeText.mockRestore();
  },
);

export const TopLevelFailedJob = meta.story({
  args: props("process-media-item", "49012"),
});

TopLevelFailedJob.test("Offers Retry and Remove", async ({ canvas }) => {
  await expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled();
  await expect(canvas.getByRole("button", { name: "Remove" })).toBeEnabled();
  await expect(canvas.queryByRole("note")).toBeNull();
  await expect(canvas.queryByText("Parent job")).toBeNull();
});

TopLevelFailedJob.test(
  "Retries without asking",
  async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expect(canvas.queryByRole("alertdialog")).toBeNull();
    await expectToast(canvasElement, "Retried 1 job");
  },
);

TopLevelFailedJob.test(
  "Removes the job after confirming, then leaves the page",
  async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    await waitFor(async () => {
      await expect(
        body.getByRole("alertdialog", { name: "Remove 1 job?" }),
      ).toBeVisible();
    });

    await userEvent.click(body.getByRole("button", { name: "Remove 1 job" }));

    await expectToast(canvasElement, "Removed 1 job");
    await expect(mocked(removeJobs)).toHaveBeenCalledWith({
      queueName: "process-media-item",
      jobIds: ["49012"],
    });
    await expect(getRouter().push).toHaveBeenCalledWith(
      "/queues/process-media-item",
    );
  },
);

TopLevelFailedJob.test(
  "Stays on the page when Riven refuses the removal",
  async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    mocked(removeJobs).mockResolvedValue(
      batchResult([], [{ id: "49012", reason: "Job is running" }]),
    );

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await userEvent.click(
      await body.findByRole("button", { name: "Remove 1 job" }),
    );

    await expectToast(canvasElement, "Couldn't remove 1 job");
    await expectToast(canvasElement, "Job is running");
    await waitFor(async () => {
      await expect(body.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    await expect(getRouter().push).not.toHaveBeenCalled();
  },
);

TopLevelFailedJob.test(
  "Says when Remove throws, and stays on the page",
  async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    mocked(removeJobs).mockRejectedValue(new Error("Riven can't be reached"));

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await userEvent.click(
      await body.findByRole("button", { name: "Remove 1 job" }),
    );

    await expectToast(canvasElement, "Riven can't be reached");
    await waitFor(async () => {
      await expect(body.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    await expect(getRouter().push).not.toHaveBeenCalled();
  },
);

TopLevelFailedJob.test(
  "Says when Retry throws",
  async ({ canvas, canvasElement, userEvent }) => {
    mocked(retryJobs).mockRejectedValue(new Error("Riven can't be reached"));

    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expectToast(canvasElement, "Riven can't be reached");
    await expect(canvas.getByRole("button", { name: "Retry" })).toBeEnabled();
  },
);

TopLevelFailedJob.test(
  "Says why Riven couldn't retry the job",
  async ({ canvas, canvasElement, userEvent }) => {
    mocked(retryJobs).mockResolvedValue(
      batchResult([], [{ id: "49012", reason: "Job not found" }]),
    );

    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

    await expectToast(canvasElement, "Couldn't retry 1 job");
    await expectToast(canvasElement, "Job not found");
  },
);

TopLevelFailedJob.test(
  "Turns an open confirmation off when the job is deleted",
  async ({ canvas, canvasElement, loaded, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    const dialog = await body.findByRole("alertdialog", {
      name: "Remove 1 job?",
    });

    feedOf(loaded).publish(toJobLiveResult(null));

    await waitFor(async () => {
      await expect(
        within(dialog).getByRole("button", { name: "Remove 1 job" }),
      ).toBeDisabled();
    });
    await waitFor(async () => {
      await expect(dialog).toBeVisible();
    });
  },
);

TopLevelFailedJob.test(
  "Keeps an open confirmation when the job starts running",
  async ({ canvas, canvasElement, loaded, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const { job } = props("process-media-item", "49012");

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    const dialog = await body.findByRole("alertdialog", {
      name: "Remove 1 job?",
    });

    feedOf(loaded).publish(toJobLiveResult({ ...job, state: "active" }));

    await waitFor(async () => {
      await expect(
        canvas.queryByRole("button", { name: "Remove" }),
      ).not.toBeInTheDocument();
    });
    await waitFor(async () => {
      await expect(dialog).toBeVisible();
    });
    await expect(
      within(dialog).getByRole("button", { name: "Remove 1 job" }),
    ).toBeEnabled();
  },
);

export const ActiveJob = meta.story({
  args: props("process-item-request", activeJobId),
});

ActiveJob.test("Has no actions and no failure", async ({ canvas }) => {
  await expect(canvas.queryByRole("button", { name: "Retry" })).toBeNull();
  await expect(canvas.queryByRole("button", { name: "Remove" })).toBeNull();
  await expect(canvas.queryByRole("region", { name: "Failure" })).toBeNull();
  await expect(
    within(canvas.getByRole("region", { name: "Summary" })).getByText(
      "Progress",
    ),
  ).toBeVisible();
});

export const Disconnected = meta.story({
  args: props("process-media-item", "49012"),
  loaders: [() => ({ feed: createJobLiveFeed({ silent: true }) })],
  beforeEach: mockDisconnected,
});

Disconnected.test("Turns actions off", async ({ canvas }) => {
  await expect(canvas.getByText(/^Showing data from/u)).toBeVisible();

  for (const name of ["Retry", "Remove", "Copy link"]) {
    await expect(canvas.getByRole("button", { name })).toBeDisabled();
  }
});

export const DeletedWhileOpen = meta.story({
  args: props("process-media-item", "49012"),
  loaders: [
    () => {
      const feed = createJobLiveFeed();

      feed.publish(toJobLiveResult(null));

      return { feed };
    },
  ],
});

DeletedWhileOpen.test(
  "Keeps the last data, says the job was deleted and turns actions off",
  async ({ canvas }) => {
    const notice = await canvas.findByRole("alert");

    await expect(notice).toHaveTextContent(
      "This job was deleted after you opened this page.",
    );
    await expect(notice).toHaveTextContent(
      "Someone may have removed or cleaned it, or Riven deleted it as part of its automatic clean-up of old jobs.",
    );
    await expect(
      canvas.getByRole("heading", { name: "Job #49012", level: 1 }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("region", { name: "Summary" }).closest(".opacity-45"),
    ).not.toBeNull();
    await expect(canvas.queryByText(/^Showing data from/u)).toBeNull();

    for (const name of ["Retry", "Remove", "Copy link"]) {
      await expect(canvas.getByRole("button", { name })).toBeDisabled();
    }
  },
);

export const ReadOnly = meta.story({
  args: { ...props("process-media-item", "49012"), canManage: false },
});

ReadOnly.test("Turns Retry and Remove off", async ({ canvas }) => {
  for (const name of ["Retry", "Remove"]) {
    await expect(canvas.getByRole("button", { name })).toBeDisabled();
  }

  await expect(canvas.getByRole("button", { name: "Copy link" })).toBeEnabled();
});

export const Mobile = meta.story({
  parameters: { viewport: { options: INITIAL_VIEWPORTS } },
  globals: { viewport: { value: "mobile1", isRotated: false } },
});

export const LongLogs = meta.story({
  args: { job: longLogsJob, queue: props("process-media-item", "49012").queue },
  loaders: [feedWith(longLogsJob)],
});

LongLogs.test("Says only the last log lines are shown", async ({ canvas }) => {
  await expect(
    await canvas.findByText("Showing the last 500 of 600 lines"),
  ).toBeVisible();
});

export const TruncatedData = meta.story({
  args: {
    job: truncatedDataJob,
    queue: props("process-media-item", "49012").queue,
  },
  loaders: [feedWith(truncatedDataJob)],
});

TruncatedData.test("Says the input data was cut", async ({ canvas }) => {
  await expect(
    await canvas.findByText("Truncated, showing the first 100 KB"),
  ).toBeVisible();
});
