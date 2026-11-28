import { cn } from "cn";
import { Check, Mountain } from "lucide-react";
import Image from "next/image";

import { Checkbox } from "#components/_ui/checkbox.tsx";

export interface PortraitCardProps extends Pick<
  React.HTMLAttributes<HTMLDivElement>,
  "className"
> {
  title: string;
  subtitle?: string | null;
  image: string | null | undefined;
  isSelectable?: boolean;
  isSelected?: boolean;
  onSelectToggle?: () => void;
  topRight?: React.ReactNode;
  showContent?: boolean;
}

/**
 * Poster-ratio card with an image, title/subtitle overlay, optional top-right
 * slot and selection checkbox.
 */
export function PortraitCard({
  image,
  title,
  className,
  isSelected,
  isSelectable = false,
  onSelectToggle,
  showContent = true,
  subtitle,
  topRight,
}: PortraitCardProps) {
  function renderImage() {
    if (!image) {
      return (
        <div
          className="
            flex size-full items-center justify-center bg-muted
            text-muted-foreground
          "
        >
          <Mountain size={32} strokeWidth={1} />
        </div>
      );
    }

    return (
      <>
        <Image
          alt={title}
          src={image}
          loading="lazy"
          className={cn(
            `
              size-full object-cover transition-transform duration-700 ease-out
              will-change-transform
              group-hover:scale-110
            `,
            isSelected ? "scale-105 opacity-40 grayscale-[0.5]" : "opacity-100",
          )}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
        />
        <div
          className="
            absolute inset-0 bg-linear-to-t from-black/90 via-black/50
            to-transparent opacity-90 transition-opacity duration-500
            group-hover:opacity-100
          "
        />
        <div
          className="
            absolute inset-0 bg-linear-to-t from-primary/20 via-transparent
            to-transparent opacity-0 transition-opacity duration-500
            group-hover:opacity-100
          "
        />
      </>
    );
  }

  function renderSelectButton() {
    return (
      <Checkbox
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();

          onSelectToggle?.();
        }}
        className={cn(
          `
            absolute top-3 left-3 z-30 flex size-6 items-center justify-center
            rounded-full border transition-all duration-200
          `,
          isSelected
            ? "scale-110 border-primary bg-primary text-primary-foreground"
            : `
              border-white/30 bg-black/20 opacity-0
              group-hover:opacity-100
              hover:border-white/50 hover:bg-black/40
            `,
        )}
        checked={isSelected ?? false}
        aria-label="Select item"
        aria-checked={isSelected}
        type="button"
      >
        {isSelected && <Check className="size-3" strokeWidth={3} />}
      </Checkbox>
    );
  }

  function renderTopRightSlot() {
    return (
      <div
        className="
          absolute top-3 right-3 z-20 transition-transform duration-300
        "
      >
        {topRight}
      </div>
    );
  }

  function renderContent() {
    return (
      <div
        className="
          absolute inset-x-0 bottom-0 z-20 p-4 transition-transform duration-300
          group-hover:-translate-y-1
        "
      >
        <h3
          className="
            line-clamp-2 leading-tight font-bold text-balance text-white
            drop-shadow-md
          "
        >
          {title}
        </h3>

        {subtitle && (
          <p className="mt-1 line-clamp-1 text-xs font-medium text-zinc-300/90">
            {subtitle}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        `
          group relative aspect-2/3 w-full overflow-hidden rounded-xl bg-card
          text-left shadow-sm ring-1 ring-border transition-all duration-500
          hover:shadow-2xl hover:shadow-black/50 hover:ring-primary/30
        `,
        isSelected &&
          "shadow-[0_0_30px_rgba(var(--primary),0.3)] ring-2 ring-primary",
        className,
      )}
    >
      {renderImage()}
      {isSelectable && renderSelectButton()}
      {topRight && renderTopRightSlot()}
      {showContent && renderContent()}
    </div>
  );
}
