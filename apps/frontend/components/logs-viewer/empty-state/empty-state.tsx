export interface EmptyStateProps {
  message: string;
  actionText?: string;
  actionFn?: () => void;
}

/**
 * Placeholder message for an empty log view, with an optional action button.
 */
export function EmptyState({ message, actionText, actionFn }: EmptyStateProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center p-8">
      <p className="text-sm text-muted-foreground">{message}</p>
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
