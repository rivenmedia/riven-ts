import Link from "next/link";
import { useId } from "react";

import { Field, FieldLabel } from "#components/_ui/field.tsx";
import { Progress } from "#components/_ui/progress.tsx";
import { StatusBadge } from "#components/media/status-badge/status-badge.tsx";
import { PortraitCard } from "#components/portrait-card/portrait-card.tsx";

import type { MediaItemState } from "@repo/util-plugin-sdk/dto/enums/media-item-state.enum";
import type { LinkProps } from "next/link";

export interface SeasonState {
  isRequested: boolean;
  state: MediaItemState;
  completedEpisodeCount: number;
}

export interface SeasonCardProps {
  title: string;
  posterUrl: string | null;
  episodeCount: number;
  /**
   * The season's details page.
   */
  href?: LinkProps<`/details/media/show/${string}`>["href"];
  /**
   * The state of the season's media item, if the season has been indexed.
   */
  season?: SeasonState | undefined;
}

/**
 * Season poster, optionally linking to the season's page, with its state
 * badge and completed episode progress, or an "Unrequested" badge if the
 * season hasn't been indexed.
 */
export function SeasonCard({
  title,
  posterUrl,
  episodeCount,
  href,
  season,
}: SeasonCardProps) {
  const progressId = useId();

  const card = (
    <PortraitCard
      title={title}
      image={posterUrl}
      className="
        w-28
        md:w-32
        lg:w-36
      "
      topRight={
        season ? (
          <StatusBadge isRequested={season.isRequested} state={season.state} />
        ) : (
          <StatusBadge isRequested={false} />
        )
      }
    />
  );

  return (
    <>
      {href ? (
        <Link
          href={href}
          className="
            block
            rounded-xl outline-none focus-visible:ring-2
            focus-visible:ring-primary
          "
        >
          {card}
        </Link>
      ) : (
        card
      )}
      {season && episodeCount > 0 && (
        <Field>
          <FieldLabel className="sr-only" id={progressId}>
            {title} progress
          </FieldLabel>
          <div className="mt-1.5 flex items-center gap-1.5 px-0.5">
            <Progress
              aria-labelledby={progressId}
              value={season.completedEpisodeCount}
              max={episodeCount}
            />
            <span className="font-mono text-[10px] text-muted-foreground">
              {season.completedEpisodeCount}/{episodeCount}
            </span>
          </div>
        </Field>
      )}
    </>
  );
}
