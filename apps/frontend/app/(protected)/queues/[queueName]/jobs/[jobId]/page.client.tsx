"use client";

import { GitBranch, TriangleAlert } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { JobStateBadge } from "../../../_components/job-state-badge/job-state-badge.tsx";
import { LiveControls } from "../../../_components/live-controls/live-controls.tsx";
import {
  LiveDataRegion,
  isLive,
} from "../../../_components/live-data-region/live-data-region.tsx";
import { JOB_LIVE } from "../../../_data/job-live.subscription.ts";
import { toJobDetail } from "../../../_data/map-queue-data.ts";
import { useLiveView } from "../../../_hooks/use-live-view.ts";
import { useNow } from "../../../_hooks/use-now.ts";
import { getQueueDisplayName } from "../../../_utilities/queue-display-name.ts";
import { jobHref, queueHref } from "../../../_utilities/queue-routes.ts";
import { removeJobs } from "../../_actions/remove-jobs.action.ts";
import { retryJobs } from "../../_actions/retry-jobs.action.ts";
import {
  catchThrownErrors,
  showActionError,
  showBatchResult,
} from "../../_utilities/action-toasts.ts";
import { isTopLevelJob } from "../../_utilities/job-columns.ts";
import { FlowTree } from "./_components/flow-tree/flow-tree.tsx";
import { JobDataTabs } from "./_components/job-data-tabs/job-data-tabs.tsx";
import { JobFailure } from "./_components/job-failure/job-failure.tsx";
import { JobHeaderActions } from "./_components/job-header-actions/job-header-actions.tsx";
import { JobLogs } from "./_components/job-logs/job-logs.tsx";
import { JobSummary } from "./_components/job-summary/job-summary.tsx";
import { MediaItemCard } from "./_components/media-item-card/media-item-card.tsx";

import type { JobDetail, QueueSummary } from "../../../_types/job-queue.ts";

export interface JobPageProps {
  job: JobDetail;
  queue: QueueSummary;
  /** Whether the reader holds the queue manage permission. */
  canManage: boolean;
  /** ISO 8601. The server's time when it rendered the page. Relative times and durations start from it. */
  serverNow: string;
  locale: string;
}

// Wrapped once, so `useAction` gets the same function on every render
const retryJobsSafely = catchThrownErrors(retryJobs);
const removeJobsSafely = catchThrownErrors(removeJobs);

const copyLink = async () => {
  try {
    await navigator.clipboard.writeText(globalThis.location.href);

    toast.success("Link copied");
  } catch {
    toast.error("Couldn't copy the link");
  }
};

/** One job: its failure, logs, data, summary and flow. */
export function JobPage({
  job: initialJob,
  queue,
  canManage,
  serverNow,
  locale,
}: JobPageProps) {
  const router = useRouter();
  const [isUpdatesPaused, setIsUpdatesPaused] = useState(false);
  const now = useNow(serverNow);
  // `null` once a snapshot says the job was deleted
  const initial: JobDetail | null = initialJob;
  const { value: liveJob, liveStatus } = useLiveView({
    subscription: JOB_LIVE,
    // From the route, so a live change never resubscribes
    variables: { queueName: queue.name, jobId: initialJob.id },
    initial,
    serverNow,
    paused: isUpdatesPaused,
    select: ({ jobLive }) =>
      jobLive.__typename === "JobSnapshot"
        ? {
            kind: "snapshot",
            value: jobLive.job ? toJobDetail(jobLive.job) : null,
          }
        : { kind: "unavailable" },
  });
  // A deleted job keeps showing the last data the page had for it (D30)
  const [lastJob, setLastJob] = useState(initialJob);

  if (liveJob && liveJob !== lastJob) {
    setLastJob(liveJob);
  }

  const job = liveJob ?? lastJob;
  const isDeleted = liveJob === null;
  const displayName = getQueueDisplayName(queue.name);
  const isActionable = isLive(liveStatus) && !isDeleted;
  const isTopLevel = isTopLevelJob(job);

  const { executeAsync: executeRetry } = useAction(retryJobsSafely, {
    onSuccess({ data }) {
      showBatchResult("retry", data);
    },
    onError: showActionError,
  });
  const { executeAsync: executeRemove } = useAction(removeJobsSafely, {
    onSuccess({ data }) {
      showBatchResult("remove", data);

      if (data.failed.length === 0) {
        router.push(queueHref(queue.name));
      }
    },
    onError: showActionError,
  });
  // The job's ID and queue come from the route, so they never change while an action runs
  const actionInput = { queueName: queue.name, jobIds: [initialJob.id] };

  return (
    <div
      className="
        flex flex-col gap-6 p-4
        md:p-8
      "
    >
      <header className="flex flex-col gap-3">
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/queues" className="hover:underline">
                Queues
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href={queueHref(queue.name)} className="hover:underline">
                {displayName}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-foreground">
              Job #{job.id}
            </li>
          </ol>
        </nav>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">
                Job <span className="font-mono">#{job.id}</span>
              </h1>
              <JobStateBadge state={job.state} />
            </div>
            <p className="text-sm">
              {job.mediaItem?.title ?? job.name}{" "}
              <span className="text-muted-foreground">in</span>{" "}
              <span className="font-mono text-xs">{queue.name}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LiveControls
              status={liveStatus}
              isUpdatesPaused={isUpdatesPaused}
              onUpdatesPausedChange={setIsUpdatesPaused}
            />
            <JobHeaderActions
              jobId={job.id}
              queueLabel={displayName}
              canRetry={isTopLevel && job.state === "failed"}
              canRemove={isTopLevel && job.state !== "active"}
              canManage={canManage}
              disabled={!isActionable}
              onRetry={async () => executeRetry(actionInput)}
              onRemove={async () => executeRemove(actionInput)}
              onCopyLink={() => {
                void copyLink();
              }}
            />
          </div>
        </div>
      </header>
      {isDeleted ? (
        <div
          role="alert"
          className="
            flex items-start gap-3 rounded-lg border border-amber-700/50
            bg-amber-700/10 p-4
          "
        >
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-4.5 shrink-0 text-amber-300"
          />
          <div>
            <p className="font-medium">
              This job was deleted after you opened this page.
            </p>
            <p className="text-sm text-muted-foreground">
              Someone may have removed or cleaned it, or Riven deleted it as
              part of its automatic clean-up of old jobs.
            </p>
          </div>
        </div>
      ) : null}
      {job.parent ? (
        <div
          role="note"
          className="
            flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4
            py-3
          "
        >
          <GitBranch
            aria-hidden="true"
            className="size-4.5 text-muted-foreground"
          />
          <p className="min-w-60 flex-1 text-sm">
            Part of a flow. Act on its top-level job instead.
          </p>
          <Link
            href={jobHref(job.flow.queueName, job.flow.id)}
            className="
              font-mono text-xs
              hover:underline
            "
          >
            {job.flow.queueName} #{job.flow.id}
          </Link>
        </div>
      ) : null}
      <LiveDataRegion status={liveStatus} locale={locale} isDimmed={isDeleted}>
        <div className="flex flex-wrap items-start gap-5">
          <div className="flex min-w-0 flex-[2_1_520px] flex-col gap-5">
            {job.state === "failed" ? (
              <JobFailure
                reason={job.failedReason}
                stacktrace={job.stacktrace}
              />
            ) : null}
            <JobLogs logs={job.logs} locale={locale} />
            <section
              aria-label="Job data"
              className="min-w-0 rounded-xl border bg-card p-5"
            >
              <JobDataTabs
                data={job.data}
                returnValue={job.returnValue}
                state={job.state}
              />
            </section>
          </div>
          <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-5">
            <JobSummary job={job} now={now} locale={locale} />
            {job.mediaItem ? <MediaItemCard mediaItem={job.mediaItem} /> : null}
            <section
              aria-labelledby="job-flow-heading"
              className="
                flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-5
              "
            >
              <h2 id="job-flow-heading" className="text-base font-semibold">
                Flow
              </h2>
              <FlowTree
                root={job.flow}
                currentJobId={job.id}
                currentQueueName={job.queueName}
              />
            </section>
          </div>
        </div>
      </LiveDataRegion>
    </div>
  );
}
