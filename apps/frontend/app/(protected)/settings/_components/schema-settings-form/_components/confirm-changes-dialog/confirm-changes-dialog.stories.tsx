import { expect, fn, waitFor, within } from "storybook/test";

import { preview } from "#.storybook/preview.tsx";

import { ConfirmChangesDialog } from "./confirm-changes-dialog.tsx";

const retentionConfirmation = {
  name: "queues.metricsRetention",
  title: "Delete older job metrics?",
  description:
    "Lowering job metrics retention from 2 weeks to 1 week deletes metrics older than 1 week once Riven restarts and the next job finishes. The throughput charts lose that history. You can't undo this.",
  confirmLabel: "Lower retention",
};

const meta = preview.meta({
  title: "Settings / ConfirmChangesDialog",
  component: ConfirmChangesDialog,
  args: {
    confirmations: [retentionConfirmation],
    open: true,
    onConfirm: fn(),
    onCancel: fn(),
  },
});

/** One marked change, shown with its own copy. */
export const OneChange = meta.story();

OneChange.test(
  "Confirms with the change's label",
  async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("alertdialog", {
      name: "Delete older job metrics?",
    });

    await expect(dialog).toHaveAccessibleDescription(
      retentionConfirmation.description,
    );

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Lower retention" }),
    );

    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
    await expect(args.onCancel).not.toHaveBeenCalled();
  },
);

OneChange.test(
  "Cancels without confirming",
  async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(await body.findByRole("button", { name: "Cancel" }));

    await expect(args.onCancel).toHaveBeenCalledTimes(1);
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
);

OneChange.test(
  "Cancels when dismissed",
  async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);

    await body.findByRole("alertdialog");
    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(args.onCancel).toHaveBeenCalledTimes(1));
  },
);

/** Several marked changes, each under its own heading. */
export const SeveralChanges = meta.story({
  args: {
    confirmations: [
      retentionConfirmation,
      {
        name: "queues.completedJobsKept",
        title: "Delete older completed jobs?",
        description:
          "Lowering the completed jobs kept from 1000 to 100 deletes the oldest completed jobs. You can't undo this.",
        confirmLabel: "Lower limit",
      },
    ],
  },
});

SeveralChanges.test(
  "Lists every change under one title",
  async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("alertdialog", {
      name: "Save these changes?",
    });

    await waitFor(() =>
      expect(
        within(dialog).getByRole("heading", {
          level: 3,
          name: "Delete older job metrics?",
        }),
      ).toBeVisible(),
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole("heading", {
          level: 3,
          name: "Delete older completed jobs?",
        }),
      ).toBeVisible(),
    );

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await expect(args.onConfirm).toHaveBeenCalledTimes(1);
  },
);
