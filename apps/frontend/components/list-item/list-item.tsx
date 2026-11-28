"use client";

import { cn } from "cn";
import Link from "next/link";
import { useMemo } from "react";

import { Badge } from "#components/_ui/badge.tsx";
import { PortraitCard } from "#components/portrait-card/portrait-card.tsx";
import { useCardSelection } from "#components/providers/card-selection-provider.tsx";

import type { IndexerData } from "#app/_types/__generated__/graphql.ts";
import type { LinkProps } from "next/link";
import type { SetOptional } from "type-fest";

interface ListItemProps extends Pick<
  React.HTMLAttributes<HTMLDivElement>,
  "className"
> {
  mediaItem: SetOptional<
    Pick<
      IndexerData,
      "id" | "title" | "posterUrl" | "type" | "year" | "isRequestable"
    >,
    "isRequestable"
  >;
  badge?: {
    text: string;
    variant: string;
  };
  isSelectable?: boolean;
  href?: LinkProps<`/details/media/${string}/${string}`>["href"];
}

const notRequestableBadge = {
  text: "Not requestable",
  variant: "default",
} as const satisfies ListItemProps["badge"];

/**
 * Poster card for a media item, linking to its details page. Can be selected
 * when inside `CardSelectionProvider`.
 */
export function ListItem({
  className,
  badge,
  mediaItem,
  isSelectable = false,
  href,
}: ListItemProps) {
  const cardSelectionContext = useCardSelection();

  // Items that can't be requested (e.g. shows without a TVDB ID) have no details page to link to
  const isRequestable = mediaItem.isRequestable !== false;
  const resolvedBadge =
    badge ?? (isRequestable ? undefined : notRequestableBadge);

  if (isSelectable && !cardSelectionContext) {
    throw new Error(
      "ListItem must be used within a CardSelectionProvider when isSelectable is true",
    );
  }

  // Normalize type for different indexers
  const normalisedType = useMemo(() => {
    if (mediaItem.type === "show") {
      return "tv";
    }

    return mediaItem.type;
  }, [mediaItem.type]);

  const subtitle = useMemo(() => {
    const parts = [];

    if ([mediaItem.type, normalisedType].includes("tv")) {
      parts.push("TV");
    } else if ([mediaItem.type, normalisedType].includes("movie")) {
      parts.push("Movie");
    } else if ([mediaItem.type, normalisedType].includes("person")) {
      parts.push("Person");
    } else if ([mediaItem.type, normalisedType].includes("company")) {
      parts.push("Studio");
    }

    if (mediaItem.year) {
      parts.push(mediaItem.year);
    }

    return parts.join(" • ") || null;
  }, [mediaItem.type, mediaItem.year, normalisedType]);

  const containerClasses = cn(
    `
      group relative block w-full rounded-xl ring-offset-2
      outline-none focus-visible:ring-2
      focus-visible:ring-primary
    `,
    className,
  );

  function renderCardContent() {
    const badgeVariantClasses: Record<string, string> = {
      success: "bg-green-600/90 text-white border-0",
      error: "bg-red-600/90 text-white border-0",
      default: "bg-yellow-600/90 text-white border-0",
    };

    return (
      <PortraitCard
        title={mediaItem.title}
        subtitle={subtitle}
        image={mediaItem.posterUrl ?? null}
        {...(isSelectable &&
          cardSelectionContext && {
            isSelectable: true,
            isSelected: cardSelectionContext.selectedItems.has(mediaItem.id),
            onSelectToggle: () => {
              cardSelectionContext.toggleItemSelection(mediaItem.id);
            },
          })}
        topRight={
          resolvedBadge && (
            <Badge
              className={cn(
                `
                  border-white/10 px-2 py-0.5 text-[10px] shadow-sm
                  backdrop-blur-md
                `,
                badgeVariantClasses[resolvedBadge.variant] ??
                  badgeVariantClasses["default"],
              )}
            >
              {resolvedBadge.text}
            </Badge>
          )
        }
      />
    );
  }

  if (href && isRequestable) {
    return (
      <Link href={href} className={containerClasses}>
        {renderCardContent()}
      </Link>
    );
  }

  return (
    <div aria-disabled="true" tabIndex={-1} className={containerClasses}>
      {renderCardContent()}
    </div>
  );
}
