"use client";

import { Link2, RotateCcw, Trash } from "lucide-react";
import { useState } from "react";

import { Button } from "#components/_ui/button.tsx";

import { ConfirmActionDialog } from "../../../../_components/confirm-action-dialog/confirm-action-dialog.tsx";
import { removeConfirmCopy } from "../../../../_utilities/action-copy.ts";

export interface JobHeaderActionsProps {
  jobId: string;
  queueLabel: string;
  canRetry: boolean;
  canRemove: boolean;
  /** Whether the reader may change jobs. Copy link needs no permission. */
  canManage: boolean;
  disabled: boolean;
  /** Settles once Riven has answered. Retry does nothing again until then. */
  onRetry: () => Promise<unknown>;
  /** Settles once Riven has answered. The confirmation stays open, pending, until then. */
  onRemove: () => Promise<unknown>;
  onCopyLink: () => void;
}

/** Retry, Remove (after confirming) and Copy link for one job. */
export function JobHeaderActions({
  jobId,
  queueLabel,
  canRetry,
  canRemove,
  canManage,
  disabled,
  onRetry,
  onRemove,
  onCopyLink,
}: JobHeaderActionsProps) {
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"retry" | "remove" | null>(
    null,
  );
  const isMutationDisabled = disabled || !canManage;

  const handleRetry = async () => {
    // Ignored rather than disabled, so focus stays on the button
    if (pendingAction) {
      return;
    }

    setPendingAction("retry");

    try {
      await onRetry();
    } finally {
      // Only its own, so a Remove that started meanwhile stays pending
      setPendingAction((current) => (current === "retry" ? null : current));
    }
  };

  const handleRemove = async () => {
    // One action at a time: the confirmation shows pending until a Retry settles
    if (pendingAction) {
      return;
    }

    setPendingAction("remove");

    try {
      await onRemove();
    } finally {
      setPendingAction((current) => (current === "remove" ? null : current));
      setIsRemoveOpen(false);
    }
  };

  return (
    <>
      {canRetry ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isMutationDisabled}
          onClick={() => {
            void handleRetry();
          }}
        >
          <RotateCcw aria-hidden="true" />
          Retry
        </Button>
      ) : null}
      {canRemove ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isMutationDisabled}
          onClick={() => {
            setIsRemoveOpen(true);
          }}
        >
          <Trash aria-hidden="true" />
          Remove
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={onCopyLink}
      >
        <Link2 aria-hidden="true" />
        Copy link
      </Button>
      {/* Mounted even once Remove stops applying, so an open confirmation stays open (D30) */}
      <ConfirmActionDialog
        open={isRemoveOpen}
        onOpenChange={setIsRemoveOpen}
        copy={removeConfirmCopy([jobId], queueLabel)}
        pending={pendingAction !== null}
        confirmDisabled={isMutationDisabled}
        onConfirm={() => {
          void handleRemove();
        }}
      />
    </>
  );
}
