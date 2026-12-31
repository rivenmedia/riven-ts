import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { expect, mocked, waitFor, within } from "storybook/test";

import preview from "#.storybook/preview.tsx";

import { manualScrape } from "./_actions/manual-scrape.action.ts";
import { selectStream } from "./_actions/select-stream.action.ts";
import { ManualScrapeAction } from "./manual-scrape-action.tsx";
import {
  manualScrapeResult,
  rankedStreams,
  uncachedRankedStreams,
} from "./manual-scrape.fixtures.ts";

const getBody = (canvasElement: HTMLElement) =>
  within(canvasElement.ownerDocument.body);

const getDialog = async (canvasElement: HTMLElement) => {
  const dialog = await getBody(canvasElement).findByRole("dialog", {
    name: "Manual scrape: Inception",
  });

  // The dialog fades in, so its content isn't visible straight away
  await waitFor(async () => {
    await expect(dialog).toBeVisible();
  });

  return within(dialog);
};

const expectToast = async (canvasElement: HTMLElement, text: string) => {
  const toasts = within(
    getBody(canvasElement).getByRole("region", { name: /notifications/iu }),
  );

  await waitFor(async () => {
    await expect(toasts.getByText(text)).toBeVisible();
  });
};

const meta = preview.meta({
  title: "Pages / SingleMediaItem / Components / ManualScrapeAction",
  component: ManualScrapeAction,
  args: {
    mediaItemId: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    title: "Inception",
    mediaType: "movie",
  },
  beforeEach() {
    mocked(manualScrape).mockResolvedValue({
      data: { status: "scraped", result: manualScrapeResult },
    });
    mocked(selectStream).mockResolvedValue({ data: { status: "selected" } });
  },
  async play({ canvas, userEvent }) {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Manual scrape" }),
    );
  },
});

export const Default = meta.story();

Default.test(
  "Scrapes the item when the dialog opens, and lists the ranked streams",
  async ({ args, canvasElement }) => {
    const dialog = await getDialog(canvasElement);

    await expect(await dialog.findByText("3 ranked streams")).toBeVisible();
    await expect(mocked(manualScrape).mock.calls[0]?.[0]).toBe(
      args.mediaItemId,
    );

    const scrapers = within(dialog.getByRole("list", { name: "Scrapers" }));

    await expect(scrapers.getByText("Torrentio: 87 found")).toBeVisible();
    await expect(
      scrapers.getByText("StremThru failed: Request timed out"),
    ).toBeVisible();
  },
);

Default.test(
  "Shows only the cached streams at first, and every stream on request",
  async ({ canvasElement, userEvent }) => {
    const dialog = await getDialog(canvasElement);

    await expect(await dialog.findByText("2 cached")).toBeVisible();

    const cachedOnly = dialog.getByRole("switch", { name: "Cached only" });

    await expect(cachedOnly).toBeChecked();
    await expect(
      dialog.getByRole("button", { name: "Use stream #2" }),
    ).toBeVisible();
    await expect(
      dialog.queryByRole("button", { name: "Use stream #3" }),
    ).not.toBeInTheDocument();

    await userEvent.click(cachedOnly);

    await expect(
      dialog.getByRole("button", { name: "Use stream #3" }),
    ).toBeVisible();
  },
);

Default.test(
  "Filters the streams by title, keeping their order",
  async ({ canvasElement, userEvent }) => {
    const dialog = await getDialog(canvasElement);

    await dialog.findByText("3 ranked streams");

    await userEvent.type(
      dialog.getByRole("textbox", { name: "Search streams" }),
      "x264",
    );

    await expect(
      dialog.getByRole("button", { name: "Use stream #2" }),
    ).toBeVisible();
    await expect(
      dialog.queryByRole("button", { name: "Use stream #1" }),
    ).not.toBeInTheDocument();
  },
);

Default.test(
  "Says when no stream matches the search",
  async ({ canvasElement, userEvent }) => {
    const dialog = await getDialog(canvasElement);

    await dialog.findByText("3 ranked streams");

    await userEvent.type(
      dialog.getByRole("textbox", { name: "Search streams" }),
      "dune",
    );

    await expect(
      dialog.getByText("No cached streams match “dune”"),
    ).toBeVisible();
  },
);

Default.test(
  "Downloads the selected stream after it's confirmed",
  async ({ args, canvasElement, userEvent }) => {
    const body = getBody(canvasElement);
    const dialog = await getDialog(canvasElement);

    await userEvent.click(
      await dialog.findByRole("button", { name: "Use stream #2" }),
    );
    await userEvent.click(
      await body.findByRole("button", { name: "Download stream" }),
    );

    await expect(mocked(selectStream)).toHaveBeenCalledWith(args.mediaItemId, {
      infoHash: rankedStreams[1].infoHash,
    });
    await expectToast(
      canvasElement,
      "Downloading the selected stream for “Inception”",
    );
    await waitFor(async () => {
      await expect(body.queryByRole("dialog")).not.toBeInTheDocument();
    });
    await expect(getRouter().refresh).toHaveBeenCalled();
  },
);

Default.test("Scrapes the item again", async ({ canvasElement, userEvent }) => {
  const dialog = await getDialog(canvasElement);

  await userEvent.click(
    await dialog.findByRole("button", { name: "Scrape again" }),
  );

  await waitFor(async () => {
    await expect(mocked(manualScrape)).toHaveBeenCalledTimes(2);
  });
});

export const AllStreamsByDefault = meta.story({
  beforeEach() {
    mocked(manualScrape).mockResolvedValue({
      data: {
        status: "scraped",
        result: { ...manualScrapeResult, showCachedOnlyByDefault: false },
      },
    });
  },
});

AllStreamsByDefault.test(
  "Shows every ranked stream at first when Riven's settings say so",
  async ({ canvasElement }) => {
    const dialog = await getDialog(canvasElement);

    await expect(
      await dialog.findByRole("switch", { name: "Cached only" }),
    ).not.toBeChecked();
    await expect(
      dialog.getByRole("button", { name: "Use stream #3" }),
    ).toBeVisible();
  },
);

export const NoCachedStreams = meta.story({
  beforeEach() {
    mocked(manualScrape).mockResolvedValue({
      data: {
        status: "scraped",
        result: {
          ...manualScrapeResult,
          streams: uncachedRankedStreams,
        },
      },
    });
  },
});

NoCachedStreams.test(
  "Says that none of the streams is cached, and shows them all on request",
  async ({ canvasElement, userEvent }) => {
    const dialog = await getDialog(canvasElement);

    await expect(
      await dialog.findByText("None of the ranked streams is cached"),
    ).toBeVisible();

    await userEvent.click(
      dialog.getByRole("button", { name: "Show all streams" }),
    );

    await expect(
      dialog.getByRole("switch", { name: "Cached only" }),
    ).not.toBeChecked();
    await expect(
      dialog.getByRole("button", { name: "Use stream #1" }),
    ).toBeVisible();
  },
);

export const CacheNotChecked = meta.story({
  beforeEach() {
    mocked(manualScrape).mockResolvedValue({
      data: {
        status: "scraped",
        result: {
          ...manualScrapeResult,
          isCacheChecked: false,
          streams: uncachedRankedStreams,
        },
      },
    });
  },
});

CacheNotChecked.test(
  "Shows every stream, and says the cache couldn't be checked",
  async ({ canvasElement }) => {
    const dialog = await getDialog(canvasElement);

    await expect(
      await dialog.findByText("Couldn't check which are cached"),
    ).toBeVisible();
    await expect(
      dialog.queryByRole("switch", { name: "Cached only" }),
    ).not.toBeInTheDocument();
    await expect(
      dialog.getByRole("button", { name: "Use stream #3" }),
    ).toBeVisible();
  },
);

export const Scraping = meta.story({
  beforeEach() {
    mocked(manualScrape).mockReturnValue(
      new Promise(() => {
        /* never settles */
      }),
    );
  },
});

Scraping.test(
  "Shows that the item is being scraped",
  async ({ canvasElement }) => {
    const dialog = await getDialog(canvasElement);

    const status = await dialog.findByRole("status", { name: "Scraping" });

    // The dialog fades in, so the status isn't visible straight away
    await waitFor(async () => {
      await expect(status).toBeVisible();
    });
  },
);

export const NoRankedStreams = meta.story({
  beforeEach() {
    mocked(manualScrape).mockResolvedValue({
      data: {
        status: "scraped",
        result: { ...manualScrapeResult, streams: [] },
      },
    });
  },
});

NoRankedStreams.test(
  "Says that no stream passed ranking",
  async ({ canvasElement }) => {
    const dialog = await getDialog(canvasElement);

    await expect(
      await dialog.findByText("No streams passed ranking"),
    ).toBeVisible();
  },
);

export const ScrapeTimedOut = meta.story({
  beforeEach() {
    mocked(manualScrape).mockResolvedValue({
      data: {
        status: "failed",
        message:
          "Scraping Inception (2010) took longer than 1 minute. Try again in a moment.",
      },
    });
  },
});

ScrapeTimedOut.test(
  "Shows Riven's message and scrapes again on request",
  async ({ canvasElement, userEvent }) => {
    const dialog = await getDialog(canvasElement);

    await expect(
      await dialog.findByText(
        "Scraping Inception (2010) took longer than 1 minute. Try again in a moment.",
      ),
    ).toBeVisible();

    await userEvent.click(dialog.getByRole("button", { name: "Scrape again" }));

    await waitFor(async () => {
      await expect(mocked(manualScrape)).toHaveBeenCalledTimes(2);
    });
  },
);

export const ScrapeErrored = meta.story({
  beforeEach() {
    mocked(manualScrape).mockResolvedValue({
      serverError: "Something went wrong while executing the operation.",
    });
  },
});

ScrapeErrored.test(
  "Shows that the scrape went wrong",
  async ({ canvasElement }) => {
    const dialog = await getDialog(canvasElement);

    const message = await dialog.findByText(
      "Something went wrong while scraping. Riven's logs have the details.",
    );

    // The dialog fades in, so the message isn't visible straight away
    await waitFor(async () => {
      await expect(message).toBeVisible();
    });
  },
);

export const SelectionPending = meta.story({
  beforeEach() {
    mocked(selectStream).mockReturnValue(
      new Promise(() => {
        /* never settles */
      }),
    );
  },
  async play({ canvas, canvasElement, userEvent }) {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Manual scrape" }),
    );

    const dialog = await getDialog(canvasElement);

    await userEvent.click(
      await dialog.findByRole("button", { name: "Use stream #1" }),
    );
    await userEvent.click(
      await getBody(canvasElement).findByRole("button", {
        name: "Download stream",
      }),
    );
  },
});

SelectionPending.test(
  "Disables the button while the stream is selected",
  async ({ canvasElement }) => {
    await expect(
      await getBody(canvasElement).findByRole("button", {
        name: "Download stream",
      }),
    ).toBeDisabled();
  },
);

export const SelectionExpired = meta.story({
  beforeEach() {
    mocked(selectStream).mockResolvedValue({
      data: {
        status: "failed",
        message:
          "Stream 3f8f219568b8b229581dddd7bc5a5e889e906a9b isn't in the latest manual scrape of Inception (2010). The results may have expired, so scrape again.",
      },
    });
  },
});

SelectionExpired.test(
  "Shows Riven's message and keeps the streams open",
  async ({ canvasElement, userEvent }) => {
    const body = getBody(canvasElement);
    const dialog = await getDialog(canvasElement);

    await userEvent.click(
      await dialog.findByRole("button", { name: "Use stream #1" }),
    );
    await userEvent.click(
      await body.findByRole("button", { name: "Download stream" }),
    );

    await expectToast(
      canvasElement,
      "Stream 3f8f219568b8b229581dddd7bc5a5e889e906a9b isn't in the latest manual scrape of Inception (2010). The results may have expired, so scrape again.",
    );
    await waitFor(async () => {
      await expect(body.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    await expect(
      body.getByRole("dialog", { name: "Manual scrape: Inception" }),
    ).toBeVisible();
  },
);

export const SelectionUnavailable = meta.story({
  beforeEach() {
    mocked(selectStream).mockResolvedValue({
      data: {
        status: "failed",
        message:
          "None of your downloaders has the selected stream cached, so Riven can't download it. Pick a cached stream instead.",
      },
    });
  },
});

SelectionUnavailable.test(
  "Shows why the stream can't be downloaded and keeps the streams open",
  async ({ canvasElement, userEvent }) => {
    const body = getBody(canvasElement);
    const dialog = await getDialog(canvasElement);

    await userEvent.click(
      await dialog.findByRole("button", { name: "Use stream #1" }),
    );
    await userEvent.click(
      await body.findByRole("button", { name: "Download stream" }),
    );

    await expectToast(
      canvasElement,
      "None of your downloaders has the selected stream cached, so Riven can't download it. Pick a cached stream instead.",
    );
    await waitFor(async () => {
      await expect(body.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    await expect(
      body.getByRole("dialog", { name: "Manual scrape: Inception" }),
    ).toBeVisible();
  },
);
