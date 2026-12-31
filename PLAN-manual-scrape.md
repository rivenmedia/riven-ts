# Plan: Manual scraping

Issue: https://github.com/evo-de/riven-ts/issues/2. Upstream: https://github.com/rivenmedia/riven-ts/issues/97 ("[core] Add manual scraping", no description).

Branch: `feat/2-manual-scrape`, cut from `main` at `ad30a3d1`.

## Progress

Implemented on `feat/2-manual-scrape` (unpushed), on 2026-12-30.

- [x] U1. `manual-scrape` flow and shared `rankStreams()`. Commit `91ef7678`.
- [x] U2. Pinned download. Commit `bc669f51`.
- [x] U3. GraphQL API and `selectStream`. Commits `a27b8ee2`, `d14c2e4a` (plugin display names), `8ca7c203` (Knip).
- [x] U4. Frontend dialog. Commit `07918bcd`.
- [x] U5. End-to-end journeys. Commits `5ead2880`, `8919a90b` (the queues page counts 11 flow queues now).

Verified: the riven suite (1,345 tests), the frontend unit tests, the new story tests (34), the `e2e-manual-scrape`, media-details and queues integrated journeys against a real Riven, Knip, lint and formatting.

Deviations from the design below:

- **No BullMQ deduplication for manual scrapes.** A duplicate root job with children still adds the children, orphaned. `runManualScrape` shares an in-flight scrape per item in-process instead (Riven is one process).
- **Scraper outcomes and `foundBy` come from the flow tree** (`flow.getFlow`), because `parse-scrape-results` merges plugin results and drops plugin names. `parse-scrape-results` is unchanged.
- **Plugin display names.** `ScraperOutcome` and `StreamBlacklistEntry` resolve a `displayName` from the plugin's settings title, like the queues page.
- **Errors the user can act on** (`BAD_USER_INPUT`, `MANUAL_SCRAPE_EXPIRED`, `MANUAL_SCRAPE_TIMEOUT`) are returned by the server actions as data, because next-safe-action masks thrown errors.
- **Outline badges with an icon** mark failed scrapers and blacklisted streams. The destructive badge fails WCAG AA contrast (about 2.1:1) on the dark dialog.
- **`createMovieRequestHandlers`** takes a list of torrents and an optional scrape gate, so `e2e-manual-scrape` shares it with `e2e-movie-request` and `e2e-queues`.

Follow-up after trying it on a real instance (2026-12-31). Selecting an uncached stream reset a completed movie, and the pinned download then failed. The original design checked nothing before the reset, and the pin survived the retry:

- [x] **Check before downloading.** `selectStream` checks first that the stream is selectable (`getItemToSelectStreamFor`). Then `assertStreamIsDownloadable` checks that a downloader has it cached and that its cached files match the item. Only after that does Riven clear jobs and reset. `STREAM_UNAVAILABLE` leaves the item as it is. A stream that isn't cached passes when `attemptUnknownDownloads` is on (decision 6).
- [x] **The pin applies to one attempt.** The scrape step drops `pinnedInfoHash`, so the retry 30 minutes after a failed pinned download ranks automatically again. Decision 3 said this, but the job data kept the pin.
- [x] **Cache status in the dialog.** The manual scrape checks every ranked stream in one cache check per downloader provider (`getCachedStreams`, with fresh job IDs, because finished plugin jobs are kept for 6 hours). `RankedStream.cachedOn` and `ManualScrapeResult.isCacheChecked` carry the result. The dialog has a **Cached only** switch, a "Cached on …" badge and a count.
- [x] **Setting** `general.scraping.manualScrapeShowCachedOnly` (default on) sets the switch's starting position. It's server-wide, as Riven has no per-user preferences.
- `StreamBlacklistEntry` is now `DownloaderProvider`, shared by `blacklistedOn` and `cachedOn`.
- Fixed in passing: the GraphQL schema generator imported the manual scrape service, which loads settings, through the resolver. That broke the Docker build. The error class now has its own file.

Known issues outside this change:

- 95 story tests fail on visual snapshots against the local, gitignored baselines in `apps/frontend/__vis__/local` (from 2026-11-07). They fail the same way with `main`'s `.storybook/preview.tsx`.
- Contrast warnings in the existing `ErrorDisplay` (destructive text) and the Sonner success toast.

## Goal

A manager or admin opens a media item's details page (movie, show, season or episode) and clicks **Manual scrape**. Riven runs every scraper for that item straight away, then filters and ranks the results the same way automatic processing does. A dialog lists the **ranked streams**, in the order Riven would try them. Riven normally keeps this list to itself: it quietly downloads the first stream that works. The user picks one stream, and Riven downloads that stream for the item instead of choosing one itself.

Streams that the pipeline drops before or during ranking (unparseable titles, failed validation, trash, disabled resolutions) aren't shown.

### Non-goals

- Showing streams that fail parsing, validation or ranking, or explaining why they were dropped.
- Picking individual files inside a torrent, or mapping files to episodes by hand. File matching stays automatic (`map-items-to-files`).
- Pasting a magnet link or info hash by hand. Only ranked streams can be selected.
- Showing seeders or size. Scraper plugins only return `infoHash → raw title` (`MediaItemScrapeRequestedResponse`).
- Changing how automatic scraping behaves.

## How it works today

`process-media-item` runs `scrape → validate-scrape → download → validate-download`
(`apps/riven/lib/message-queue/flows/process-media-item/process-media-item.processor.ts`).

1. **Scrape.** Each scraper plugin returns `infoHash → raw title`. `parse-scrape-results` (sandboxed) parses each title and validates it against the item (`validate-torrent.ts`). The streams that pass are stored on the item.
2. **Rank.** `download-item.rank-streams` loads the item's streams, skips non-dubbed anime when `dubbedAnimeOnly` is on, ranks each title with the active ranking profile (`rtn.rankTorrent`, which throws for trash when `removeAllTrash` is on), drops disabled resolutions (`rtn.sortTorrents`), and sorts by rank, then resolution (`sortByRankAndResolution`).
3. **Find a valid torrent.** `find-valid-torrent` walks the ranked list in order. For each hash it tries every downloader plugin and provider, skipping blacklisted (item, hash, plugin, provider) combinations. It checks the cache, downloads, and validates the files. The first hash that passes wins.

The user only ever sees the winner (`activeStream`). The ranked list from step 2 is what this feature shows.

Other facts the design relies on:

- `MediaItemStateSubscriber` (`database/subscribers/media-item-state.subscriber.ts:385-439`) gives an item the state `scraped` only if it has at least one stream with **no** `BlacklistedStream` row. Otherwise the item is `indexed`, and `DownloaderService.getItemToDownload` refuses it. So selecting a blacklisted stream has to remove its blacklist rows.
- `MediaItem.reset()` and `resetMediaItem()` clear the active stream, all streams, filesystem entries and scrape counters, recursively through the item's children. `clearDeduplicationJob` → `removeJobTree` cancels and removes an item's `process-media-item` tree, including a scrape job that's waiting out a backoff.
- `persistDownloadResults` already handles shows and seasons with a pack. It sets the active stream on each matched episode and creates its media entries.
- A placeholder is already in place:
  - The `manual_scrape` value is in the `MediaItemAction` enum (`packages/util-plugin-sdk/lib/dto/enums/media-item-action.enum.ts`).
  - `mediaItemActionPermissions.manualScrape = { item: ["scrape"] }` exists. The `admin` and `manager` roles have it. `user` doesn't.
  - The toolbar has a disabled `<button>` and a commented-out Svelte `ItemManualScrape` (`apps/frontend/app/(protected)/details/media/[type]/[id]/_components/item-action-toolbar/item-action-toolbar.tsx:117-134`).
  - `availableActions` never offers `manual_scrape`.
- `ItemActionToolbar` is rendered on the movie/show, season and episode pages. So one action covers all four item types.
- Prior art: upstream branch `feat/manual-scraping` (`88d5f9d5`, June 2026, 157 commits behind `main`). It's a stub. Its processor is a `console.log`, and it has no listing or UI. It targets files that have since moved, so this plan doesn't build on it.

## Design

```
[Manual scrape] button
  └─ Dialog opens → server action manualScrape(itemId)
       └─ GraphQL mutation manualScrapeMediaItem(mediaItemId)  ← waits for the flow, 60 s timeout
            └─ flow "manual-scrape"            (main thread: merges, ranks, never persists)
                 └─ "scrape-item.parse-scrape-results" (sandboxed, unchanged)
                      └─ one plugin job per scraper  (riven.media-item.scrape.requested, as today)
            ← ManualScrapeResult { scrapers[], streams[] }, also cached in Redis for 30 min

[Use] on a row → confirm → server action selectStream(itemId, infoHash)
  └─ GraphQL mutation selectStream(mediaItemId, infoHash)
       1. clear the item's process-media-item job(s)   (cancels anything in flight)
       2. transaction: resetMediaItem → upsert Stream → add to item.streams → delete blacklist rows for that hash
       3. enqueueProcessMediaItem({ step: "download", fanOut: false, pinnedInfoHash })
            └─ download-item → find-valid-torrent with pinnedInfoHash (no rank-streams child)
                 → same plugin/provider/cache/file-validation path as today
```

The main rule: **the manual view and the automatic pipeline rank with the same code.** The ranking body of `rank-streams.processor.ts` moves into a shared `rankStreams()` utility that both call. The dialog's order is then exactly the order `find-valid-torrent` would try.

### GraphQL shape

```graphql
type Mutation {
  "Runs every scraper for the item now and returns the ranked streams, in the order Riven would try them. Doesn't change the item."
  manualScrapeMediaItem(mediaItemId: ID!): ManualScrapeResult! # @RequirePermissions(manualScrape)

  "Makes Riven download this stream for the item, replacing what it has now."
  selectStream(mediaItemId: ID!, infoHash: ID!): MediaItem! # @RequirePermissions(manualScrape)
}

type ManualScrapeResult {
  mediaItemId: ID!
  scrapedAt: DateTime!
  expiresAt: DateTime! # selectStream must be called before this
  scrapers: [ScraperOutcome!]! # { plugin: String!, succeeded: Boolean!, streamCount: Int!, error: String }
  streams: [RankedStream!]! # Riven's automatic order
}

type RankedStream {
  infoHash: ID!
  rawTitle: String!
  parsedData: JSONObject!
  rank: Int!
  isActive: Boolean!
  blacklistedOn: [BlacklistEntry!]! # { plugin: String!, provider: String }
  foundBy: [String!]! # scraper plugin names
  previouslyFound: Boolean! # already stored on the item from an earlier scrape
}
```

A stream's position in `streams` is its automatic position, so there's no separate field for it.

## Implementation units

Each unit is one commit. U2 and U3 depend on U1. U4 depends on U3's schema.

### U1. `manual-scrape` flow

- Extract the ranking body of `rank-streams.processor.ts` (dubbed-anime check, `rtn.rankTorrent`, `rtn.sortTorrents`, `sortByRankAndResolution`) into `.../rank-streams/utilities/rank-streams.ts`. Both `rank-streams.processor.ts` and the new flow call it. Behaviour doesn't change, and the existing `rank-streams` specs must still pass.
- Extract the plugin child-job builder from `enqueueScrapeItem` into a shared helper rather than copying it.
- New `apps/riven/lib/message-queue/flows/manual-scrape/`:
  - `manual-scrape.schema.ts`: `createFlowSchema("manual-scrape", { context: JobContext.required({ mediaItemId: true }), input: { id }, children: ParseScrapeResultsSandboxedJob output, output: ManualScrapeResult })`.
  - `enqueue-manual-scrape.ts`: `manual-scrape → parse-scrape-results → plugin jobs`, with `attempts: 1`. It deduplicates on `manual-scrape-${id}` so a double submit reuses the job that's already running.
  - `manual-scrape.processor.ts`: merges the parsed results with the item's stored streams (`previouslyFound`) and calls `rankStreams`. It gets `foundBy` and the scraper outcomes from the plugin jobs (grandchildren, via `flow.getFlow`), looks up the item's blacklist rows in one query, flags the active stream, writes the cache and returns the result. It **doesn't** touch `scrapedAt`, `scrapedTimes`, `failedScrapeAttempts` or `item.streams`.
- Register the flow in `message-queue/flows/index.ts` (`Flow` union and `FlowHandlers`) and in `state-machines/main-runner/index.ts` (`createFlowWorker`). Add the queue to the frontend queue fixtures if the queues page needs it.
- Cache: `redisCache.set("manual-scrape:${id}", JSON.stringify({ streams: { [hash]: rawTitle }, expiresAt }), { ttl: 1800 })`. `redisCache` only stores strings, so parse the value with a zod schema when reading it. It's an `ErrorsAreMissesCache`, so a Redis error reads as "expired", and the user is asked to scrape again.
- Tests: the processor ranks fresh and stored streams together in the same order as `rank-streams`; trash, disabled resolutions and stored blacklisted-everywhere streams are handled the way `rank-streams` handles them; scraper failures are reported; the item isn't changed.

### U2. Pinned download

- `process-media-item.schema.ts`: add `pinnedInfoHash: z.hash("sha1").optional()` to the input. The processor passes it to `enqueueDownloadItem`.
- `enqueue-download-item.ts`: when `pinnedInfoHash` is set, build `find-valid-torrent` **without** the `rank-streams` child and pass it `pinnedInfoHash`.
- `find-valid-torrent.schema.ts` and `.processor.ts`: add a `pinnedInfoHash` input. When it's set, `infoHashes = [pinnedInfoHash]` and the "no ranked streams" `UnrecoverableError` is skipped. The blacklist, cache, download and file-validation steps stay the same. If the pinned stream fails, Riven doesn't fall back to another stream (decision 3).
- Tests: the pinned hash is attempted even when it isn't the top-ranked stream, there's no fallback, and a dead torrent still gets blacklisted.

### U3. GraphQL API and `selectStream`

- New `database/services/manual-scrape/manual-scrape.service.ts`, registered in `services`:
  - `getCachedResult(id)` and `cacheResult(id, result)`.
  - `selectStream(itemId, infoHash)`, `@Transactional`:
    1. Load the item. Assert that it's requested and isn't `unreleased`.
    2. Find the raw title in the cache, or failing that in the item's stored streams. If neither has it, throw a `ManualScrapeExpiredError` ("Scrape again").
    3. Run `resetMediaItem(em, item)`.
    4. Upsert the `Stream` with `{ infoHash, parsedData: parse(rawTitle) }` and add it to `item.streams`.
    5. Delete the `BlacklistedStream` rows for that hash on the item **and its descendants** (decision 2).
    6. Return the item.
- Resolver: `graphql/resolvers/media-item/manual-scrape.resolver.ts`, plus types in `graphql/resolvers/media-item/types/`.
  - `manualScrapeMediaItem`: `enqueueManualScrape`, then `runSingleJob(job, 60_000)`. A timeout returns a GraphQL error saying the scrape is still running.
  - `selectStream`:
    1. Clear the `process-media-item` jobs for the item, and for a season or show, for its seasons and episodes too (`process-item-request/utilities/clear-processing-jobs.ts`). This must happen **before** the transaction, so an in-flight download can't write results after the reset.
    2. Run `manualScrapeService.selectStream`.
    3. Run `enqueueProcessMediaItem({ id, step: "download", fanOut: false, pinnedInfoHash })`.
- `media-item.resolver.ts` `availableActions`: add `manual_scrape` for requested items that aren't `unreleased`. The existing permission filter already hides it from `user`.
- Regenerate `apps/riven/schema.graphql` and the typegen files.
- Add the terms **Ranked stream** and **Pinned stream** to `GLOSSARY.md`.
- Tests:
  - Resolver auth: `user` gets `UNAUTHORIZED`, `manager` is allowed.
  - `availableActions` offers `manual_scrape` to a manager.
  - `selectStream` resets the item, stores the stream, clears blacklist rows, enqueues a pinned job, and rejects an unknown or expired hash.
  - The state becomes `scraped` for a movie, an episode, a season and a show. Season and show states are derived, so check this rather than assume it.

### U4. Frontend dialog

Before editing any file, follow `AGENTS.md`: invoke `component-docs`, `write-stories`, `test-stories` and `ui-review`. Scaffold components with `pnpm turbo gen frontend-component`.

New folder `apps/frontend/app/(protected)/details/media/[type]/[id]/_components/item-action-toolbar/actions/manual-scrape/`:

- `_mutations/manual-scrape.mutation.ts` and `_mutations/select-stream.mutation.ts` (and their generated `*.typegen.ts`).
- `_actions/manual-scrape.action.ts` and `_actions/select-stream.action.ts`: `permissionActionClient.metadata({ permissions: { item: ["scrape"] } }).bindArgsSchemas([UUID])`, the same pattern as `blacklist-active-stream.action.ts`.
- `manual-scrape-action.tsx` (client component): a secondary `Button` with the lucide `Search` icon labelled "Manual scrape". It opens a wide `Dialog` and runs `manualScrape` when the dialog opens.
- A ranked stream list with these columns:
  - Position (`#1`, `#2`, …).
  - Raw title, with badges for resolution, quality, codec, HDR, audio, languages and season/episode coverage.
  - Rank.
  - Flags: Active, and "Blacklisted on RealDebrid via …".
  - A "Use" button.
  - Below `md`, each row collapses into a card.
- A search input filters by raw title.
- Header: a summary line ("18 ranked streams"), one chip per scraper outcome ("Comet failed: timeout"), and a "Scrape again" button.
- A confirm `AlertDialog` in the style of `BaseItemAction`. It lists the warnings that apply:
  - The stream was blacklisted on X. Selecting it clears that.
  - The selection replaces the current download, and for a season or show, every episode in it.
  - On success it shows a toast, closes both dialogs and calls `router.refresh()`.
- `item-action-toolbar.tsx`: replace the placeholder with the new action. Render it only when `availableActions.has("manual_scrape")` and the media item ID exists.
- States to build, each with a story: loading, results, no ranked streams, scrape error with retry, selection pending, selection error, and expired results. Mock the server actions with `sb.mock` in `.storybook/preview.tsx` and `mocked(action)` in each story, the way the queue actions are mocked.

### U5. End-to-end journey

- A new scenario, `e2e-manual-scrape`, seeds a requested movie. Its scraper handler returns several valid titles and one trash title. A debrid handler serves the chosen hash.
- Add `manualScrape` fixtures to `journeyFixtures` in `@repo/util-e2e`, and add the scenario name to `mockScenarioNames`.
- In `apps/frontend/tests/media-details.integrated.spec.ts`:
  - `signedInAs: "manager"` opens the dialog, sees the ranked streams in order and no trash title, selects the second one, confirms, and sees the movie complete with that stream.
  - `signedInAs: "user"` sees no Manual scrape button.

### Verification

- `turbo lint`, `turbo test --continue`, `pnpm format:check` and `pnpm knip`. The riven tests need `redis-server` on `PATH`.
- Story tests through the `test-stories` skill, not a `package.json` script.

## Decisions (recommended defaults, confirmed on 2026-12-30)

1. **Who can use it:** anyone with `item: ["scrape"]`, which today means managers and admins.
2. **Blacklisted streams can be selected.** Ranking doesn't look at the blacklist, so a ranked stream can be blacklisted on some downloaders. Selecting one deletes that hash's blacklist rows on the item and its descendants, after a warning in the confirm dialog. This is required: a blacklisted-only stream leaves the item `indexed`, and the download step refuses it.
3. **No fallback when the pinned stream fails.** The item keeps only that stream, and the failure shows up in its state and the download-error event. The user can pick another stream or use Reset. The pin isn't stored: a later retry goes back to automatic ranking.
4. **The scrape runs synchronously** inside the mutation, with a 60 s timeout and a 30-minute Redis cache.
5. **Selection always resets the item first**, with the same scope as the existing Reset action. For a show, that includes completed episodes. The confirm dialog says so.
6. **Uncached torrents follow `attemptUnknownDownloads`.**

## Risks

- **Scraper rate limits.** Every manual scrape spends the scrapers' rate-limit budget. Deduplicating per item reduces this.
- **Long scrapes.** Slow scrapers can make the 60 s timeout fire before the scrape finishes. The flow keeps running and still writes the cache.
- **Concurrent processing.** If clearing the jobs and the reset aren't ordered correctly, an in-flight download can write its results after the reset. U3 clears the jobs first, and that ordering needs its own test.
