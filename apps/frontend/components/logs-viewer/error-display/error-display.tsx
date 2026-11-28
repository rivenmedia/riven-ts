export interface ErrorDisplayProps {
  errorMessage: string;
  retryAction: () => void;
  buttonText?: string;
}

/**
 * Error panel shown when logs fail to load, with the error message and a retry
 * button.
 */
export function ErrorDisplay({
  errorMessage,
  retryAction,
  buttonText = "Try Again",
}: ErrorDisplayProps) {
  return (
    <div
      className="
      rounded-lg border border-destructive/20 bg-destructive/10 p-6
    "
    >
      <h3 className="mb-3 text-lg font-semibold text-destructive">
        Error Loading Logs
      </h3>
      <pre
        className="
          mb-4 overflow-x-auto rounded-sm border bg-destructive/5 p-3 font-mono
          text-sm text-destructive/80
        "
      >
        {errorMessage}
      </pre>
      <button
        className="
          rounded-lg bg-primary px-4 py-2 font-medium text-primary-foreground
          transition-colors
          hover:bg-primary/90
        "
        onClick={retryAction}
        type="button"
      >
        {buttonText}
      </button>
    </div>
  );
}
