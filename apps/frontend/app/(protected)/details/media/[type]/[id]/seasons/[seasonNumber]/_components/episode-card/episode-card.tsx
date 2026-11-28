import { Mountain } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { StatusBadge } from "#components/media/status-badge/status-badge.tsx";

import { formatEpisodeDetails } from "../../_utilities/format-episode-details.ts";

import type { IndexerEpisode } from "#app/_types/__generated__/graphql.ts";
import type { MediaItemState } from "@repo/util-plugin-sdk/dto/enums/media-item-state.enum";
import type { LinkProps } from "next/link";

export interface EpisodeState {
  isRequested: boolean;
  state: MediaItemState;
}

export interface EpisodeCardProps {
  episode: Pick<
    IndexerEpisode,
    "number" | "title" | "overview" | "airDate" | "runtime" | "posterUrl"
  >;
  href: LinkProps<`/details/media/show/${string}`>["href"];
  /**
   * The state of the episode's media item, if the episode has been indexed.
   */
  state?: EpisodeState | undefined;
}

/**
 * Episode row with its still, number, title, air date, runtime and overview,
 * linking to the episode's details page.
 */
export function EpisodeCard({ episode, href, state }: EpisodeCardProps) {
  const details = formatEpisodeDetails(episode);

  return (
    <Link
      href={href}
      className="
        group flex gap-4 rounded-xl p-2 transition-colors outline-none
        hover:bg-muted/40
        focus-visible:ring-2 focus-visible:ring-primary
        md:gap-6
      "
    >
      <div
        className="
          relative flex aspect-video w-32 shrink-0 items-center justify-center
          overflow-hidden rounded-lg bg-muted text-muted-foreground
          sm:w-44
          md:w-56
        "
      >
        {episode.posterUrl ? (
          <Image
            alt=""
            src={episode.posterUrl}
            loading="lazy"
            className="
              object-cover transition-transform duration-700 ease-out
              group-hover:scale-105
            "
            fill
            sizes="(max-width: 640px) 128px, (max-width: 768px) 176px, 224px"
          />
        ) : (
          <Mountain size={24} strokeWidth={1} />
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5 py-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="leading-tight font-semibold text-foreground">
            <span className="mr-2 font-mono text-sm text-muted-foreground">
              {episode.number}.
            </span>
            {episode.title}
          </h3>
          {state ? (
            <StatusBadge isRequested={state.isRequested} state={state.state} />
          ) : (
            <StatusBadge isRequested={false} />
          )}
        </div>
        {details.length > 0 && (
          <p className="text-xs text-muted-foreground">{details.join(" • ")}</p>
        )}
        {episode.overview && (
          <p className="line-clamp-2 text-sm/relaxed text-muted-foreground">
            {episode.overview}
          </p>
        )}
      </div>
    </Link>
  );
}
