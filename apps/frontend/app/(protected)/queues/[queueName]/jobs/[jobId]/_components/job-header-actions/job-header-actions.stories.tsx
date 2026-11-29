import { expect, fn, mocked, waitFor, within } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { JobHeaderActions } from "./job-header-actions.tsx";

const meta = preview.meta({
  title: "Pages / Queues / Components / JobHeaderActions",
  component: JobHeaderActions,
  args: {
    jobId: "49012",
    queueLabel: "Process media item",
    canRetry: true,
    canRemove: true,
    canManage: true,
    disabled: false,
    onRetry: fn(async () => Promise.resolve()),
    onRemove: fn(async () => Promise.resolve()),
    onCopyLink: fn(),
  },
});

export const Default = meta.story();

Default.test("Retries without asking", async ({ canvas, userEvent, args }) => {
  await userEvent.click(canvas.getByRole("button", { name: "Retry" }));

  await expect(args.onRetry).toHaveBeenCalledTimes(1);
});

Default.test(
  "Removes only after confirming",
  async ({ canvas, canvasElement, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    const dialog = await within(canvasElement.ownerDocument.body).findByRole(
      "alertdialog",
      { name: "Remove 1 job?" },
    );

    await expect(args.onRemove).not.toHaveBeenCalled();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove 1 job" }),
    );

    await expect(args.onRemove).toHaveBeenCalledTimes(1);
    await waitFor(async () => {
      await expect(dialog).not.toBeInTheDocument();
    });
  },
);

Default.test(
  "Holds the confirmation open while removing",
  async ({ canvas, canvasElement, userEvent, args }) => {
    mocked(args.onRemove).mockReturnValue(
      new Promise(() => {
        /* never settles */
      }),
    );

    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    const dialog = await within(canvasElement.ownerDocument.body).findByRole(
      "alertdialog",
      { name: "Remove 1 job?" },
    );
    const confirm = within(dialog).getByRole("button", {
      name: "Remove 1 job",
    });

    await userEvent.click(confirm);

    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    await expect(dialog).toBeVisible();
  },
);

Default.test(
  "Retries once while Riven answers",
  async ({ canvas, userEvent, args }) => {
    mocked(args.onRetry).mockReturnValue(
      new Promise(() => {
        /* never settles */
      }),
    );

    const retry = canvas.getByRole("button", { name: "Retry" });

    await userEvent.click(retry);
    await userEvent.click(retry);

    await expect(args.onRetry).toHaveBeenCalledTimes(1);
    await expect(retry).toHaveFocus();
  },
);

Default.test(
  "Holds Remove until a Retry in flight settles, then keeps it pending",
  async ({ canvas, canvasElement, userEvent, args }) => {
    const retry = Promise.withResolvers<undefined>();

    mocked(args.onRetry).mockReturnValue(retry.promise);
    mocked(args.onRemove).mockReturnValue(
      new Promise(() => {
        /* never settles */
      }),
    );

    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));

    const dialog = await within(canvasElement.ownerDocument.body).findByRole(
      "alertdialog",
      { name: "Remove 1 job?" },
    );
    const confirm = within(dialog).getByRole("button", {
      name: "Remove 1 job",
    });

    // Retry is still running, so Remove can't start yet
    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute("aria-busy", "true");

    retry.resolve(undefined);

    await waitFor(async () => {
      await expect(confirm).toBeEnabled();
    });

    await userEvent.click(confirm);

    await expect(args.onRemove).toHaveBeenCalledTimes(1);
    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
  },
);

export const CopyOnly = meta.story({
  args: { canRetry: false, canRemove: false },
});

CopyOnly.test("Offers only Copy link", async ({ canvas }) => {
  await expect(canvas.getByRole("button", { name: "Copy link" })).toBeEnabled();
  await expect(canvas.queryByRole("button", { name: "Retry" })).toBeNull();
  await expect(canvas.queryByRole("button", { name: "Remove" })).toBeNull();
});

export const ReadOnly = meta.story({ args: { canManage: false } });

ReadOnly.test(
  "Turns Retry and Remove off but keeps Copy link",
  async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Retry" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Remove" })).toBeDisabled();
    await expect(
      canvas.getByRole("button", { name: "Copy link" }),
    ).toBeEnabled();
  },
);

export const Disabled = meta.story({ args: { disabled: true } });

Disabled.test("Turns every action off", async ({ canvas }) => {
  for (const name of ["Retry", "Remove", "Copy link"]) {
    await expect(canvas.getByRole("button", { name })).toBeDisabled();
  }
});
