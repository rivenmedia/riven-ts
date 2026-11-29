"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";

import { LiveControls } from "./_components/live-controls/live-controls.tsx";
import { LiveDataRegion } from "./_components/live-data-region/live-data-region.tsx";
import { QueueTotals } from "./_components/queue-totals/queue-totals.tsx";
import { QueuesTable } from "./_components/queues-table/queues-table.tsx";
import { ThroughputChart } from "./_components/throughput-chart/throughput-chart.tsx";
import { toQueueSummary } from "./_data/map-queue-data.ts";
import { QUEUES_LIVE } from "./_data/queues-live.subscription.ts";
import { useLiveView } from "./_hooks/use-live-view.ts";
import { useThroughput } from "./_hooks/use-throughput.ts";
import {
  DEFAULT_RANGE,
  parseRangeParam,
} from "./_utilities/throughput-ranges.ts";

import type {
  QueueSummary,
  ThroughputRange,
  ThroughputResult,
} from "./_types/job-queue.ts";
import type { Route } from "next";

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
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isRangePending, startRangeTransition] = useTransition();
  // Riven's pick when it answered, or else the one the URL asks for
  const initialRange =
    initialThroughput === "unavailable"
      ? (parseRangeParam(searchParams.get("range") ?? undefined) ??
        DEFAULT_RANGE)
      : initialThroughput.range;
  const throughput = useThroughput({
    initial: initialThroughput,
    queueName: undefined,
    range: initialRange,
    paused: isUpdatesPaused,
  });
  const [shownRange, setPendingRange] = useOptimistic(
    throughput === "unavailable" ? initialRange : throughput.range,
  );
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

  // The server page renders the new range
  const handleRangeChange = (nextRange: ThroughputRange) => {
    startRangeTransition(() => {
      const search = new URLSearchParams(searchParams);

      search.set("range", nextRange);
      setPendingRange(nextRange);
      router.replace(`${pathname}?${search.toString()}` as Route, {
        scroll: false,
      });
    });
  };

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
      <LiveDataRegion status={liveStatus} locale={locale}>
        <div className="flex flex-col gap-6">
          <QueueTotals queues={queues} locale={locale} />
          <ThroughputChart
            variant="overview"
            result={throughput}
            range={shownRange}
            onRangeChange={handleRangeChange}
            isRangePending={isRangePending}
            locale={locale}
          />
          <QueuesTable queues={queues} locale={locale} />
        </div>
      </LiveDataRegion>
    </div>
  );
}
