import type { HTMLAttributes } from "react";

export interface LogTabButtonProps extends HTMLAttributes<HTMLButtonElement> {
  name: string;
}

/** Tab button for switching between log views (e.g. live vs historical). */
export function LogTabButton({ name, onClick, ...props }: LogTabButtonProps) {
  return (
    <button
      {...props}
      className="
        rounded-xs px-3 py-1.5 text-sm font-medium transition-colors
        hover:not-aria-selected:bg-muted/50
        aria-selected:bg-primary/10 aria-selected:text-primary
      "
      type="button"
    >
      {name}
    </button>
  );
}
