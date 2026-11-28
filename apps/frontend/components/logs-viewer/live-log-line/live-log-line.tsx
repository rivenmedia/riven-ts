export interface LiveLogLineProps {
  line: string;
}

/** One raw line in the live log stream. */
export function LiveLogLine({ line }: LiveLogLineProps) {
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
          p-2 font-mono text-xs wrap-break-word whitespace-pre-wrap
          text-foreground/90
        "
      >
        {line}
      </div>
    </div>
  );
}
