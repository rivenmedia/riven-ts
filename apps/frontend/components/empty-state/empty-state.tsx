export interface EmptyStateProps {
  message: string;
  description?: string;
  actionText?: string;
  actionFn?: () => void;
}

/**
 * Placeholder message for an empty view, with an optional action button.
 */
export function EmptyState({
  message,
  description,
  actionText,
  actionFn,
}: EmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center p-8">
      <p className="text-sm text-muted-foreground">{message}</p>
      {description && (
        <p className="mt-1 max-w-sm text-center text-xs text-muted-foreground">
          {description}
        </p>
      )}
      {actionText && actionFn && (
        <button
          className="
            mt-4 rounded-lg bg-primary/10 px-4 py-2 text-sm font-medium
            text-primary transition-colors
            hover:bg-primary/20
          "
          onClick={actionFn}
          type="button"
        >
          {actionText}
        </button>
      )}
    </div>
  );
}
