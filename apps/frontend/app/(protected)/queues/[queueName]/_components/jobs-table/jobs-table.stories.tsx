import { expect, fn } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { getJobs } from "../../../_fixtures/fixture-data.ts";
import { FIXTURE_NOW } from "../../../_fixtures/jobs.fixture.ts";
import { jobHref } from "../../../_utilities/queue-routes.ts";
import { JobsTable } from "./jobs-table.tsx";

import type { JobSummary } from "../../../_types/job-queue.ts";
import type { JobState } from "../../../_utilities/job-states.ts";

const processMediaItemJobs = (state: JobState) =>
  getJobs("process-media-item", state, 1).jobs;

const meta = preview.meta({
  title: "Pages / Queues / Components / JobsTable",
  component: JobsTable,
  args: {
    jobs: processMediaItemJobs("waiting"),
    state: "waiting",
    now: FIXTURE_NOW,
    locale: "en-GB",
    selectedIds: new Set<string>(),
    onSelectedIdsChange: fn(),
  },
});

const columnHeaders = (canvas: {
  getAllByRole: (role: string) => HTMLElement[];
}) =>
  canvas
    .getAllByRole("columnheader")
    .map((header) => header.textContent)
    .filter(Boolean);

/** The text of each row's Attempts cell. */
const attemptsCells = (canvas: {
  getAllByRole: (role: string) => HTMLElement[];
}) => {
  const column = canvas
    .getAllByRole("columnheader")
    .findIndex((header) => header.textContent === "Attempts");

  return canvas
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelectorAll("td")[column]?.textContent);
};

export const Waiting = meta.story();

Waiting.test(
  "Shows when each job was created and how long it waited",
  async ({ canvas }) => {
    await expect(columnHeaders(canvas)).toEqual([
      "Job",
      "Media item",
      "Attempts",
      "Created",
      "Waiting for",
    ]);
  },
);

export const Prioritized = meta.story({
  args: { jobs: processMediaItemJobs("prioritized"), state: "prioritized" },
});

export const WaitingChildren = meta.story({
  args: {
    jobs: processMediaItemJobs("waiting-children"),
    state: "waiting-children",
  },
});

WaitingChildren.test("Reads the child progress", async ({ canvas }) => {
  await expect(canvas.getAllByText(/ of \d+ done$/u).length).toBeGreaterThan(0);
});

export const Active = meta.story({
  args: { jobs: processMediaItemJobs("active"), state: "active" },
});

Active.test("Has no checkboxes", async ({ canvas }) => {
  await expect(canvas.queryAllByRole("checkbox")).toHaveLength(0);
  await expect(canvas.getAllByText(/^\d+%$/u).length).toBeGreaterThan(0);
});

export const ActiveWithoutProgress = meta.story({
  args: {
    jobs: processMediaItemJobs("active").map(
      ({ progress: _progress, ...job }) => job,
    ),
    state: "active",
  },
});

ActiveWithoutProgress.test(
  "Shows a dash for progress the job hasn't reported",
  async ({ canvas }) => {
    const progressCells = canvas
      .getAllByRole("row")
      .slice(1)
      .map((row) => [...row.querySelectorAll("td")].at(-1)?.textContent);

    await expect(progressCells.length).toBeGreaterThan(0);
    await expect(progressCells.every((text) => text === "—")).toBe(true);
    await expect(canvas.queryByText(/^\d+%$/u)).toBeNull();
  },
);

export const Delayed = meta.story({
  args: { jobs: getJobs("scrape-item", "delayed", 1).jobs, state: "delayed" },
});

Delayed.test(
  "Labels the reasons without saying delayed",
  async ({ canvas }) => {
    await expect(
      canvas.getAllByText(/^(Retry backoff|Scheduled)$/u).length,
    ).toBeGreaterThan(0);
    await expect(canvas.queryByText(/delayed/iu)).not.toBeInTheDocument();
  },
);

export const Failed = meta.story({
  args: { jobs: processMediaItemJobs("failed"), state: "failed" },
});

Failed.test("Shows the failure columns", async ({ canvas }) => {
  await expect(columnHeaders(canvas)).toEqual([
    "Job",
    "Media item",
    "Attempts",
    "Failure reason",
    "Failed",
    "Duration",
  ]);
});

Failed.test(
  "Shows the attempts made out of the maximum",
  async ({ canvas }) => {
    const cells = attemptsCells(canvas);

    await expect(cells.length).toBeGreaterThan(0);
    await expect(cells.every((text) => /^\d+ \/ 3$/u.test(text ?? ""))).toBe(
      true,
    );
  },
);

Failed.test("Opens jobs in a new tab", async ({ canvas }) => {
  const link = canvas.getByRole("link", {
    name: "Job 49012 (opens in a new tab)",
  });

  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute(
    "rel",
    expect.stringContaining("noopener"),
  );
});

Failed.test("Selects only top-level jobs", async ({ canvas }) => {
  const labels = canvas
    .getAllByRole("checkbox")
    .map((box) => box.getAttribute("aria-label"));

  await expect(labels).toEqual([
    "Select all 4 top-level jobs on this page",
    "Select job 49012",
    "Select job 48702",
    "Select job 48655",
    "Select job 48302",
  ]);
  await expect(
    canvas.queryByRole("checkbox", { name: "Select job 48998" }),
  ).not.toBeInTheDocument();
});

Failed.test("Names the flow a child job belongs to", async ({ canvas }) => {
  const parent = canvas.getByRole("link", {
    name: "process-item-request #48960 (opens in a new tab)",
  });

  await expect(parent).toHaveAttribute("target", "_blank");

  await expect(parent.parentElement).toHaveTextContent(
    "In flow under process-item-request #48960",
  );
  await expect(parent).toHaveAttribute(
    "href",
    jobHref("process-item-request", "48960"),
  );
});

export const Completed = meta.story({
  args: { jobs: processMediaItemJobs("completed"), state: "completed" },
});

export const Paused = meta.story({
  args: {
    jobs: getJobs("request-subtitles", "paused", 1).jobs,
    state: "paused",
  },
});

export const ChildJobsOnly = meta.story({
  args: { jobs: getJobs("scrape-item", "failed", 1).jobs, state: "failed" },
});

ChildJobsOnly.test("Has no checkboxes at all", async ({ canvas }) => {
  await expect(canvas.queryAllByRole("checkbox")).toHaveLength(0);
});

export const Empty = meta.story({
  args: { jobs: [], state: "waiting-children" },
});

Empty.test("Explains that there are no jobs", async ({ canvas }) => {
  await expect(canvas.getByText("No jobs are awaiting children")).toBeVisible();
});

export const SelectedSome = meta.story({
  args: {
    jobs: processMediaItemJobs("failed"),
    state: "failed",
    selectedIds: new Set(["49012"]),
  },
});

SelectedSome.test(
  "Selects and clears from the header",
  async ({ canvas, userEvent, args }) => {
    const header = canvas.getByRole("checkbox", {
      name: "Select all 4 top-level jobs on this page",
    });

    await expect(header).toHaveAttribute("aria-checked", "mixed");
    await expect(
      canvas.getByRole("checkbox", { name: "Select job 49012" }),
    ).toBeChecked();

    await userEvent.click(header);

    await expect(args.onSelectedIdsChange).toHaveBeenCalledWith(
      new Set(["49012", "48702", "48655", "48302"]),
    );
  },
);

SelectedSome.test(
  "Adds a row to the selection",
  async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("checkbox", { name: "Select job 48702" }),
    );

    await expect(args.onSelectedIdsChange).toHaveBeenCalledWith(
      new Set(["49012", "48702"]),
    );
  },
);

export const AllSelected = meta.story({
  args: {
    jobs: processMediaItemJobs("failed"),
    state: "failed",
    selectedIds: new Set(["49012", "48702", "48655", "48302"]),
  },
});

AllSelected.test(
  "Clears the selection from the header",
  async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("checkbox", {
        name: "Select all 4 top-level jobs on this page",
      }),
    );

    await expect(args.onSelectedIdsChange).toHaveBeenCalledWith(new Set());
  },
);

const withOneAttempt = (job: JobSummary): JobSummary => ({
  ...job,
  maxAttempts: 1,
});

export const SingleAttempt = meta.story({
  args: {
    jobs: processMediaItemJobs("completed").map(withOneAttempt),
    state: "completed",
  },
});

SingleAttempt.test(
  "Shows only the attempts made for jobs that can't retry",
  async ({ canvas }) => {
    const cells = attemptsCells(canvas);

    await expect(cells.length).toBeGreaterThan(0);
    await expect(cells.every((text) => text === "1")).toBe(true);
  },
);
