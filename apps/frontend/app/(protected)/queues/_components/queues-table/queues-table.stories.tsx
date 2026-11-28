import { expect } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { getQueues } from "../../_fixtures/fixture-data.ts";
import { emptyJobCounts } from "../../_utilities/job-counts.ts";
import { queueHref } from "../../_utilities/queue-routes.ts";
import { QueuesTable } from "./queues-table.tsx";

import type { QueueSummary } from "../../_types/job-queue.ts";

const meta = preview.meta({
  title: "Pages / Queues / Components / QueuesTable",
  component: QueuesTable,
  args: { queues: getQueues(), locale: "en-GB" },
});

export const Default = meta.story();

Default.test("Lists the three sections with counts", async ({ canvas }) => {
  await expect(canvas.getByText("All queues")).toBeInTheDocument();
  await expect(canvas.getByText("31 queues")).toBeInTheDocument();
  await expect(canvas.getByText("Flows · 9 queues")).toBeInTheDocument();
  await expect(
    canvas.getByText("Sandboxed jobs · 3 queues"),
  ).toBeInTheDocument();
  await expect(
    canvas.getByText("Plugins · 13 plugins, 19 queues"),
  ).toBeInTheDocument();
});

Default.test(
  "Collapses plugin groups until they are expanded",
  async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole("button", { name: /^Expand StremThru\b/u });

    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    const stremthruLinks = () =>
      canvas
        .queryAllByRole("link")
        .filter((link) => link.getAttribute("href")?.includes("stremthru"));

    await expect(stremthruLinks()).toHaveLength(0);

    await userEvent.click(
      canvas.getByRole("switch", { name: "Show empty queues" }),
    );
    await userEvent.click(toggle);

    await expect(
      canvas.getByRole("button", { name: /^Collapse StremThru\b/u }),
    ).toHaveAttribute("aria-expanded", "true");
    await expect(stremthruLinks()).toHaveLength(6);
  },
);

Default.test(
  "Links a plugin queue to its queue page",
  async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: /^Expand Torrentio\b/u }),
    );

    const link = canvas.getByRole("link", { name: "Scrape requested" });

    await expect(link).toHaveAttribute(
      "href",
      queueHref("riven.media-item.scrape.requested.plugin[torrentio]"),
    );
  },
);

Default.test("Marks a paused queue", async ({ canvas }) => {
  const link = canvas.getByRole("link", { name: "Request subtitles" });

  await expect(link.parentElement).toHaveTextContent("Paused");
});

const withoutJobs = (queue: QueueSummary): QueueSummary => ({
  ...queue,
  counts: emptyJobCounts(),
});

export const WithIdleQueues = meta.story({
  args: {
    queues: getQueues().map((queue, index) =>
      index % 4 === 0 ? withoutJobs(queue) : queue,
    ),
  },
});

WithIdleQueues.test(
  "Hides queues without jobs until asked to show them",
  async ({ canvas, userEvent }) => {
    const toggle = canvas.getByRole("switch", { name: "Show empty queues" });
    const total = canvas.getByRole("heading", {
      name: "All queues",
    }).nextElementSibling;

    await expect(toggle).not.toBeChecked();
    await expect(total).toHaveTextContent("23 queues");

    await userEvent.click(toggle);

    await expect(toggle).toBeChecked();
    await expect(total).toHaveTextContent("32 queues");
  },
);

export const Empty = meta.story({ args: { queues: [] } });

Empty.test("Explains that there are no queues", async ({ canvas }) => {
  await expect(canvas.getByText("No queues yet")).toBeInTheDocument();
});
