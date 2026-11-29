import { formatCount } from "../../../../../_utilities/format.ts";
import { CodeBlock } from "../code-block/code-block.tsx";

import type { JobDetail } from "../../../../../_types/job-queue.ts";

export interface JobLogsProps {
  logs: JobDetail["logs"];
  locale: string;
}

/** "2 lines", or how many of them Riven sent when it left the earliest out. */
function countLabel(shown: number, total: number, locale: string) {
  const shownLabel = formatCount(shown, locale);

  if (total > shown) {
    return `Showing the last ${shownLabel} of ${formatCount(total, locale)} lines`;
  }

  return `${shownLabel} ${shown === 1 ? "line" : "lines"}`;
}

/** A job's log lines, with their count. */
export function JobLogs({ logs: { lines, total }, locale }: JobLogsProps) {
  return (
    <section
      aria-labelledby="job-logs-heading"
      className="bg-card flex min-w-0 flex-col gap-3 rounded-xl border p-5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="job-logs-heading" className="text-base font-semibold">
          Logs
        </h2>
        <span className="text-muted-foreground text-xs">
          {countLabel(lines.length, total, locale)}
        </span>
      </div>
      {lines.length > 0 ? (
        <CodeBlock label="Log lines">{lines.join("\n")}</CodeBlock>
      ) : (
        <p className="text-muted-foreground text-sm">
          This job hasn&apos;t logged anything.
        </p>
      )}
    </section>
  );
}
