import { expect } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { getJob } from "../../../../../_fixtures/fixture-data.ts";
import { jobHref } from "../../../../../_utilities/queue-routes.ts";
import { FlowTree } from "./flow-tree.tsx";

const job = getJob("scrape-item", "48213");

if (!job) {
  throw new Error("Missing fixture job 48213");
}

const meta = preview.meta({
  title: "Pages / Queues / Components / FlowTree",
  component: FlowTree,
  args: {
    root: job.flow,
    currentJobId: "48213",
    currentQueueName: "scrape-item",
  },
});

export const Default = meta.story();

Default.test("Links every node to its job", async ({ canvas }) => {
  const links = canvas.getAllByRole("link");

  await expect(links).toHaveLength(6);
  await expect(
    canvas.getByRole("link", { name: "scrape-item #48213" }),
  ).toHaveAttribute("href", jobHref("scrape-item", "48213"));
  await expect(
    canvas.getByRole("link", { name: "process-item-request #48177" }),
  ).toHaveAttribute("href", jobHref("process-item-request", "48177"));
});

Default.test("Marks the current node", async ({ canvas }) => {
  await expect(
    canvas.getByRole("link", { name: "scrape-item #48213" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(canvas.getByText(/· this job/u)).toBeVisible();
  await expect(
    canvas.getByRole("link", { name: "process-media-item #48190" }),
  ).not.toHaveAttribute("aria-current");
});

Default.test("Notes a failure the parent ignored", async ({ canvas }) => {
  await expect(
    canvas.getByText(/· parent ignored this failure/u),
  ).toBeVisible();
});

Default.test("Collapses and expands a node", async ({ canvas, userEvent }) => {
  const toggle = canvas.getByRole("button", {
    name: "Collapse scrape-item #48213",
  });

  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  await userEvent.click(toggle);

  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toHaveAccessibleName("Expand scrape-item #48213");
  await expect(canvas.getAllByRole("link")).toHaveLength(3);
  await expect(canvas.queryByText("parse-scrape-results")).toBeNull();

  await userEvent.click(toggle);

  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(canvas.getAllByRole("link")).toHaveLength(6);
});

export const SingleJob = meta.story({
  args: {
    root: {
      id: "1",
      queueName: "scrape-item",
      state: "waiting",
      hiddenChildCount: 0,
      children: [],
    },
    currentJobId: "1",
    currentQueueName: "scrape-item",
  },
});

SingleJob.test("Has nothing to collapse", async ({ canvas }) => {
  await expect(canvas.getAllByRole("link")).toHaveLength(1);
  await expect(canvas.queryByRole("button")).toBeNull();
});

export const SharedIds = meta.story({
  args: {
    root: {
      id: "7",
      queueName: "process-item-request",
      state: "completed",
      hiddenChildCount: 0,
      children: [
        {
          id: "7",
          queueName: "scrape-item",
          state: "completed",
          hiddenChildCount: 0,
          children: [
            {
              id: "9",
              queueName: "parse-scrape-results",
              state: "completed",
              hiddenChildCount: 0,
              children: [],
            },
          ],
        },
      ],
    },
    currentJobId: "7",
    currentQueueName: "scrape-item",
  },
});

SharedIds.test(
  "Marks only the node in the current queue when ids match",
  async ({ canvas }) => {
    await expect(
      canvas.getByRole("link", { name: "scrape-item #7" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      canvas.getByRole("link", { name: "process-item-request #7" }),
    ).not.toHaveAttribute("aria-current");
    await expect(canvas.getAllByText(/· this job/u)).toHaveLength(1);
  },
);

SharedIds.test(
  "Collapses only the node in its own queue",
  async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Collapse scrape-item #7" }),
    );

    await expect(
      canvas.getByRole("link", { name: "scrape-item #7" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByText("parse-scrape-results")).toBeNull();
    await expect(
      canvas.getByRole("button", { name: "Collapse process-item-request #7" }),
    ).toHaveAttribute("aria-expanded", "true");
  },
);

export const ManyChildren = meta.story({
  args: {
    root: {
      id: "48177",
      queueName: "process-item-request",
      state: "waiting-children",
      hiddenChildCount: 10,
      children: Array.from({ length: 3 }, (_, index) => ({
        id: (48_200 + index).toString(),
        queueName: "scrape-item",
        state: "completed" as const,
        hiddenChildCount: 0,
        children: [],
      })),
    },
    currentJobId: "48177",
    currentQueueName: "process-item-request",
  },
});

ManyChildren.test(
  "Counts the children Riven left out",
  async ({ canvas, userEvent }) => {
    await expect(canvas.getAllByRole("link")).toHaveLength(4);
    await expect(canvas.getByText("+10 more")).toBeVisible();

    await userEvent.click(
      canvas.getByRole("button", {
        name: "Collapse process-item-request #48177",
      }),
    );

    await expect(canvas.queryByText("+10 more")).toBeNull();
  },
);

const fetchQueueName = "@repo/plugin-stremthru-StremThruTorzAPI-fetch-queue";

export const WithFetchQueue = meta.story({
  args: {
    root: {
      id: "51002",
      queueName: "riven.media-item.scrape.requested.plugin[stremthru]",
      state: "completed",
      hiddenChildCount: 0,
      children: [
        {
          id: "GET https://stremthru.example/v0/torz/search",
          queueName: fetchQueueName,
          state: "completed",
          hiddenChildCount: 0,
          children: [],
        },
      ],
    },
    currentJobId: "51002",
    currentQueueName: "riven.media-item.scrape.requested.plugin[stremthru]",
  },
});

WithFetchQueue.test("Links a fetch job to its job page", async ({ canvas }) => {
  await expect(
    canvas.getByRole("link", { name: new RegExp(`^${fetchQueueName}`, "u") }),
  ).toHaveAttribute(
    "href",
    jobHref(fetchQueueName, "GET https://stremthru.example/v0/torz/search"),
  );
});

export const WithUnknownQueue = meta.story({
  args: {
    root: {
      id: "51002",
      queueName: "riven.media-item.scrape.requested.plugin[stremthru]",
      state: "completed",
      hiddenChildCount: 0,
      children: [
        {
          id: "7",
          queueName: "some-unknown-queue",
          state: "completed",
          queueKnown: false,
          hiddenChildCount: 0,
          children: [],
        },
      ],
    },
    currentJobId: "51002",
    currentQueueName: "riven.media-item.scrape.requested.plugin[stremthru]",
  },
});

WithUnknownQueue.test(
  "Shows a job in an unknown queue without a link",
  async ({ canvas }) => {
    await expect(canvas.getByText("some-unknown-queue")).toBeVisible();
    await expect(canvas.getAllByRole("link")).toHaveLength(1);
    await expect(
      canvas.queryByRole("link", { name: /some-unknown-queue/u }),
    ).toBeNull();
  },
);
