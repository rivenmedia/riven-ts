"use client";

import { cn } from "cn";
import { catchError } from "next/error";

import { Button } from "#components/_ui/button.tsx";

import type { HTMLAttributes } from "react";

export interface ErrorFallbackProps extends Pick<
  HTMLAttributes<HTMLDivElement>,
  "className"
> {
  message: string;
}

/**
 * Error-boundary fallback that shows a message and a Retry button that resets
 * the boundary.
 */
export const ErrorFallback = catchError<ErrorFallbackProps>(
  ({ className, message }, { retry }) => (
    <div
      className={cn(
        `
          flex w-full flex-col items-center justify-center gap-4 rounded-2xl
          bg-muted p-8
        `,
        className,
      )}
    >
      <p>{message}</p>
      <Button onClick={retry} type="button">
        Retry
      </Button>
    </div>
  ),
);
