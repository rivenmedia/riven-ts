import { cn } from "cn";

import { fly } from "#components/_animations/fly.ts";

import type { HTMLAttributes } from "react";

/** Standard padded content container for a page's body. */
export function PageShell({
  className,
  children,
  ...restProps
}: HTMLAttributes<HTMLElement>) {
  return (
    <div
      className={cn(
        `
          mt-4 flex flex-col gap-6 overflow-y-scroll p-4 pb-24 duration-600
          md:mt-14 md:gap-8 md:p-8 md:px-16
        `,
        fly,
        className,
      )}
      {...restProps}
    >
      {children}
    </div>
  );
}
