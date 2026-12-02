import { expect, fn, mocked, screen, spyOn } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { sampleThroughput } from "../../_fixtures/throughput.fixture.ts";
import {
  formatSlotLabel,
  formatSlotStart,
} from "../../_utilities/throughput-axis.ts";
import { ThroughputChart } from "./throughput-chart.tsx";

import type { ThroughputSlot } from "../../_types/job-queue.ts";

/** What the live region reads for a recorded 24 hour slot. */
const readout = (slot: ThroughputSlot) =>
  `${formatSlotLabel(slot, "24h", "UTC", "en-GB")}: ${slot.completed.toLocaleString("en-GB")} completed, ${slot.failed.toLocaleString("en-GB")} failed`;

const meta = preview.meta({
  title: "Pages / Queues / Components / ThroughputChart",
  component: ThroughputChart,
  args: {
    variant: "overview",
    result: sampleThroughput({ range: "24h" }),
    range: "24h",
    onRangeChange: fn(),
    locale: "en-GB",
  },
});

export const Overview = meta.story();

Overview.test("Shows the totals and both panels", async ({ canvas }) => {
  await expect(
    canvas.getByRole("heading", { name: "Throughput" }),
  ).toBeInTheDocument();

  for (const term of ["Completed", "Failed", "Failure rate"]) {
    await expect(
      canvas.getByText(term, { selector: "dt" }).nextElementSibling,
    ).toHaveTextContent(/^[\d,.]+%?$/u);
  }

  await expect(
    canvas.getByText("Jobs that ran out of attempts", { exact: false }),
  ).toBeInTheDocument();
  await expect(
    canvas.getByText("Riven keeps 2 weeks of job metrics"),
  ).toBeInTheDocument();
});

Overview.test(
  "Presses the current range and asks for another",
  async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("button", { name: "24h" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // 2 weeks of retention covers every range but 30 days
    await expect(
      canvas
        .getAllByRole("button", { name: /^\d+[hd]$/u })
        .filter((button) => button.hasAttribute("aria-disabled"))
        .map((button) => button.textContent),
    ).toStrictEqual(["30d"]);

    await userEvent.click(canvas.getByRole("button", { name: "7d" }));

    await expect(mocked(args.onRangeChange)).toHaveBeenCalledWith("7d");
  },
);

Overview.test(
  "Shows a slot's counts on hover",
  async ({ args, canvas, userEvent }) => {
    expect.assert(args.result !== "unavailable");

    const plot = canvas.getByRole("group", { name: /^Throughput chart/u });

    await userEvent.hover(plot);

    await expect(canvas.getByRole("status")).toHaveTextContent(
      / completed, \d+ failed$/u,
    );
  },
);

export const QueuePage = meta.story({
  args: {
    variant: "queue",
    result: sampleThroughput({ range: "1h" }),
    range: "1h",
  },
});

QueuePage.test("Shows the totals beside the heading", async ({ canvas }) => {
  await expect(
    canvas.getByRole("heading", { name: "Throughput for this queue" }),
  ).toBeInTheDocument();
  await expect(canvas.getByText("Failure rate")).toBeInTheDocument();
  await expect(
    canvas.getByText("Jobs that ran out of attempts", { exact: false }),
  ).toHaveTextContent("Failed per minute · Jobs that ran out of attempts");
});

export const NothingRecorded = meta.story({
  args: {
    variant: "queue",
    result: sampleThroughput({ status: "none" }),
  },
});

NothingRecorded.test(
  "Explains that recording hasn't started",
  async ({ canvas }) => {
    await expect(canvas.getByText("Nothing recorded yet")).toBeInTheDocument();
    await expect(
      canvas.getByText(
        "Riven starts recording throughput when the next job finishes.",
      ),
    ).toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Show table" }),
    ).not.toBeInTheDocument();
  },
);

export const NothingInRange = meta.story({
  args: {
    variant: "queue",
    result: sampleThroughput({ range: "1h", status: "empty" }),
    range: "1h",
  },
});

NothingInRange.test("Explains that no job finished", async ({ canvas }) => {
  await expect(
    canvas.getByText("No jobs finished in the last hour."),
  ).toBeInTheDocument();
  await expect(
    canvas.getByText("Completed and failed jobs show here as they finish."),
  ).toBeInTheDocument();
  await expect(canvas.getByText("Failure rate").lastChild).toHaveTextContent(
    "—",
  );
});

export const Unavailable = meta.story({
  args: { variant: "queue", result: "unavailable", range: "24h" },
});

Unavailable.test(
  "Explains the outage and keeps the ranges enabled",
  async ({ canvas }) => {
    await expect(
      canvas.getByText("Queue data is unavailable"),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText(
        "Riven can't reach Redis right now. It keeps trying, and the chart fills in once Redis is back.",
      ),
    ).toBeInTheDocument();

    for (const label of ["Completed", "Failed", "Failure rate"]) {
      await expect(canvas.getByText(label).lastChild).toHaveTextContent("—");
    }

    for (const button of canvas.getAllByRole("button")) {
      await expect(button).not.toHaveAttribute("aria-disabled");
    }

    await expect(canvas.getByRole("button", { name: "24h" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
);

export const RetentionShorterThanRange = meta.story({
  args: {
    variant: "queue",
    result: sampleThroughput({ range: "30d", retention: "ONE_WEEK" }),
    range: "7d",
  },
  async play({ canvas, userEvent }) {
    await userEvent.hover(canvas.getByRole("button", { name: "14d" }));
  },
});

RetentionShorterThanRange.test(
  "Disables the ranges the retention doesn't cover",
  async ({ args, canvas, userEvent }) => {
    await expect(
      await screen.findByRole("tooltip", {
        name: "Riven keeps 1 week of job metrics",
      }),
    ).toBeInTheDocument();

    for (const name of ["14d", "30d"]) {
      await expect(canvas.getByRole("button", { name })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }

    await expect(canvas.getByRole("button", { name: "7d" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await userEvent.click(canvas.getByRole("button", { name: "14d" }));

    await expect(mocked(args.onRangeChange)).not.toHaveBeenCalled();
  },
);

export const RecordingSince = meta.story({
  args: {
    result: sampleThroughput({ range: "24h", recordingStartsPart: 0.4 }),
  },
});

RecordingSince.test(
  "Shows the gap and when recording started",
  async ({ args, canvas }) => {
    expect.assert(args.result !== "unavailable");

    const firstRecorded = args.result.slots.find((slot) => slot.recorded);

    expect.assert(firstRecorded);

    await expect(canvas.getByText("Not recorded")).toBeInTheDocument();
    await expect(
      canvas.getByText(
        `Recording since ${formatSlotStart(firstRecorded, "24h", "UTC", "en-GB")} · Riven keeps 2 weeks of job metrics`,
      ),
    ).toBeInTheDocument();
  },
);

RecordingSince.test(
  "Lists only the recorded slots in the table",
  async ({ args, canvas, userEvent }) => {
    expect.assert(args.result !== "unavailable");

    const recorded = args.result.slots.filter((slot) => slot.recorded);

    await expect(recorded.length).toBeLessThan(args.result.slots.length);

    await userEvent.click(canvas.getByRole("button", { name: "Show table" }));

    // The recorded slots and the header row
    await expect(canvas.getAllByRole("row")).toHaveLength(recorded.length + 1);
  },
);

export const RangePending = meta.story({
  args: { range: "7d", isRangePending: true },
});

RangePending.test("Presses the range it's changing to", async ({ canvas }) => {
  await expect(canvas.getByRole("button", { name: "7d" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    canvas.getByRole("region", { name: "Throughput" }),
  ).toHaveAttribute("aria-busy", "true");
});

export const TableView = meta.story({
  async play({ canvas, userEvent }) {
    await userEvent.click(canvas.getByRole("button", { name: "Show table" }));
  },
});

TableView.test(
  "Lists the slots newest first",
  async ({ args, canvas, userEvent }) => {
    expect.assert(args.result !== "unavailable");

    const newest = args.result.slots.at(-1);

    expect.assert(newest);

    const [, firstRow] = canvas.getAllByRole("row");

    await expect(firstRow).toHaveTextContent(
      formatSlotLabel(newest, "24h", "UTC", "en-GB"),
    );
    await expect(canvas.getAllByRole("row")).toHaveLength(
      args.result.slots.length + 1,
    );

    await userEvent.click(canvas.getByRole("button", { name: "Show chart" }));

    await expect(
      canvas.getByRole("group", { name: /^Throughput chart/u }),
    ).toBeInTheDocument();
  },
);

export const KeyboardReading = meta.story({
  async play({ canvas, userEvent }) {
    canvas.getByRole("group", { name: /^Throughput chart/u }).focus();

    await userEvent.keyboard("{End}{ArrowLeft}");
  },
});

KeyboardReading.test(
  "Reads the slot before last",
  async ({ args, canvas, userEvent }) => {
    expect.assert(args.result !== "unavailable");

    const slot = args.result.slots.at(-2);

    expect.assert(slot);

    await expect(canvas.getByRole("status")).toHaveTextContent(readout(slot));

    await userEvent.keyboard("{Escape}");

    await expect(canvas.getByRole("status")).toBeEmptyDOMElement();
  },
);

KeyboardReading.test(
  "Moves with Home and ArrowRight, and stops at both ends",
  async ({ args, canvas, userEvent }) => {
    expect.assert(args.result !== "unavailable");

    const { slots } = args.result;
    const [first, second] = slots;
    const last = slots.at(-1);

    expect.assert(first && second && last);

    const status = canvas.getByRole("status");

    await userEvent.keyboard("{Home}");
    await expect(status).toHaveTextContent(readout(first));

    await userEvent.keyboard("{ArrowLeft}");
    await expect(status).toHaveTextContent(readout(first));

    await userEvent.keyboard("{ArrowRight}");
    await expect(status).toHaveTextContent(readout(second));

    await userEvent.keyboard("{End}{ArrowRight}");
    await expect(status).toHaveTextContent(readout(last));
  },
);

export const ViewerZone = meta.story({
  beforeEach() {
    // The browser's own options, but in Kolkata, so the chart takes UTC+5:30 as the viewer's zone
    const options = new Intl.DateTimeFormat().resolvedOptions();
    const viewerOptions = spyOn(
      Intl.DateTimeFormat.prototype,
      "resolvedOptions",
    ).mockReturnValue({ ...options, timeZone: "Asia/Kolkata" });

    return () => {
      viewerOptions.mockRestore();
    };
  },
  async play({ canvas, userEvent }) {
    await userEvent.click(canvas.getByRole("button", { name: "Show table" }));
  },
});

ViewerZone.test(
  "Shows the times in the viewer's zone",
  async ({ args, canvas }) => {
    expect.assert(args.result !== "unavailable");

    const newest = args.result.slots.at(-1);

    expect.assert(newest);

    const inKolkata = formatSlotLabel(newest, "24h", "Asia/Kolkata", "en-GB");

    await expect(inKolkata).not.toBe(
      formatSlotLabel(newest, "24h", "UTC", "en-GB"),
    );

    const [, firstRow] = canvas.getAllByRole("row");

    await expect(firstRow).toHaveTextContent(inKolkata);
  },
);
