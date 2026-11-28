export interface LoadingSpinnerProps {
  message: string;
}

/** Centred spinner with a loading message. */
export function LoadingSpinner({ message }: LoadingSpinnerProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center p-8">
      <div
        className="
          mx-auto mb-4 size-8 animate-spin rounded-full border-2 border-primary
          border-t-transparent
        "
      />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
