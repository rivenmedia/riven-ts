import { LoaderCircle } from "lucide-react";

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

import type { ConfirmCopy } from "../../_utilities/action-copy.ts";

export interface ConfirmActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  copy: ConfirmCopy;
  /** Called when the reader confirms. The dialog stays open, so the caller closes it. */
  onConfirm: () => void;
  /** The confirmed action is running. The dialog shows a spinner and can't be confirmed or closed. */
  pending?: boolean;
  /** The action can't run right now, e.g. while Riven can't be reached. The dialog can still be cancelled. */
  confirmDisabled?: boolean;
}

/** Asks the reader to confirm an action that can't be undone. */
export function ConfirmActionDialog({
  open,
  onOpenChange,
  copy,
  onConfirm,
  pending = false,
  confirmDisabled = false,
}: ConfirmActionDialogProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        // Escape can't close it while the action runs
        if (!pending) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          <AlertDialogDescription>{copy.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending || confirmDisabled}
            aria-busy={pending || undefined}
            onClick={(event) => {
              // Stays open until the caller closes it, e.g. once the action has finished
              event.preventDefault();
              onConfirm();
            }}
          >
            {pending ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : null}
            {copy.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
