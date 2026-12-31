import { Authorized, FieldResolver, Resolver, Root } from "type-graphql";

import { CoreContext } from "#graphql/decorators/core-context.ts";

import {
  ScraperOutcome,
  DownloaderProvider,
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
@Resolver(() => DownloaderProvider)
export class DownloaderProviderResolver {
  @FieldResolver(() => String, { description })
  public displayName(
    @Root() { plugin }: DownloaderProvider,
    @CoreContext() { settingsManager }: CoreContext,
  ) {
    return settingsManager.getPluginTitle(plugin) ?? plugin;
  }
}
