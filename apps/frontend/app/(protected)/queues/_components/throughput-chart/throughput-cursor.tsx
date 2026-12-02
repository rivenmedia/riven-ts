"use client";

import { useRef } from "react";

import { formatCount } from "../../_utilities/format.ts";
import { formatSlotLabel } from "../../_utilities/throughput-axis.ts";
import { SeriesSwatch, seriesConfig } from "./throughput-series.tsx";

import type {
  ThroughputRange,
  ThroughputSlot,
} from "../../_types/job-queue.ts";
import type { KeyboardEvent, MouseEvent } from "react";

const TOOLTIP_OFFSET = 12;

export const percent = (value: number) => `${(value * 100).toString()}%`;

export interface ThroughputCursorProps {
  slots: readonly ThroughputSlot[];
  range: ThroughputRange;
  zone: string;
  locale: string;
  /** The slot that is hovered or read with the keyboard, within `slots`. */
  activeIndex: number | null;
  onActiveIndexChange: (index: number | null) => void;
  /** Where the active slot's dot sits, in pixels from the top of the plot area, or `undefined` for no dot. */
  dotTop: (slot: ThroughputSlot) => number | undefined;
}

/**
 * Reads the plot's slots: a focusable layer over the plot area that follows the mouse and the arrow, Home, End and
 * Escape keys, with a crosshair, a dot on the completed line, a tooltip, and a live region that reads each slot.
 *
 * Render it in a positioned box over the plot area.
 */
export function ThroughputCursor({
  slots,
  range,
  zone,
  locale,
  activeIndex,
  onActiveIndexChange,
  dotTop,
}: ThroughputCursorProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const count = slots.length;
  const lastIndex = count - 1;
  const activeSlot = activeIndex === null ? undefined : slots[activeIndex];

  const moveTo = (index: number | null) => {
    if (index !== activeIndex) {
      onActiveIndexChange(index);
    }
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const current = activeIndex ?? lastIndex;
    const next = {
      ArrowLeft: Math.max(0, current - 1),
      ArrowRight: Math.min(lastIndex, current + 1),
      Home: 0,
      End: lastIndex,
    }[event.key];

    if (event.key === "Escape") {
      moveTo(null);
    } else if (next !== undefined) {
      event.preventDefault();
      moveTo(next);
    }
  };

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const part = (event.clientX - bounds.left) / bounds.width;

    moveTo(Math.min(lastIndex, Math.max(0, Math.floor(part * count))));
  };

  const handleMouseLeave = () => {
    // While the plot has focus, the keyboard's slot stays
    if (document.activeElement !== layerRef.current) {
      moveTo(null);
    }
  };

  const activeLabel =
    activeSlot && formatSlotLabel(activeSlot, range, zone, locale);
  let liveText = "";

  if (activeSlot && activeLabel) {
    liveText = activeSlot.recorded
      ? `${activeLabel}: ${formatCount(activeSlot.completed, locale)} completed, ${formatCount(activeSlot.failed, locale)} failed`
      : `${activeLabel}: not recorded`;
  }

  const centre = activeIndex === null ? 0 : (activeIndex + 0.5) / count;
  const dot = activeSlot && dotTop(activeSlot);

  return (
    <>
      {activeSlot && (
        <>
          <span
            aria-hidden="true"
            className="absolute inset-y-0 w-px bg-foreground/50"
            style={{ left: percent(centre) }}
          />
          {dot !== undefined && (
            <span
              aria-hidden="true"
              className="
                absolute size-3 -translate-1/2 rounded-full border-2 border-card
                bg-(--color-completed)
              "
              style={{ left: percent(centre), top: dot }}
            />
          )}
        </>
      )}

      {/* The plot is one focusable group that reads its slots with the arrow keys, as the design has it, and no
      interactive role fits that. A live region reads each slot. */}
      {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={layerRef}
        // No tag has this meaning.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="group"
        // It takes focus so the arrow keys can read each slot (WCAG 2.1.1).
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        aria-label="Throughput chart. Use the left and right arrow keys to read each time slot."
        className="
          absolute inset-0 cursor-crosshair rounded-xs outline-none
          focus-visible:ring-2 focus-visible:ring-ring
        "
        onKeyDown={handleKeyDown}
        onFocus={() => {
          if (activeIndex === null) {
            moveTo(lastIndex);
          }
        }}
        onBlur={() => {
          moveTo(null);
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      />

      {activeSlot && (
        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute top-1 z-10 flex w-47 flex-col gap-1.5
            rounded-md border bg-popover px-2.5 py-2 text-xs
            text-popover-foreground shadow-lg
          "
          style={
            // Past the middle, the tooltip sits to the left of the crosshair
            centre > 0.5
              ? {
                  right: `calc(${percent(1 - centre)} + ${TOOLTIP_OFFSET.toString()}px)`,
                }
              : {
                  left: `calc(${percent(centre)} + ${TOOLTIP_OFFSET.toString()}px)`,
                }
          }
        >
          <p className="font-semibold tabular-nums">{activeLabel}</p>
          {(["completed", "failed"] as const).map((series) => (
            <p
              key={series}
              className="flex items-center gap-1.5 text-muted-foreground"
            >
              <SeriesSwatch series={series} />
              <span className="flex-1">{seriesConfig[series].label}</span>
              <strong className="font-semibold text-foreground tabular-nums">
                {activeSlot.recorded
                  ? formatCount(activeSlot[series], locale)
                  : "Not recorded"}
              </strong>
            </p>
          ))}
        </div>
      )}

      <output className="sr-only">{liveText}</output>
    </>
  );
}
