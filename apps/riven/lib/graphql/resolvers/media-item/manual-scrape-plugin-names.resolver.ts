import { Authorized, FieldResolver, Resolver, Root } from "type-graphql";

import { CoreContext } from "#graphql/decorators/core-context.ts";

import {
  ScraperOutcome,
  StreamBlacklistEntry,
} from "./types/manual-scrape-result.type.ts";

const description = "The plugin's title, or its name when it has none.";

@Authorized()
@Resolver(() => ScraperOutcome)
export class ScraperOutcomeResolver {
  @FieldResolver(() => String, { description })
  public displayName(
    @Root() { plugin }: ScraperOutcome,
    @CoreContext() { settingsManager }: CoreContext,
  ) {
    return settingsManager.getPluginTitle(plugin) ?? plugin;
  }
}

@Authorized()
@Resolver(() => StreamBlacklistEntry)
export class StreamBlacklistEntryResolver {
  @FieldResolver(() => String, { description })
  public displayName(
    @Root() { plugin }: StreamBlacklistEntry,
    @CoreContext() { settingsManager }: CoreContext,
  ) {
    return settingsManager.getPluginTitle(plugin) ?? plugin;
  }
}
