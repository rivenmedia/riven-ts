"use client";

import { Loader2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#components/_ui/alert-dialog.tsx";
import { Button } from "#components/_ui/button.tsx";

import type { MediaItemType } from "#app/_types/__generated__/graphql.ts";
import type { RankedStream } from "./ranked-stream-table.tsx";

export interface ConfirmStreamSelectionProps {
  /**
   * The stream to confirm. The dialog is open while one is set.
   */
  stream: RankedStream | null;
  title: string;
  mediaType: MediaItemType;
  isExecuting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

function describeReplacement(mediaType: MediaItemType) {
  const scope =
    mediaType === "show" || mediaType === "season"
      ? `this ${mediaType} and every episode in it`
      : `this ${mediaType}`;

  return `Riven replaces what it has downloaded for ${scope}, and downloads only this stream. If the stream fails, Riven won't try another one.`;
}

/**
 * Asks the user to confirm downloading the stream they picked, and warns them about what it replaces.
 */
export function ConfirmStreamSelection({
  stream,
  title,
  mediaType,
  isExecuting,
  onConfirm,
  onCancel,
}: ConfirmStreamSelectionProps) {
  const blacklistedOn = stream?.blacklistedOn ?? [];

  return (
    <AlertDialog
      open={stream !== null}
      onOpenChange={(open) => {
        if (!open) {
          onCancel();
        }
      }}
    >
      <AlertDialogContent className="border border-white/10 bg-zinc-950/95 backdrop-blur-2xl">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onConfirm();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              Download this stream for &ldquo;{title}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription className="font-mono text-xs break-all">
              {stream?.rawTitle}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul
            className="
              my-4 list-disc space-y-2 pl-5 text-sm text-muted-foreground
            "
          >
            <li>{describeReplacement(mediaType)}</li>
            {blacklistedOn.length > 0 && (
              <li>
                This stream failed before on{" "}
                {blacklistedOn
                  .map(({ displayName, provider }) =>
                    provider ? `${displayName} (${provider})` : displayName,
                  )
                  .join(", ")}
                . Selecting it lets Riven try it again.
              </li>
            )}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button disabled={isExecuting} type="submit">
              {isExecuting && (
                <Loader2 className="mr-1 inline-block animate-spin" />
              )}
              Download stream
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
