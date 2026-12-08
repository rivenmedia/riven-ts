"use client";

import { cn } from "cn";
import { Suspense, use, useId, useState } from "react";
import { browser } from "react-dom";

import { Button } from "#components/_ui/button.tsx";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "#components/_ui/tooltip.tsx";

import { formatCount } from "../../_utilities/format.ts";
import { formatSlotStart } from "../../_utilities/throughput-axis.ts";
import {
  RANGE_COPY,
  RETENTION_LABELS,
  THROUGHPUT_RANGES,
} from "../../_utilities/throughput-ranges.ts";
import { ThroughputPlot, plotHeight } from "./throughput-plot.tsx";
import { SeriesSwatch, seriesColourVariables } from "./throughput-series.tsx";
import { ThroughputTable } from "./throughput-table.tsx";

import type {
  MetricsRetention,
  Throughput,
  ThroughputRange,
  ThroughputResult,
} from "../../_types/job-queue.ts";
import type { ReactNode } from "react";

export interface ThroughputChartProps {
  variant: "overview" | "queue";
  result: ThroughputResult;
  /** The range to show while `result` is unavailable, and the one that is highlighted while a change is pending. */
  range: ThroughputRange;
  onRangeChange: (range: ThroughputRange) => void;
  isRangePending?: boolean;
  locale: string;
}

const NO_VALUE = "—";

type ChartState = "unavailable" | "nothing-recorded" | "nothing-finished";

function stateOf(result: ThroughputResult): ChartState | "data" {
  if (result === "unavailable") {
    return "unavailable";
  }

  if (result.recordingSince === null) {
    return "nothing-recorded";
  }

  return result.slots.some((slot) => slot.completed > 0 || slot.failed > 0)
    ? "data"
    : "nothing-finished";
}

const stateCopy = (state: ChartState, range: ThroughputRange) =>
  ({
    unavailable: {
      title: "Queue data is unavailable",
      body: "Riven can't reach Redis right now. It keeps trying, and the chart fills in once Redis is back.",
    },
    "nothing-recorded": {
      title: "Nothing recorded yet",
      body: "Riven starts recording throughput when the next job finishes.",
    },
    "nothing-finished": {
      title: `No jobs finished in ${RANGE_COPY[range].span}.`,
      body: "Completed and failed jobs show here as they finish.",
    },
  })[state];

function totalsOf(result: ThroughputResult, locale: string) {
  if (result === "unavailable") {
    return { completed: NO_VALUE, failed: NO_VALUE, failureRate: NO_VALUE };
  }

  const completed = result.slots.reduce((sum, slot) => sum + slot.completed, 0);
  const failed = result.slots.reduce((sum, slot) => sum + slot.failed, 0);
  const finished = completed + failed;

  return {
    completed: formatCount(completed, locale),
    failed: formatCount(failed, locale),
    failureRate:
      finished === 0
        ? NO_VALUE
        : new Intl.NumberFormat(locale, {
            style: "percent",
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }).format(failed / finished),
  };
}

const retentionNote = (retention: MetricsRetention) =>
  `Riven keeps ${RETENTION_LABELS[retention]} of job metrics`;

/** "Recording since …" when recording started inside the range, and how long Riven keeps job metrics. */
function footnoteOf(throughput: Throughput, zone: string, locale: string) {
  const firstRecorded = throughput.slots.find((slot) => slot.recorded);
  const startedInRange = throughput.slots[0]?.recorded === false;
  const note = retentionNote(throughput.retention);

  return startedInRange && firstRecorded
    ? `Recording since ${formatSlotStart(firstRecorded, throughput.range, zone, locale)} · ${note}`
    : note;
}

const viewerZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

function InViewerZone({ render }: { render: (zone: string) => ReactNode }) {
  use(browser());

  return render(viewerZone());
}

/** Renders in UTC on the server and until the browser takes over, then in the viewer's zone. */
function WithZone({ render }: { render: (zone: string) => ReactNode }) {
  return (
    <Suspense fallback={render("UTC")}>
      <InViewerZone render={render} />
    </Suspense>
  );
}

interface RangeButtonsProps {
  pressedRange: ThroughputRange;
  /** `undefined` while Riven's metrics can't be read, which leaves every range enabled. */
  throughput: Throughput | undefined;
  onRangeChange: (range: ThroughputRange) => void;
}

function RangeButtons({
  pressedRange,
  throughput,
  onRangeChange,
}: RangeButtonsProps) {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset is for form controls
    <div role="group" aria-label="Time range" className="flex gap-1">
      {THROUGHPUT_RANGES.map((range) => {
        const isAvailable = throughput?.availableRanges.includes(range) ?? true;

        if (!throughput || isAvailable) {
          const isPressed = range === pressedRange;

          return (
            <Button
              key={range}
              variant={isPressed ? "default" : "outline"}
              size="sm"
              className="min-w-11"
              aria-pressed={isPressed}
              onClick={() => {
                if (!isPressed) {
                  onRangeChange(range);
                }
              }}
            >
              {range}
            </Button>
          );
        }

        return (
          <Tooltip key={range}>
            <TooltipTrigger asChild>
              {/* aria-disabled rather than disabled, so the button can still be hovered and focused for its tooltip */}
              <Button
                variant="outline"
                size="sm"
                className="
                  min-w-11 cursor-not-allowed border-dashed
                  text-muted-foreground
                  hover:bg-transparent hover:text-muted-foreground
                  dark:hover:bg-transparent
                "
                aria-pressed={false}
                aria-disabled="true"
              >
                {range}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {retentionNote(throughput.retention)}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

function Totals({
  variant,
  totals,
}: {
  variant: "overview" | "queue";
  totals: ReturnType<typeof totalsOf>;
}) {
  const items = [
    { label: "Completed", series: "completed", value: totals.completed },
    { label: "Failed", series: "failed", value: totals.failed },
    { label: "Failure rate", series: undefined, value: totals.failureRate },
  ] as const;

  if (variant === "queue") {
    return items.map(({ label, series, value }) => (
      <span
        key={label}
        className="
          inline-flex items-center gap-1.5 text-sm text-muted-foreground
        "
      >
        {series && <SeriesSwatch series={series} />}
        {label}
        <strong className="font-semibold text-foreground tabular-nums">
          {value}
        </strong>
      </span>
    ));
  }

  return (
    <dl className="grid grid-cols-3 gap-3">
      {items.map(({ label, series, value }) => (
        <div
          key={label}
          className="flex flex-col gap-1 rounded-md bg-muted/40 px-3 py-2"
        >
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {series && <SeriesSwatch series={series} />}
            {label}
          </dt>
          <dd
            className="
              text-[22px]/6.5 font-semibold text-foreground tabular-nums
            "
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Jobs that completed or failed over a time range, as two panels on one time axis, or as a table. Times are in UTC
 * on the server and in the viewer's zone in the browser.
 */
export function ThroughputChart({
  variant,
  result,
  range,
  onRangeChange,
  isRangePending = false,
  locale,
}: ThroughputChartProps) {
  const titleId = useId();
  const [showTable, setShowTable] = useState(false);
  // Held by the slot's start rather than its index, so a refetch keeps the same minute active
  const [activeStart, setActiveStart] = useState<string | null>(null);
  const throughput = result === "unavailable" ? undefined : result;
  const foundIndex = throughput
    ? throughput.slots.findIndex((slot) => slot.start === activeStart)
    : -1;
  const activeIndex = foundIndex === -1 ? null : foundIndex;
  const setActiveIndex = (index: number | null) => {
    setActiveStart(
      index === null ? null : (throughput?.slots[index]?.start ?? null),
    );
  };
  const state = stateOf(result);
  const totals = totalsOf(result, locale);
  const isOverview = variant === "overview";
  const height = plotHeight(variant);
  const pressedRange = isRangePending || !throughput ? range : throughput.range;

  const message =
    state === "data" ? undefined : stateCopy(state, throughput?.range ?? range);

  const renderView = (zone: string) => {
    if (message || !throughput) {
      return (
        <div
          className="
            flex flex-col items-center justify-center gap-1 text-center
          "
          style={{ height }}
        >
          <p className="text-sm font-semibold text-foreground">
            {message?.title}
          </p>
          <p className="max-w-130 text-sm text-muted-foreground">
            {message?.body}
          </p>
        </div>
      );
    }

    return showTable ? (
      <ThroughputTable
        throughput={throughput}
        zone={zone}
        locale={locale}
        height={height}
      />
    ) : (
      <ThroughputPlot
        throughput={throughput}
        variant={variant}
        zone={zone}
        locale={locale}
        activeIndex={activeIndex}
        onActiveIndexChange={setActiveIndex}
      />
    );
  };

  const heading = isOverview ? (
    <div className="flex flex-col gap-0.5">
      <h2 id={titleId} className="text-base font-semibold">
        Throughput
      </h2>
      <p className="text-sm text-muted-foreground">
        Jobs that completed or failed, across every queue
      </p>
    </div>
  ) : (
    <div className="flex flex-wrap items-baseline gap-4">
      <h2 id={titleId} className="text-sm/7 font-semibold">
        Throughput for this queue
      </h2>
      <Totals variant="queue" totals={totals} />
    </div>
  );

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={isRangePending}
      style={seriesColourVariables}
      className={cn(
        "flex flex-col rounded-lg border bg-card px-5",
        isOverview ? "gap-4 py-5" : "gap-3 py-4",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {heading}
        <RangeButtons
          pressedRange={pressedRange}
          throughput={throughput}
          onRangeChange={(next) => {
            setActiveIndex(null);
            onRangeChange(next);
          }}
        />
      </div>

      {isOverview && <Totals variant="overview" totals={totals} />}

      <WithZone
        render={(zone) => (
          <div className="flex flex-col gap-3">
            {renderView(zone)}

            <div
              className="
                flex min-h-8 flex-wrap items-center justify-between gap-3
              "
            >
              {!message && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setActiveIndex(null);
                    setShowTable(!showTable);
                  }}
                >
                  {showTable ? "Show chart" : "Show table"}
                </Button>
              )}
              {throughput && (
                <p className="ml-auto text-xs text-muted-foreground">
                  {footnoteOf(throughput, zone, locale)}
                </p>
              )}
            </div>
          </div>
        )}
      />
    </section>
  );
}
