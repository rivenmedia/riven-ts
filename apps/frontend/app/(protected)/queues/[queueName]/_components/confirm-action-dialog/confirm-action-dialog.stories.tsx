import { expect, fn, waitFor, within } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { removeConfirmCopy } from "../../_utilities/action-copy.ts";
import { ConfirmActionDialog } from "./confirm-action-dialog.tsx";

const meta = preview.meta({
  title: "Pages / Queues / Components / ConfirmActionDialog",
  component: ConfirmActionDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    onConfirm: fn(),
    copy: removeConfirmCopy(["49012", "48702"], "Process media item"),
  },
});

export const Default = meta.story();

Default.test(
  "Confirms with the action's label",
  async ({ canvasElement, userEvent, args }) => {
    const body = within(canvasElement.ownerDocument.body);

    await waitFor(async () => {
      await expect(
        body.getByRole("alertdialog", { name: "Remove 2 jobs?" }),
      ).toBeVisible();
    });
    await expect(
      body.getByText(
        /^This deletes #49012 and #48702 and their child jobs from Process media item/u,
      ),
    ).toBeVisible();

    await userEvent.click(body.getByRole("button", { name: "Remove 2 jobs" }));

    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
  },
);

Default.test(
  "Cancels without confirming",
  async ({ canvasElement, userEvent, args }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(await body.findByRole("button", { name: "Cancel" }));

    await expect(args.onConfirm).not.toHaveBeenCalled();
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
);

Default.test(
  "Stays open when confirmed, for the page to close",
  async ({ canvasElement, userEvent, args }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(
      await body.findByRole("button", { name: "Remove 2 jobs" }),
    );

    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
    await expect(args.onOpenChange).not.toHaveBeenCalled();
  },
);

export const Pending = meta.story({ args: { pending: true } });

Pending.test(
  "Shows a spinner and can't be confirmed or cancelled",
  async ({ canvasElement, userEvent, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const confirm = await body.findByRole("button", { name: "Remove 2 jobs" });

    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    await expect(body.getByRole("button", { name: "Cancel" })).toBeDisabled();

    await userEvent.keyboard("{Escape}");

    await expect(args.onOpenChange).not.toHaveBeenCalled();
    await waitFor(async () => {
      await expect(body.getByRole("alertdialog")).toBeVisible();
    });
  },
);

export const ConfirmDisabled = meta.story({ args: { confirmDisabled: true } });

ConfirmDisabled.test(
  "Can be cancelled but not confirmed",
  async ({ canvasElement, userEvent, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const confirm = await body.findByRole("button", { name: "Remove 2 jobs" });

    await expect(confirm).toBeDisabled();
    await expect(confirm).not.toHaveAttribute("aria-busy");

    await userEvent.click(body.getByRole("button", { name: "Cancel" }));

    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
);
