"use client";

import { useState } from "react";

import { Label } from "#components/_ui/label.tsx";
import { Switch } from "#components/_ui/switch.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#components/_ui/table.tsx";
import { EmptyState } from "#components/empty-state/empty-state.tsx";

import { groupQueues } from "../../_utilities/group-queues.ts";
import { hasJobs } from "../../_utilities/job-counts.ts";
import { PluginGroupRows } from "./plugin-group-rows.tsx";
import { COUNT_COLUMNS, QueueRow, STICKY_CELL_CLASSES } from "./queue-row.tsx";

import type { QueueSummary } from "../../_types/job-queue.ts";

export interface QueuesTableProps {
  queues: readonly QueueSummary[];
  locale: string;
}

const queueHasJobs = (queue: QueueSummary) => hasJobs(queue.counts);

const pluralise = (count: number, noun: string) =>
  `${count.toString()} ${noun}${count === 1 ? "" : "s"}`;

function SectionHeading({ children }: { children: string }) {
  return (
    <TableRow
      className="
        bg-muted/30
        hover:bg-muted/30
      "
    >
      <TableHead
        scope="colgroup"
        colSpan={COUNT_COLUMNS.length + 1}
        className="
          text-xs font-medium tracking-wide text-muted-foreground uppercase
        "
      >
        <span className="sticky left-2">{children}</span>
      </TableHead>
    </TableRow>
  );
}

/** Every queue, in flows, sandboxed jobs and collapsible plugin groups. */
export function QueuesTable({ queues, locale }: QueuesTableProps) {
  const [showEmpty, setShowEmpty] = useState(false);

  if (queues.length === 0) {
    return <EmptyState message="No queues yet" />;
  }

  const visibleQueues = showEmpty ? queues : queues.filter(queueHasJobs);
  const { flows, sandboxed, plugins } = groupQueues(visibleQueues);
  const pluginQueueCount = plugins.reduce(
    (total, group) => total + group.queues.length,
    0,
  );

  return (
    <section aria-labelledby="all-queues-heading">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="all-queues-heading" className="text-base font-medium">
          All queues
        </h2>
        <span className="text-sm text-muted-foreground">
          {pluralise(visibleQueues.length, "queue")}
        </span>
      </div>
      <div className="mb-3 flex items-center gap-2">
        <Switch
          id="show-empty-queues"
          size="sm"
          checked={showEmpty}
          onCheckedChange={setShowEmpty}
        />
        <Label htmlFor="show-empty-queues" className="text-sm font-normal">
          Show empty queues
        </Label>
      </div>
      <div className="rounded-lg border">
        <Table className="min-w-264 table-fixed">
          <colgroup>
            <col />
            {COUNT_COLUMNS.map(({ state }) => (
              <col
                key={state}
                className={state === "waiting-children" ? "w-40" : "w-26"}
              />
            ))}
          </colgroup>
          <TableHeader>
            <TableRow>
              <TableHead className={STICKY_CELL_CLASSES}>Queue</TableHead>
              {COUNT_COLUMNS.map(({ state, label }) => (
                <TableHead key={state} className="text-right">
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleQueues.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={COUNT_COLUMNS.length + 1}
                  className="text-center text-muted-foreground"
                >
                  No queues have any jobs
                </TableCell>
              </TableRow>
            ) : null}
            {flows.length > 0 ? (
              <>
                <SectionHeading>
                  {`Flows · ${pluralise(flows.length, "queue")}`}
                </SectionHeading>
                {flows.map((queue) => (
                  <QueueRow key={queue.name} queue={queue} locale={locale} />
                ))}
              </>
            ) : null}
            {sandboxed.length > 0 ? (
              <>
                <SectionHeading>
                  {`Sandboxed jobs · ${pluralise(sandboxed.length, "queue")}`}
                </SectionHeading>
                {sandboxed.map((queue) => (
                  <QueueRow key={queue.name} queue={queue} locale={locale} />
                ))}
              </>
            ) : null}
            {plugins.length > 0 ? (
              <>
                <SectionHeading>
                  {`Plugins · ${pluralise(plugins.length, "plugin")}, ${pluralise(pluginQueueCount, "queue")}`}
                </SectionHeading>
                {plugins.map((group) => (
                  <PluginGroupRows
                    key={group.plugin.id}
                    group={group}
                    locale={locale}
                  />
                ))}
              </>
            ) : null}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
