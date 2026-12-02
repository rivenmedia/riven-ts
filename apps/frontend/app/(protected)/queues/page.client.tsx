"use client";

import { useState } from "react";

import { LiveControls } from "./_components/live-controls/live-controls.tsx";
import { LiveDataRegion } from "./_components/live-data-region/live-data-region.tsx";
import { QueueTotals } from "./_components/queue-totals/queue-totals.tsx";
import { QueuesTable } from "./_components/queues-table/queues-table.tsx";
import { ThroughputChart } from "./_components/throughput-chart/throughput-chart.tsx";
import { toQueueSummary } from "./_data/map-queue-data.ts";
import { QUEUES_LIVE } from "./_data/queues-live.subscription.ts";
import { useLiveView } from "./_hooks/use-live-view.ts";
import { useThroughputRange } from "./_hooks/use-throughput-range.ts";

import type { QueueSummary, ThroughputResult } from "./_types/job-queue.ts";

export interface QueuesOverviewPageProps {
  queues: readonly QueueSummary[];
  /** Every queue's throughput, summed. */
  throughput: ThroughputResult;
  /** ISO 8601. The server's time when it rendered the page. */
  serverNow: string;
  locale: string;
}

const NO_VARIABLES = {};

/** Every queue's counts, kept live, and their throughput. */
export function QueuesOverviewPage({
  queues: initialQueues,
  throughput: initialThroughput,
  serverNow,
  locale,
}: QueuesOverviewPageProps) {
  const [isUpdatesPaused, setIsUpdatesPaused] = useState(false);
  const { throughput, shownRange, isRangePending, changeRange } =
    useThroughputRange({
      initial: initialThroughput,
      queueName: undefined,
      paused: isUpdatesPaused,
    });
  const { value: queues, liveStatus } = useLiveView({
    subscription: QUEUES_LIVE,
    variables: NO_VARIABLES,
    initial: initialQueues,
    serverNow,
    paused: isUpdatesPaused,
    select: ({ queuesLive }) =>
      queuesLive.__typename === "QueuesSnapshot"
        ? { kind: "snapshot", value: queuesLive.queues.map(toQueueSummary) }
        : { kind: "unavailable" },
  });

  return (
    <div
      className="
        flex flex-col gap-6 p-4
        md:p-8
      "
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Queues</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Background jobs that request, scrape, download and post-process your
            media.
          </p>
        </div>
        <LiveControls
          status={liveStatus}
          isUpdatesPaused={isUpdatesPaused}
          onUpdatesPausedChange={setIsUpdatesPaused}
        />
      </header>
      {/* Outside the live region: it refetches over HTTP, so a socket outage doesn't make it stale */}
      {throughput === undefined ? null : (
        <ThroughputChart
          variant="overview"
          result={throughput}
          range={shownRange}
          onRangeChange={changeRange}
          isRangePending={isRangePending}
          locale={locale}
        />
      )}
      <LiveDataRegion status={liveStatus} locale={locale}>
        <div className="flex flex-col gap-6">
          <QueueTotals queues={queues} locale={locale} />
          <QueuesTable queues={queues} locale={locale} />
        </div>
      </LiveDataRegion>
    </div>
  );
}
