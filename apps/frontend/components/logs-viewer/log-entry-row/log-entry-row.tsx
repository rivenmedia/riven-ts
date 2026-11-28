import type { LogLevel } from "@repo/util-plugin-sdk/dto/enums/log-level.enum";

export interface LogEntryRowProps {
  log: {
    timestamp?: string | null;
    level: LogLevel;
    message?: string | null;
    source?: string | null;
  };
}

/**
 * One historical log entry showing timestamp, colour-coded level, source and
 * message.
 */
export function LogEntryRow({ log }: LogEntryRowProps) {
  const levelColors: Partial<Record<LogLevel, string>> = {
    error: "text-red-400",
    warn: "text-yellow-400",
    info: "text-green-400",
    debug: "text-blue-400",
  };

  const levelClassName = levelColors[log.level] ?? "text-foreground";

  return (
    <div
      className="
        border-b border-border/50 transition-colors
        last:border-b-0
        hover:bg-muted/20
      "
    >
      <div
        className="
          grid grid-cols-[auto_auto_auto_1fr] gap-x-3 p-2 font-mono text-xs
          text-foreground/90
        "
      >
        <span className="shrink-0 text-muted-foreground">
          {log.timestamp ?? ""}
        </span>
        <span
          className={`
            shrink-0 font-semibold uppercase
            ${levelClassName}
          `}
        >
          {log.level}
        </span>
        <span className="shrink-0 text-muted-foreground/70">
          {log.source ?? ""}
        </span>
        <span className="wrap-break-word whitespace-pre-wrap">
          {log.message ?? ""}
        </span>
      </div>
    </div>
  );
}
