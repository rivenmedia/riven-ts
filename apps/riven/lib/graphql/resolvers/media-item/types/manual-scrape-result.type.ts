import { JSONObjectResolver } from "graphql-scalars";
import { Field, Float, ID, Int, ObjectType } from "type-graphql";

import type { UUID } from "node:crypto";

@ObjectType({ description: "How one scraper plugin fared in a manual scrape." })
export class ScraperOutcome {
  @Field({ description: "The scraper plugin's name." })
  public plugin!: string;

  @Field()
  public succeeded!: boolean;

  @Field(() => Int, { description: "How many streams the scraper returned." })
  public streamCount!: number;

  @Field(() => String, { nullable: true })
  public error!: string | null;
}

@ObjectType({
  description: "A downloader plugin, and one of its providers if it has any.",
})
export class DownloaderProvider {
  @Field()
  public plugin!: string;

  @Field(() => String, { nullable: true })
  public provider!: string | null;
}

@ObjectType({
  description: "A stream that passed ranking in a manual scrape.",
})
export class RankedStream {
  @Field()
  public infoHash!: string;

  @Field()
  public rawTitle!: string;

  @Field(() => JSONObjectResolver)
  public parsedData!: Record<string, unknown>;

  @Field(() => Float)
  public rank!: number;

  @Field({ description: "Whether the media item is using this stream now." })
  public isActive!: boolean;

  @Field(() => [DownloaderProvider], {
    description: "The downloaders the stream is blacklisted on.",
  })
  public blacklistedOn!: DownloaderProvider[];

  @Field(() => [DownloaderProvider], {
    description:
      "The downloaders that have the stream cached. Riven only downloads cached streams, unless it attempts unknown downloads.",
  })
  public cachedOn!: DownloaderProvider[];

  @Field(() => [String], {
    description: "The scraper plugins that returned this stream.",
  })
  public foundBy!: string[];

  @Field({
    description:
      "Whether the stream was already stored on the media item from an earlier scrape.",
  })
  public previouslyFound!: boolean;
}

@ObjectType({
  description:
    "The streams that passed ranking in a manual scrape, in the order Riven would try them.",
})
export class ManualScrapeResult {
  @Field(() => ID)
  public mediaItemId!: UUID;

  @Field(() => Date)
  public scrapedAt!: Date;

  @Field(() => Date, {
    description: "When the streams can no longer be selected.",
  })
  public expiresAt!: Date;

  @Field(() => [ScraperOutcome])
  public scrapers!: ScraperOutcome[];

  @Field({
    description:
      "Whether at least one downloader's cache was checked. If not, `cachedOn` is empty for every stream.",
  })
  public isCacheChecked!: boolean;

  @Field({
    description:
      "Whether to show only the cached streams at first, from Riven's settings.",
  })
  public showCachedOnlyByDefault!: boolean;

  @Field(() => [RankedStream])
  public streams!: RankedStream[];
}
