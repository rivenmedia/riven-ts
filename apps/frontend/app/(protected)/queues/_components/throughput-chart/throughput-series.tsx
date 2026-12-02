import { cn } from "cn";

/** The chart's two series, with the same meaning as the job state dots (D40). */
export const seriesConfig = {
  completed: { label: "Completed", color: "#10b981" },
  failed: { label: "Failed", color: "#ef4444" },
} as const;

type Series = keyof typeof seriesConfig;

/**
 * The `--color-<series>` variables that `ChartContainer` sets inside each panel, for the HTML around the panels: the
 * totals, titles, tooltip and active dot.
 */
export const seriesColourVariables = {
  "--color-completed": seriesConfig.completed.color,
  "--color-failed": seriesConfig.failed.color,
} as React.CSSProperties;

const swatchColours = {
  completed: "bg-(--color-completed)",
  failed: "bg-(--color-failed)",
} as const satisfies Record<Series, string>;

/** A small square in a series' colour. Decorative: pair it with the series' name. */
export function SeriesSwatch({ series }: { series: Series }) {
  return (
    <span
      aria-hidden="true"
      className={cn("size-2 shrink-0 rounded-xs", swatchColours[series])}
    />
  );
}
