import { AuthResolver } from "./auth/auth.resolver.ts";
import { CalendarResolver } from "./calendar/calendar.resolver.ts";
import { EpisodeResolver } from "./episode.resolver.ts";
import { FileSystemEntryResolver } from "./filesystem-entry/filesystem-entry.resolver.ts";
import { IndexerDataResolver } from "./indexer-data.resolver.ts";
import { IndexerEpisodeResolver } from "./indexer-episode.resolver.ts";
import { IndexerQueryResolver } from "./indexer-query.resolver.ts";
import { IndexerSeasonResolver } from "./indexer-season.resolver.ts";
import { InstanceResolver } from "./instance/instance.resolver.ts";
import { ItemRequestResolver } from "./item-request/item-request.resolver.ts";
import { MediaEntryResolver } from "./media-entry.resolver.ts";
import {
  ScraperOutcomeResolver,
  StreamBlacklistEntryResolver,
} from "./media-item/manual-scrape-plugin-names.resolver.ts";
import { ManualScrapeResolver } from "./media-item/manual-scrape.resolver.ts";
import { MediaItemResolver } from "./media-item/media-item.resolver.ts";
import { MovieResolver } from "./movie.resolver.ts";
import { QueueLiveResolver } from "./queue/queue-live.resolver.ts";
import { QueuePluginResolver } from "./queue/queue-plugin.resolver.ts";
import { QueueResolver } from "./queue/queue.resolver.ts";
import { RankingProfileResolver } from "./ranking-profile/ranking-profile.resolver.ts";
import { SeasonResolver } from "./season.resolver.ts";
import { SettingsResolver } from "./settings/settings.resolver.ts";
import { ShareLogsResolver } from "./share-logs.resolver.ts";
import { ShowResolver } from "./show.resolver.ts";
import { VfsResolver } from "./vfs/vfs.resolver.ts";

import type { Constructor } from "type-graphql";

export const resolvers = [
  MediaItemResolver,
  ManualScrapeResolver,
  ScraperOutcomeResolver,
  StreamBlacklistEntryResolver,
  MediaEntryResolver,
  EpisodeResolver,
  FileSystemEntryResolver,
  ItemRequestResolver,
  MovieResolver,
  SeasonResolver,
  ShareLogsResolver,
  ShowResolver,
  VfsResolver,
  IndexerDataResolver,
  IndexerQueryResolver,
  IndexerSeasonResolver,
  IndexerEpisodeResolver,
  AuthResolver,
  InstanceResolver,
  CalendarResolver,
  SettingsResolver,
  RankingProfileResolver,
  QueueResolver,
  QueueLiveResolver,
  QueuePluginResolver,
] as const satisfies Constructor<object>[];
