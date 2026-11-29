import { useId } from "react";

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#components/_ui/table.tsx";

import { formatCount } from "../../_utilities/format.ts";
import { formatSlotLabel } from "../../_utilities/throughput-axis.ts";
import { RANGE_COPY } from "../../_utilities/throughput-ranges.ts";

import type { Throughput } from "../../_types/job-queue.ts";

export interface ThroughputTableProps {
  throughput: Throughput;
  zone: string;
  locale: string;
  /** The height in pixels, the plot's, so swapping the views keeps the card the same size. */
  height: number;
}

/** The throughput chart's recorded slots as rows, newest first. */
export function ThroughputTable({
  throughput: { slots, range },
  zone,
  locale,
  height,
}: ThroughputTableProps) {
  const captionId = useId();
  const rows = slots.filter((slot) => slot.recorded).toReversed();

  return (
    <div
      // A scrollable region must take focus so keyboard users can scroll it (WCAG 2.1.1).
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      // The table's own container can't take a label, so this wrapper scrolls in its place.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="region"
      aria-labelledby={captionId}
      // The table's own container would hold the sticky header, so it's left to this wrapper to scroll
      className="
        overflow-auto rounded-md border outline-none
        focus-visible:ring-[3px] focus-visible:ring-ring/50
        *:data-[slot=table-container]:overflow-visible
      "
      style={{ height }}
    >
      <Table className="tabular-nums">
        <TableCaption id={captionId} className="sr-only">
          Completed and failed jobs {RANGE_COPY[range].per}, newest first
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead className="sticky top-0 bg-muted px-3">Time</TableHead>
            <TableHead className="sticky top-0 bg-muted px-3 text-right">
              Completed
            </TableHead>
            <TableHead className="sticky top-0 bg-muted px-3 text-right">
              Failed
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((slot) => (
            <TableRow key={slot.start}>
              <TableCell className="px-3 py-1">
                {formatSlotLabel(slot, range, zone, locale)}
              </TableCell>
              <TableCell className="px-3 py-1 text-right">
                {formatCount(slot.completed, locale)}
              </TableCell>
              <TableCell className="px-3 py-1 text-right">
                {formatCount(slot.failed, locale)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
