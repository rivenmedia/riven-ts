"use client";

import { RotateCcw, Trash } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { SelectionActionBar } from "#components/selection-action-bar/selection-action-bar.tsx";

import { LiveControls } from "../_components/live-controls/live-controls.tsx";
import {
  LiveDataRegion,
  isLive,
} from "../_components/live-data-region/live-data-region.tsx";
import { ThroughputChart } from "../_components/throughput-chart/throughput-chart.tsx";
import {
  toGraphQLJobState,
  toJobPage,
  toQueueSummary,
} from "../_data/map-queue-data.ts";
import { QUEUE_JOBS_LIVE } from "../_data/queue-jobs-live.subscription.ts";
import { useLiveView } from "../_hooks/use-live-view.ts";
import { useNow } from "../_hooks/use-now.ts";
import { useThroughput } from "../_hooks/use-throughput.ts";
import { getQueueDisplayName } from "../_utilities/queue-display-name.ts";
import {
  DEFAULT_RANGE,
  parseRangeParam,
} from "../_utilities/throughput-ranges.ts";
import { cleanQueue } from "./_actions/clean-queue.action.ts";
import { pauseQueue } from "./_actions/pause-queue.action.ts";
import { removeJobs } from "./_actions/remove-jobs.action.ts";
import { resumeQueue } from "./_actions/resume-queue.action.ts";
import { retryJobs } from "./_actions/retry-jobs.action.ts";
import { ConfirmActionDialog } from "./_components/confirm-action-dialog/confirm-action-dialog.tsx";
import { GoToJobForm } from "./_components/go-to-job-form/go-to-job-form.tsx";
import { JobPagination } from "./_components/job-pagination/job-pagination.tsx";
import { JobStateTabs } from "./_components/job-state-tabs/job-state-tabs.tsx";
import { JobsTable } from "./_components/jobs-table/jobs-table.tsx";
import { PausedQueueBanner } from "./_components/paused-queue-banner/paused-queue-banner.tsx";
import { QueueHeaderActions } from "./_components/queue-header-actions/queue-header-actions.tsx";
import { removeConfirmCopy } from "./_utilities/action-copy.ts";
import {
  catchThrownErrors,
  showActionError,
  showBatchResult,
} from "./_utilities/action-toasts.ts";
import {
  isSelectableJob,
  isSelectableState,
} from "./_utilities/job-columns.ts";

import type { SelectionAction } from "#components/selection-action-bar/selection-action-bar.tsx";
import type {
  JobPage,
  QueueSummary,
  ThroughputRange,
  ThroughputResult,
} from "../_types/job-queue.ts";
import type { JobState } from "../_utilities/job-states.ts";
import type { BatchResult } from "./_utilities/action-copy.ts";
import type { Route } from "next";

export interface QueuePageProps {
  queue: QueueSummary;
  state: JobState;
  jobPage: JobPage;
  /** This queue's throughput. */
  throughput: ThroughputResult;
  /** Whether the reader holds the queue manage permission. */
  canManage: boolean;
  /** ISO 8601. The server's time when it rendered the page. Relative times and durations start from it. */
  serverNow: string;
  locale: string;
  /** Pre-selects jobs. For stories only. */
  initialSelectedIds?: readonly string[];
}

// Wrapped once, so `useAction` gets the same function on every render
const retryJobsSafely = catchThrownErrors(retryJobs);
const removeJobsSafely = catchThrownErrors(removeJobs);
const pauseQueueSafely = catchThrownErrors(pauseQueue);
const resumeQueueSafely = catchThrownErrors(resumeQueue);
const cleanQueueSafely = catchThrownErrors(cleanQueue);

const NO_SELECTION: ReadonlySet<string> = new Set();

/** One queue: its throughput, state tabs, jobs and pagination. */
export function QueuePage({
  queue: initialQueue,
  state,
  jobPage: initialJobPage,
  throughput: initialThroughput,
  canManage,
  serverNow,
  locale,
  initialSelectedIds,
}: QueuePageProps) {
  const [isUpdatesPaused, setIsUpdatesPaused] = useState(false);
  const now = useNow(serverNow);
  // From the route, so a live change never resubscribes
  const queueName = initialQueue.name;
  const { page } = initialJobPage;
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
    queueName,
    range: initialRange,
    paused: isUpdatesPaused,
  });
  const rangeInUse =
    throughput === "unavailable" ? initialRange : throughput.range;
  const [shownRange, setPendingRange] = useOptimistic(rangeInUse);
  const {
    value: { queue, jobPage },
    liveStatus,
  } = useLiveView({
    subscription: QUEUE_JOBS_LIVE,
    variables: { queueName, state: toGraphQLJobState(state), page },
    initial: { queue: initialQueue, jobPage: initialJobPage },
    serverNow,
    paused: isUpdatesPaused,
    select: ({ queueJobsLive }) =>
      queueJobsLive.__typename === "QueueJobsSnapshot"
        ? {
            kind: "snapshot",
            value: {
              queue: toQueueSummary(queueJobsLive.queue),
              jobPage: toJobPage(queueJobsLive.jobPage),
            },
          }
        : { kind: "unavailable" },
  });
  // The selection belongs to one page of one state, so it resets on navigation.
  const scope = `${queueName}|${state}|${page.toString()}`;
  const [selection, setSelection] = useState<{
    scope: string;
    ids: ReadonlySet<string>;
  }>({
    scope,
    ids: initialSelectedIds ? new Set(initialSelectedIds) : NO_SELECTION,
  });
  // An open confirmation keeps the jobs it asked about, even if they leave the page (D30).
  const [removeConfirm, setRemoveConfirm] = useState<{
    ids: readonly string[];
    open: boolean;
  }>({ ids: [], open: false });
  const jobsRegionRef = useRef<HTMLElement>(null);
  // The selection scope each batch action started in, as the reader may move on before Riven answers
  const retryScopeRef = useRef(scope);
  const removeScopeRef = useRef(scope);
  const selectedIds = selection.scope === scope ? selection.ids : NO_SELECTION;
  const visibleIds = new Set(jobPage.jobs.map(({ id }) => id));

  // A selected job that leaves the page drops out of the selection, so it isn't selected again if it comes back (D30)
  if ([...selectedIds].some((id) => !visibleIds.has(id))) {
    setSelection({
      scope,
      ids: new Set([...selectedIds].filter((id) => visibleIds.has(id))),
    });
  }

  const displayName = getQueueDisplayName(queue.name);
  // Actions need a live connection and the manage permission.
  const isActionable = isLive(liveStatus) && canManage;
  // Only visible, top-level jobs can reach an action, never a stale ID.
  const actionableIds = jobPage.jobs
    .filter((job) => isSelectableJob(job) && selectedIds.has(job.id))
    .map((job) => job.id);

  const clearSelection = () => {
    setSelection({ scope, ids: NO_SELECTION });
  };
  // The action bar unmounts once the selection clears, so focus moves to the jobs.
  const clearSelectionAndRestoreFocus = () => {
    clearSelection();
    setRemoveConfirm((current) => ({ ...current, open: false }));
    // After the dialog's own focus restore, which would land on the removed button.
    requestAnimationFrame(() => {
      jobsRegionRef.current?.focus();
    });
  };
  /**
   * Keeps the jobs Riven refused selected, in the scope the action started in (D26).
   *
   * The jobs it acted on leave the view once Riven's next snapshot arrives, as the backend polls straight after a change.
   */
  const keepFailedSelected = (actionScope: string, { failed }: BatchResult) => {
    if (failed.length === 0) {
      if (actionScope === scope) {
        clearSelectionAndRestoreFocus();
      }

      return;
    }

    setSelection((current) =>
      current.scope === actionScope
        ? { scope: actionScope, ids: new Set(failed.map(({ id }) => id)) }
        : current,
    );
  };
  const { execute: executeRetry, isExecuting: isRetrying } = useAction(
    retryJobsSafely,
    {
      onSuccess({ data }) {
        showBatchResult("retry", data);
        keepFailedSelected(retryScopeRef.current, data);
      },
      onError: showActionError,
    },
  );
  const { execute: executeRemove, isExecuting: isRemoving } = useAction(
    removeJobsSafely,
    {
      onSuccess({ data }) {
        showBatchResult("remove", data);
        setRemoveConfirm((current) => ({ ...current, open: false }));
        keepFailedSelected(removeScopeRef.current, data);
      },
      onError(args) {
        showActionError(args);
        setRemoveConfirm((current) => ({ ...current, open: false }));
      },
    },
  );
  const { execute: executePause, isExecuting: isPausing } = useAction(
    pauseQueueSafely,
    {
      onSuccess() {
        toast.success(`Paused ${displayName}`);
      },
      onError: showActionError,
    },
  );
  const { execute: executeResume, isExecuting: isResuming } = useAction(
    resumeQueueSafely,
    {
      onSuccess() {
        toast.success(`Resumed ${displayName}`);
      },
      onError: showActionError,
    },
  );
  const { execute: executeClean, isExecuting: isCleaning } = useAction(
    cleanQueueSafely,
    {
      onSuccess({ data, input }) {
        const noun = data === 1 ? "job" : "jobs";

        toast.success(`Cleaned ${data.toString()} ${input.state} ${noun}`);
      },
      onError: showActionError,
    },
  );
  const isBatchPending = isRetrying || isRemoving;
  const isQueueActionPending = isPausing || isResuming || isCleaning;

  // Ignored rather than disabled while one runs, so focus stays on the button
  const handleRetry = () => {
    if (isBatchPending) {
      return;
    }

    retryScopeRef.current = scope;

    executeRetry({ queueName, jobIds: actionableIds });
  };
  const handleRemove = () => {
    if (isBatchPending) {
      return;
    }

    removeScopeRef.current = scope;

    executeRemove({ queueName, jobIds: [...removeConfirm.ids] });
  };
  const handlePause = () => {
    if (!isQueueActionPending) {
      executePause({ queueName });
    }
  };
  const handleResume = () => {
    if (!isQueueActionPending) {
      executeResume({ queueName });
    }
  };
  const removeAction: SelectionAction = {
    label: "Remove",
    icon: Trash,
    variant: "destructive",
    handleClick: () => {
      setRemoveConfirm({ ids: actionableIds, open: true });
    },
  };
  const retryAction: SelectionAction = {
    label: "Retry",
    icon: RotateCcw,
    handleClick: handleRetry,
  };
  // The server page renders the new range, and keeps the state and page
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
  const handleClean = (cleanState: "completed" | "failed") => {
    if (!isQueueActionPending) {
      executeClean({ queueName, state: cleanState });
    }
  };

  return (
    <div
      className="
        flex flex-col gap-6 p-4
        md:p-8
      "
    >
      <header className="flex flex-col gap-3">
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <ol className="flex items-center gap-2">
            <li>
              <Link href="/queues" className="hover:underline">
                Queues
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">{displayName}</li>
          </ol>
        </nav>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {displayName}
            </h1>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {`${queue.name} · ${queue.kind}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <LiveControls
              status={liveStatus}
              isUpdatesPaused={isUpdatesPaused}
              onUpdatesPausedChange={setIsUpdatesPaused}
            />
            <QueueHeaderActions
              queue={queue}
              disabled={!isActionable}
              onPause={handlePause}
              onResume={handleResume}
              onClean={handleClean}
            />
          </div>
        </div>
      </header>
      {queue.isPaused ? (
        <PausedQueueBanner
          queueLabel={displayName}
          disabled={!isActionable}
          onResume={handleResume}
        />
      ) : null}
      <ThroughputChart
        variant="queue"
        result={throughput}
        range={shownRange}
        onRangeChange={handleRangeChange}
        isRangePending={isRangePending}
        locale={locale}
      />
      <section
        ref={jobsRegionRef}
        aria-label="Jobs"
        tabIndex={-1}
        className="outline-none"
      >
        <LiveDataRegion status={liveStatus} locale={locale}>
          <div className="flex flex-col gap-4">
            <JobStateTabs
              queueName={queue.name}
              counts={queue.counts}
              currentState={state}
              throughputRange={rangeInUse}
              locale={locale}
            />
            <GoToJobForm queueName={queue.name} />
            <JobsTable
              jobs={jobPage.jobs}
              state={state}
              now={now}
              locale={locale}
              selectedIds={selectedIds}
              onSelectedIdsChange={(ids) => {
                setSelection({ scope, ids });
              }}
            />
            <JobPagination
              queueName={queue.name}
              state={state}
              jobPage={jobPage}
              throughputRange={rangeInUse}
              locale={locale}
            />
          </div>
        </LiveDataRegion>
      </section>
      {actionableIds.length > 0 && isSelectableState(state) ? (
        <SelectionActionBar
          count={actionableIds.length}
          disabled={!isActionable}
          onClear={clearSelection}
          actions={
            state === "failed" ? [retryAction, removeAction] : [removeAction]
          }
        />
      ) : null}
      <ConfirmActionDialog
        open={removeConfirm.open}
        onOpenChange={(open) => {
          setRemoveConfirm((current) => ({ ...current, open }));
        }}
        copy={removeConfirmCopy(removeConfirm.ids, displayName)}
        pending={isBatchPending}
        confirmDisabled={!isActionable}
        onConfirm={handleRemove}
      />
    </div>
  );
}
