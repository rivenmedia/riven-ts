import { expect } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { JobLogs } from "./job-logs.tsx";

const meta = preview.meta({
  title: "Pages / Queues / Components / JobLogs",
  component: JobLogs,
  args: {
    locale: "en-GB",
    logs: {
      lines: [
        "13:49:52  Scraping Severance S02E07 with 2 plugins",
        "13:50:21  torrentio failed: request timed out after 30 s",
      ],
      total: 2,
    },
  },
});

export const Default = meta.story();

Default.test("Counts and shows the lines", async ({ canvas }) => {
  await expect(canvas.getByText("2 lines")).toBeVisible();
  await expect(canvas.getByText(/Scraping Severance S02E07/u)).toBeVisible();
});

export const Empty = meta.story({ args: { logs: { lines: [], total: 0 } } });

Empty.test("Says nothing was logged", async ({ canvas }) => {
  await expect(canvas.getByText("0 lines")).toBeVisible();
  await expect(
    canvas.getByText("This job hasn't logged anything."),
  ).toBeVisible();
});

export const LongLogs = meta.story({
  args: {
    logs: {
      lines: Array.from(
        { length: 500 },
        (_, index) => `13:49:52  Checked stream ${(index + 101).toString()}`,
      ),
      total: 1600,
    },
  },
});

LongLogs.test("Says only the last lines are shown", async ({ canvas }) => {
  await expect(
    canvas.getByText("Showing the last 500 of 1,600 lines"),
  ).toBeVisible();
  await expect(canvas.queryByText("500 lines")).toBeNull();
});
