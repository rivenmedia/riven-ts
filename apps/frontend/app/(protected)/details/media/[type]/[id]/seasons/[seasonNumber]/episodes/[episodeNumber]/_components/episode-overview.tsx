import { cn } from "cn";
import { ChevronRight, Mountain } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import React, { Suspense } from "react";

import { fly } from "#components/_animations/fly.ts";
import { ErrorFallback } from "#components/error-fallback/error-fallback.tsx";

import { ItemActionToolbar } from "../../../../../_components/item-action-toolbar/item-action-toolbar.tsx";
import { formatEpisodeDetails } from "../../../_utilities/format-episode-details.ts";
import { formatSeasonTitle } from "../../../_utilities/format-season-title.ts";
import { EpisodeStateBadge } from "./episode-state-badge.tsx";

import type { GetSeasonQuery } from "../../../_queries/get-season.query.typegen.ts";

type Season = NonNullable<GetSeasonQuery["tmdbItem"]["season"]>;

interface EpisodeOverviewProps {
  show: Pick<GetSeasonQuery["tmdbItem"], "id" | "title">;
  episode: Season["episodes"][number];
}

export function EpisodeOverview({ show, episode }: EpisodeOverviewProps) {
  const seasonNumber = episode.seasonNumber.toString();
  const details = [
    `S${seasonNumber.padStart(2, "0")}E${episode.number.toString().padStart(2, "0")}`,
    ...formatEpisodeDetails(episode),
  ];

  return (
    <div
      className="
        grid grid-cols-1 gap-4
        lg:grid-cols-[auto_1fr] lg:gap-6
      "
    >
      <div
        className={cn(
          `
            relative hidden aspect-video w-80 items-center justify-center
            overflow-hidden rounded-xl bg-muted text-muted-foreground shadow-2xl
            delay-50 animation-duration-400
            lg:flex
            xl:w-96
          `,
          fly,
        )}
      >
        {episode.posterUrl ? (
          <Image
            alt=""
            src={episode.posterUrl}
            className="object-cover"
            fill
            sizes="384px"
          />
        ) : (
          <Mountain size={32} strokeWidth={1} />
        )}
      </div>
      <div className="flex flex-col gap-5">
        <nav
          aria-label="Breadcrumb"
          className={cn("delay-75 animation-duration-400", fly)}
        >
          <ol
            className="
              flex flex-wrap items-center gap-1 text-sm font-medium
              text-muted-foreground
            "
          >
            <li>
              <Link
                href={`/details/media/show/${show.id}`}
                className="
                  transition-colors
                  hover:text-foreground
                "
              >
                {show.title}
              </Link>
            </li>
            <li aria-hidden>
              <ChevronRight size={14} />
            </li>
            <li>
              <Link
                href={`/details/media/show/${show.id}/seasons/${seasonNumber}`}
                className="
                  transition-colors
                  hover:text-foreground
                "
              >
                {formatSeasonTitle(episode.seasonNumber)}
              </Link>
            </li>
          </ol>
        </nav>
        <div
          className={cn(
            "flex flex-wrap items-center gap-3 delay-100 animation-duration-400",
            fly,
          )}
        >
          <h1
            className="
              text-3xl font-black tracking-tight text-foreground drop-shadow-md
              sm:text-4xl
              lg:text-5xl
            "
          >
            {episode.title}
          </h1>
          <div className="flex flex-col">
            <ErrorFallback message="Failed to load episode state.">
              <Suspense fallback={null}>
                <EpisodeStateBadge
                  className="inline-block h-8 px-3 py-1.5 text-sm font-medium"
                  showId={show.id}
                  seasonNumber={episode.seasonNumber}
                  episodeNumber={episode.number}
                  large
                />
              </Suspense>
            </ErrorFallback>
          </div>
        </div>
        <ErrorFallback message="Failed to load item action toolbar.">
          <ItemActionToolbar
            title={episode.title}
            externalId={show.id}
            mediaType="episode"
            episodeNumber={episode.number}
            seasonNumber={episode.seasonNumber}
          />
        </ErrorFallback>
        <div
          className={cn(
            `
              flex items-center gap-x-2.5 text-sm text-muted-foreground
              delay-200 animation-duration-400
            `,
            fly,
          )}
        >
          {details.map((detail, i) => (
            <React.Fragment key={detail}>
              <span>{detail}</span>
              {i < details.length - 1 && <span className="text-border">•</span>}
            </React.Fragment>
          ))}
        </div>
        {episode.overview && (
          <p
            className={cn(
              `
                max-w-4xl text-base/relaxed text-muted-foreground delay-250
                animation-duration-400
              `,
              fly,
            )}
          >
            {episode.overview}
          </p>
        )}
      </div>
    </div>
  );
}
