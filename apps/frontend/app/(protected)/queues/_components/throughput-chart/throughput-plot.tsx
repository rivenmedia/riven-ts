"use client";

import { cn } from "cn";
import { useMemo } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  Rectangle,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";

import { ChartContainer } from "#components/_ui/chart.tsx";

import { formatCount } from "../../_utilities/format.ts";
import {
  formatTickLabel,
  niceCeiling,
  tickIndexes,
} from "../../_utilities/throughput-axis.ts";
import { RANGE_COPY } from "../../_utilities/throughput-ranges.ts";
import { ThroughputCursor, percent } from "./throughput-cursor.tsx";
import { SeriesSwatch, seriesConfig } from "./throughput-series.tsx";

import type { Throughput, ThroughputSlot } from "../../_types/job-queue.ts";
import type { BarShapeProps } from "recharts";

/** The plot's heights in pixels: each panel's plot area, and the space between the panels. */
const panelHeights = {
  overview: { completed: 176, failed: 64, gap: 16 },
  queue: { completed: 96, failed: 44, gap: 12 },
} as const;

const TITLE_HEIGHT = 24;
const TICKS_HEIGHT = 24;
/** Room above and below each plot area for the y-axis labels, which are centred on their lines. */
const LABEL_ROOM = 6;
/** The y-axis labels' width, the same in both panels so their x positions line up. */
const Y_AXIS_WIDTH = 48;

/** The plot's whole height in pixels, so a state that replaces it can keep the card the same size. */
export const plotHeight = (variant: "overview" | "queue") => {
  const { completed, failed, gap } = panelHeights[variant];

  return TITLE_HEIGHT + completed + gap + TITLE_HEIGHT + failed + TICKS_HEIGHT;
};

/** The runs of slots that weren't recorded, as `[start, end)` indexes. */
function unrecordedRuns(slots: readonly ThroughputSlot[]) {
  const runs: { start: number; end: number }[] = [];

  for (const [index, slot] of slots.entries()) {
    const last = runs.at(-1);

    if (slot.recorded) {
      continue;
    }

    if (last?.end === index) {
      last.end = index + 1;
    } else {
      runs.push({ start: index, end: index + 1 });
    }
  }

  return runs;
}

/** A failed bar, dimmed while another slot is active. */
function FailedBar({
  activeIndex,
  ...props
}: Partial<BarShapeProps> & { activeIndex: number | null }) {
  return (
    <Rectangle
      {...props}
      fillOpacity={
        activeIndex === null || props.index === activeIndex ? 1 : 0.45
      }
    />
  );
}

export interface ThroughputPlotProps {
  throughput: Throughput;
  variant: "overview" | "queue";
  zone: string;
  locale: string;
  /** The slot that is hovered or read with the keyboard. */
  activeIndex: number | null;
  onActiveIndexChange: (index: number | null) => void;
}

/** Completed jobs as an area above failed jobs as bars, on one time axis, with a cursor that reads each slot. */
export function ThroughputPlot({
  throughput: { slots, range },
  variant,
  zone,
  locale,
  activeIndex: requestedIndex,
  onActiveIndexChange,
}: ThroughputPlotProps) {
  const heights = panelHeights[variant];
  const count = slots.length;
  const lastIndex = count - 1;
  const activeIndex =
    requestedIndex !== null && requestedIndex < count ? requestedIndex : null;

  const rows = useMemo(
    () =>
      slots.map((slot, index) => {
        const completed = slot.recorded ? slot.completed : null;

        return {
          index,
          completed,
          // The last slot is still filling in, so the line into it is dashed
          solid: index < lastIndex ? completed : null,
          live: index >= lastIndex - 1 ? completed : null,
          failed: slot.recorded ? slot.failed : null,
        };
      }),
    [slots, lastIndex],
  );

  const completedMax = niceCeiling(
    Math.max(...slots.map((slot) => slot.completed)),
  );
  const failedPeak = Math.max(...slots.map((slot) => slot.failed));
  const failedMax = failedPeak <= 4 ? 4 : niceCeiling(failedPeak);

  const completedTop = TITLE_HEIGHT;
  const completedBottom = completedTop + heights.completed;
  const failedTitleTop = completedBottom + heights.gap;
  const failedTop = failedTitleTop + TITLE_HEIGHT;
  const failedBottom = failedTop + heights.failed;
  const { per } = RANGE_COPY[range];

  return (
    <div className="relative" style={{ height: plotHeight(variant) }}>
      <p
        className="
          absolute flex h-6 items-center gap-1.5 text-xs text-muted-foreground
        "
        style={{ left: Y_AXIS_WIDTH, top: 0 }}
      >
        <SeriesSwatch series="completed" />
        <span className="font-medium text-foreground">Completed</span> {per}
      </p>
      <p
        className="
          absolute flex h-6 items-center gap-1.5 text-xs text-muted-foreground
        "
        style={{ left: Y_AXIS_WIDTH, top: failedTitleTop }}
      >
        <SeriesSwatch series="failed" />
        <span className="font-medium text-foreground">Failed</span> {per} · Jobs
        that ran out of attempts
      </p>

      <div aria-hidden="true">
        <ChartContainer
          config={seriesConfig}
          className="absolute inset-x-0 aspect-auto"
          style={{
            top: completedTop - LABEL_ROOM,
            height: heights.completed + 2 * LABEL_ROOM,
          }}
        >
          <ComposedChart
            data={rows}
            accessibilityLayer={false}
            margin={{ top: LABEL_ROOM, right: 0, bottom: LABEL_ROOM, left: 0 }}
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="2 4"
            />
            <XAxis
              hide
              dataKey="index"
              type="number"
              domain={[-0.5, count - 0.5]}
            />
            <YAxis
              width={Y_AXIS_WIDTH}
              domain={[0, completedMax]}
              ticks={[0, completedMax / 2, completedMax]}
              interval={0}
              axisLine={false}
              tickLine={false}
              tickMargin={8}
              fontSize={11}
              tickFormatter={(value: number) => formatCount(value, locale)}
            />
            <ReferenceLine y={0} stroke="var(--muted-foreground)" />
            <Area
              dataKey="completed"
              type="linear"
              stroke="none"
              fill="var(--color-completed)"
              fillOpacity={0.16}
              isAnimationActive={false}
              activeDot={false}
            />
            <Line
              dataKey="solid"
              type="linear"
              stroke="var(--color-completed)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
            <Line
              dataKey="live"
              type="linear"
              stroke="var(--color-completed)"
              strokeWidth={2}
              strokeDasharray="3 3"
              strokeLinecap="round"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ChartContainer>

        <ChartContainer
          config={seriesConfig}
          className="absolute inset-x-0 aspect-auto"
          style={{
            top: failedTop - LABEL_ROOM,
            height: heights.failed + 2 * LABEL_ROOM,
          }}
        >
          <BarChart
            data={rows}
            accessibilityLayer={false}
            barCategoryGap={2}
            margin={{ top: LABEL_ROOM, right: 0, bottom: LABEL_ROOM, left: 0 }}
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="2 4"
            />
            <XAxis hide dataKey="index" />
            <YAxis
              width={Y_AXIS_WIDTH}
              domain={[0, failedMax]}
              ticks={[0, failedMax]}
              interval={0}
              axisLine={false}
              tickLine={false}
              tickMargin={8}
              fontSize={11}
              tickFormatter={(value: number) => formatCount(value, locale)}
            />
            <ReferenceLine y={0} stroke="var(--muted-foreground)" />
            <Bar
              dataKey="failed"
              fill="var(--color-failed)"
              radius={[2, 2, 0, 0]}
              minPointSize={(value) => (value ? 2 : 0)}
              isAnimationActive={false}
              shape={<FailedBar activeIndex={activeIndex} />}
            />
          </BarChart>
        </ChartContainer>

        <div
          className="absolute"
          style={{ left: Y_AXIS_WIDTH, right: 0, top: failedBottom + 6 }}
        >
          {tickIndexes(slots, range, zone).map((index) => {
            const slot = slots[index];

            return (
              slot && (
                <span
                  key={slot.start}
                  className="
                    absolute -ml-10 w-20 text-center text-[11px]/4
                    text-muted-foreground tabular-nums
                  "
                  style={{ left: percent(index / count) }}
                >
                  {formatTickLabel(slot, range, zone, locale)}
                </span>
              )
            );
          })}
        </div>
      </div>

      <div
        className="absolute"
        style={{
          left: Y_AXIS_WIDTH,
          right: 0,
          top: completedTop,
          height: failedBottom - completedTop,
        }}
      >
        {unrecordedRuns(slots).map(({ start, end }) => (
          <div
            key={start}
            className={cn(
              `
                absolute inset-y-0 flex items-center justify-center
                overflow-hidden text-xs whitespace-nowrap text-muted-foreground
              `,
              end < count && "border-r border-dashed",
            )}
            style={{
              left: percent(start / count),
              width: percent((end - start) / count),
            }}
          >
            Not recorded
          </div>
        ))}

        <ThroughputCursor
          slots={slots}
          range={range}
          zone={zone}
          locale={locale}
          activeIndex={activeIndex}
          onActiveIndexChange={onActiveIndexChange}
          dotTop={(slot) =>
            slot.recorded
              ? heights.completed * (1 - slot.completed / completedMax)
              : undefined
          }
        />
      </div>
    </div>
  );
}
