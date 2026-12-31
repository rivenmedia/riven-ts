import { expect, fn } from "storybook/test";

import preview from "#.storybook/preview.tsx";

import {
  rankedStreams,
  scraperNames,
  seasonPackStream,
} from "../manual-scrape.fixtures.ts";
import { RankedStreamTable } from "./ranked-stream-table.tsx";

const meta = preview.meta({
  title: "Pages / SingleMediaItem / Components / RankedStreamTable",
  component: RankedStreamTable,
  args: {
    rows: rankedStreams.map((stream, index) => ({
      position: index + 1,
      stream,
    })),
    scraperNames,
    onSelect: fn(),
  },
});

export const Default = meta.story();

Default.test(
  "Lists the streams in the order Riven would try them",
  async ({ canvas }) => {
    const rows = await canvas.findAllByRole("row");

    // The header row comes first
    await expect(rows.slice(1).map((row) => row.textContent)).toStrictEqual([
      expect.stringMatching(/^#1Inception\.2010\.2160p/u),
      expect.stringMatching(/^#2Inception\.2010\.1080p/u),
      expect.stringMatching(/^#3Inception \(2010\) 1080p WEB-DL/u),
    ]);
  },
);

Default.test(
  "Shows what each stream contains, where it's cached and where it was found",
  async ({ canvas }) => {
    await expect(
      await canvas.findByText("Found by Torrentio, Comet"),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Active")).toBeInTheDocument();
    await expect(
      canvas.getByText("Blacklisted on StremThru (realdebrid)"),
    ).toBeInTheDocument();
    await expect(
      canvas.getAllByText("Cached on StremThru (torbox)"),
    ).toHaveLength(2);
    await expect(canvas.getAllByText("REMUX")).not.toHaveLength(0);
  },
);

Default.test(
  "Selects a stream from its Use button",
  async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Use stream #3" }),
    );

    await expect(args.onSelect).toHaveBeenCalledWith(rankedStreams[2]);
  },
);

export const SeasonPack = meta.story({
  args: {
    rows: [{ position: 1, stream: seasonPackStream }],
  },
});

SeasonPack.test("Shows the seasons a stream contains", async ({ canvas }) => {
  await expect(await canvas.findByText("Season 1")).toBeInTheDocument();
  await expect(canvas.getByText("10bit")).toBeInTheDocument();
});
