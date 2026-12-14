import { Episode, Season } from "@repo/util-plugin-sdk/dto/entities";

import {
  Arg,
  Authorized,
  FieldResolver,
  Int,
  Query,
  Resolver,
  Root,
} from "type-graphql";

import { CoreContext } from "#graphql/decorators/core-context.ts";

@Authorized()
@Resolver(() => Episode)
export class EpisodeResolver {
  @Query(() => Episode, {
    description:
      "Fetches an episode by its TVDB ID, season number, and episode number. If season number is not provided, it will lookup using absolute episode numbering.",
    nullable: true,
  })
  public async episode(
    @CoreContext() { em }: CoreContext,
    @Arg("tvdbId", () => String) tvdbId: string,
    @Arg("episodeNumber", () => Int) episodeNumber: number,
    @Arg("seasonNumber", () => Int, { nullable: true })
    seasonNumber: number | null,
  ) {
    return em
      .getRepository(Episode)
      .findAbsoluteEpisode(tvdbId, episodeNumber, seasonNumber);
  }

  @FieldResolver(() => Season)
  public async season(@Root() episode: Episode) {
    return episode.season.loadOrFail();
  }

  @FieldResolver(() => Int)
  public seasonNumber(@Root() episode: Episode) {
    return episode.season.loadProperty("number");
  }

  @FieldResolver(() => [String])
  public async lookupKeys(@Root() episode: Episode) {
    const seasonNumber = await episode.season.loadProperty("number");

    const lookupKeys = [
      `abs:${episode.absoluteNumber.toString()}`,
      `${seasonNumber.toString()}:${episode.number.toString()}`,
    ];

    if (episode.imdbSeasonNumber != null && episode.imdbEpisodeNumber != null) {
      lookupKeys.push(
        `${episode.imdbSeasonNumber.toString()}:${episode.imdbEpisodeNumber.toString()}`,
      );
    }

    return lookupKeys;
  }

  @FieldResolver(() => Int)
  public expectedFileCount(@Root() episode: Episode) {
    return episode.getExpectedFileCount();
  }

  @FieldResolver(() => Int)
  public async show(@Root() episode: Episode) {
    return episode.show.loadOrFail();
  }
}
