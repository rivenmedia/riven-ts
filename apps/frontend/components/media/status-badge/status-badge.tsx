"use client";

import { cn } from "cn";
import { startCase } from "es-toolkit";

import { Badge } from "#components/_ui/badge.tsx";
import { useLiveContent } from "#components/providers/live-content-provider.tsx";

import type { MediaItemState } from "@repo/util-plugin-sdk/dto/enums/media-item-state.enum";
import type { HTMLAttributes } from "react";

export type StatusBadgeProps = Pick<
  HTMLAttributes<HTMLElement>,
  "className"
> & {
  large?: boolean;
} & (
    | {
        isRequested: boolean;
        state: MediaItemState;
      }
    | {
        isRequested: false;
        state?: never;
      }
  );

/**
 * Badge showing a media item's state, or "Unrequested" if it hasn't been
 * requested.
 */
export function StatusBadge({
  state,
  isRequested,
  large = false,
  className,
}: StatusBadgeProps) {
  const sizeClasses = large ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-xs";
  const label = isRequested ? startCase(state) : "Unrequested";
  const isLiveContent = useLiveContent();

  return (
    <Badge
      aria-label={label}
      asChild={isLiveContent}
      variant="secondary"
      className={cn(
        "inline-flex items-center justify-center backdrop-blur-sm",
        sizeClasses,
        state === "completed" &&
          `
            bg-emerald-600/80 text-emerald-50
            hover:bg-emerald-600/70
          `,
        state === "partially_completed" &&
          `
            bg-teal-600/80 text-teal-50
            hover:bg-teal-600/70
          `,
        state === "scraped" &&
          `
            bg-sky-600/80 text-sky-50
            hover:bg-sky-600/70
          `,
        state === "indexed" &&
          `
            bg-blue-600/80 text-blue-50
            hover:bg-blue-600/70
          `,
        state === "unreleased" &&
          `
            bg-slate-500/80 text-slate-50
            hover:bg-slate-500/70
          `,
        state === "paused" &&
          `
            bg-slate-500/80 text-slate-50
            hover:bg-slate-500/70
          `,
        state === "failed" &&
          `
            bg-red-600/80 text-red-50
            hover:bg-red-600/70
          `,
        !isRequested &&
          `
            bg-slate-500/80 text-slate-50
            hover:bg-slate-500/70
          `,
        className,
      )}
    >
      {isLiveContent ? <output>{label}</output> : label}
    </Badge>
  );
}
