export interface SectionHeadingProps {
  title: string;
}

/** Accent-barred heading for sections of the media details page. */
export function SectionHeading({ title }: SectionHeadingProps) {
  return (
    <div className="mb-4 flex items-center gap-3">
      <div
        className="
          h-6 w-1 rounded-full bg-primary
          shadow-[0_0_10px_rgba(var(--primary),0.5)]
        "
      />
      <h2
        className="
          text-xl font-bold tracking-tight text-foreground drop-shadow-md
        "
      >
        {title}
      </h2>
    </div>
  );
}
