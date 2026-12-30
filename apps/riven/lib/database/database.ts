import { AuthService } from "./services/auth/auth.service.ts";
import { CalendarService } from "./services/calendar/calendar.service.ts";
import { DownloaderService } from "./services/downloader/downloader.service.ts";
import { IndexerService } from "./services/indexer/indexer.service.ts";
import { ItemRequestService } from "./services/item-request/item-request.service.ts";
import { ManualScrapeService } from "./services/manual-scrape/manual-scrape.service.ts";
import { MediaEntryService } from "./services/media-entry/media-entry.service.ts";
import { MediaItemService } from "./services/media-item/media-item.service.ts";
import { PostProcessingService } from "./services/post-processing/post-processing.service.ts";
import { RankingProfileService } from "./services/ranking-profile/ranking-profile.service.ts";
import { RetryLibraryService } from "./services/retry-library/retry-library.service.ts";
import { ScraperService } from "./services/scraper/scraper.service.ts";
import { SettingsService } from "./services/settings/settings.service.ts";
import { StreamService } from "./services/stream/stream.service.ts";
import { SubtitlesService } from "./services/subtitles/subtitles.service.ts";
import { VfsService } from "./services/vfs/vfs.service.ts";

import type { EntityManager, MikroORM, Options } from "@mikro-orm/core";

export interface Database {
  orm: MikroORM;
  em: EntityManager;
}

export interface Services {
  authService: AuthService;
  calendarService: CalendarService;
  downloaderService: DownloaderService;
  indexerService: IndexerService;
  itemRequestService: ItemRequestService;
  manualScrapeService: ManualScrapeService;
  mediaEntryService: MediaEntryService;
  mediaItemService: MediaItemService;
  postProcessingService: PostProcessingService;
  rankingProfileService: RankingProfileService;
  retryLibraryService: RetryLibraryService;
  scraperService: ScraperService;
  settingsService: SettingsService;
  streamService: StreamService;
  subtitlesService: SubtitlesService;
  vfsService: VfsService;
}

// oxlint-disable-next-line init-declarations import/no-mutable-exports
export let database: Database;

// oxlint-disable-next-line init-declarations import/no-mutable-exports
export let services: Services;

export async function initORM(options: Partial<Options>) {
  // oxlint-disable-next-line typescript/no-unnecessary-condition
  if (database) {
    return {
      database,
      services,
    };
  }

  const { MikroORM } = await import("@mikro-orm/core");

  const orm = await MikroORM.init(options);

  // Save to cache before returning
  database = {
    orm,
    em: orm.em,
  };

  services = {
    authService: new AuthService(orm),
    calendarService: new CalendarService(orm),
    downloaderService: new DownloaderService(orm),
    indexerService: new IndexerService(orm),
    itemRequestService: new ItemRequestService(orm),
    manualScrapeService: new ManualScrapeService(orm),
    mediaEntryService: new MediaEntryService(orm),
    mediaItemService: new MediaItemService(orm),
    postProcessingService: new PostProcessingService(orm),
    rankingProfileService: new RankingProfileService(orm),
    retryLibraryService: new RetryLibraryService(orm),
    scraperService: new ScraperService(orm),
    settingsService: new SettingsService(orm),
    streamService: new StreamService(orm),
    subtitlesService: new SubtitlesService(orm),
    vfsService: new VfsService(orm),
  };

  return {
    database,
    services,
  };
}
