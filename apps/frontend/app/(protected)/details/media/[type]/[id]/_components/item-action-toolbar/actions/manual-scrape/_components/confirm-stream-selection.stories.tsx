import { expect, fn, within } from "storybook/test";

import preview from "#.storybook/preview.tsx";

import { rankedStreams, seasonPackStream } from "../manual-scrape.fixtures.ts";
import { ConfirmStreamSelection } from "./confirm-stream-selection.tsx";

const meta = preview.meta({
  title: "Pages / SingleMediaItem / Components / ConfirmStreamSelection",
  component: ConfirmStreamSelection,
  args: {
    stream: rankedStreams[0],
    title: "Inception",
    mediaType: "movie",
    isExecuting: false,
    onConfirm: fn(),
    onCancel: fn(),
  },
});

export const Default = meta.story();

Default.test(
  "Warns that the stream replaces the current download",
  async ({ canvasElement }) => {
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole("alertdialog", {
        name: "Download this stream for “Inception”?",
      }),
    );

    await expect(
      dialog.getByText(
        "Riven replaces what it has downloaded for this movie, and downloads only this stream. If the stream fails, Riven won't try another one.",
      ),
    ).toBeInTheDocument();
    await expect(dialog.queryByText(/failed before/iu)).not.toBeInTheDocument();
  },
);

Default.test(
  "Confirms the stream",
  async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await body.findByRole("button", { name: "Download stream" }),
    );

    await expect(args.onConfirm).toHaveBeenCalledOnce();
    await expect(args.onCancel).not.toHaveBeenCalled();
  },
);

Default.test(
  "Cancels the selection",
  async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(await body.findByRole("button", { name: "Cancel" }));

    await expect(args.onCancel).toHaveBeenCalledOnce();
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
);

export const BlacklistedStream = meta.story({
  args: { stream: rankedStreams[2] },
});

BlacklistedStream.test(
  "Warns that the stream failed before",
  async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    await expect(
      await body.findByText(
        "This stream failed before on StremThru (realdebrid). Selecting it lets Riven try it again.",
      ),
    ).toBeInTheDocument();
  },
);

export const SeasonPack = meta.story({
  args: {
    stream: seasonPackStream,
    title: "Breaking Bad - Season 1",
    mediaType: "season",
  },
});

SeasonPack.test(
  "Warns that every episode in the season is replaced",
  async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    await expect(
      await body.findByText(/this season and every episode in it/iu),
    ).toBeInTheDocument();
  },
);

export const Downloading = meta.story({
  args: { isExecuting: true },
});

Downloading.test(
  "Disables the button while the stream is selected",
  async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    await expect(
      await body.findByRole("button", { name: "Download stream" }),
    ).toBeDisabled();
  },
);
