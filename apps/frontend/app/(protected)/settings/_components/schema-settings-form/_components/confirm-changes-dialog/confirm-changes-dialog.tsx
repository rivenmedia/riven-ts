import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#components/_ui/alert-dialog.tsx";

import type { Confirmation } from "../../_utilities/find-confirmations.ts";

export interface ConfirmChangesDialogProps {
  /** The marked changes the save makes. */
  confirmations: readonly Confirmation[];
  open: boolean;
  /** Called when the user confirms, so the save goes ahead. */
  onConfirm: () => void;
  /** Called when the user cancels, so nothing is saved. */
  onCancel: () => void;
}

/**
 * Asks the user to confirm a save that makes marked changes. One change shows
 * its own copy, and several are listed under one title.
 */
export function ConfirmChangesDialog({
  confirmations,
  open,
  onConfirm,
  onCancel,
}: ConfirmChangesDialogProps) {
  const [onlyConfirmation] = confirmations;
  const single = confirmations.length === 1 ? onlyConfirmation : undefined;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onCancel();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {single ? single.title : "Save these changes?"}
          </AlertDialogTitle>
          {single ? (
            <AlertDialogDescription>
              {single.description}
            </AlertDialogDescription>
          ) : (
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                {confirmations.map(({ name, title, description }) => (
                  <section key={name} className="space-y-1">
                    <h3 className="font-medium text-foreground">{title}</h3>
                    <p>{description}</p>
                  </section>
                ))}
              </div>
            </AlertDialogDescription>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={(event) => {
              // The caller closes it, so closing doesn't also cancel
              event.preventDefault();
              onConfirm();
            }}
          >
            {single ? single.confirmLabel : "Save changes"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
