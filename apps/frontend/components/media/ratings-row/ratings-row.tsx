import { cn } from "cn";
import Image from "next/image";

import { fly } from "#components/_animations/fly.ts";

import type { Rating } from "#app/_types/__generated__/graphql.ts";

export interface RatingsRowProps {
  scores: Map<string, Rating> | null;
  loading: boolean;
}

/**
 * Row of external rating scores linking to each source, with a loading
 * skeleton.
 */
export function RatingsRow({ loading, scores }: RatingsRowProps) {
  if (loading) {
    return (
      <div className="flex gap-4">
        {[1, 2, 3].map((i) => (
          <div className="h-6 w-14 animate-pulse rounded-sm bg-muted" key={i} />
        ))}
      </div>
    );
  }

  if (!scores) {
    return null;
  }

  return (
    <div
      className={cn(
        "flex items-center gap-5 delay-300 animation-duration-400",
        fly,
      )}
    >
      {[...scores.entries()].map(([key, score]) => (
        <a
          key={key}
          href={score.url}
          target="_blank"
          rel="external noopener noreferrer"
          className="
            inline-flex items-center gap-2 text-muted-foreground
            transition-colors
            hover:text-foreground
          "
        >
          {score.logo && (
            <Image
              src={`/rating-logos/${score.logo}`}
              alt={`${key} logo`}
              className="size-6 object-contain"
              width={24}
              height={24}
            />
          )}
          <span className="text-base font-semibold">{score.score}</span>
        </a>
      ))}
    </div>
  );
}
