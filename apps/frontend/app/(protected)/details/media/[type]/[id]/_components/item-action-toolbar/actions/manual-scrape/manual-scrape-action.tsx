"use client";

import { RefreshCw, Search, TriangleAlert } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useRouter } from "next/navigation";
import { startTransition, useId, useState } from "react";
import { toast } from "sonner";

import { Badge } from "#components/_ui/badge.tsx";
import { Button } from "#components/_ui/button.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "#components/_ui/dialog.tsx";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "#components/_ui/input-group.tsx";
import { Label } from "#components/_ui/label.tsx";
import { Skeleton } from "#components/_ui/skeleton.tsx";
import { Switch } from "#components/_ui/switch.tsx";
import { EmptyState } from "#components/empty-state/empty-state.tsx";
import { ErrorDisplay } from "#components/error-display/error-display.tsx";

import { manualScrape } from "./_actions/manual-scrape.action.ts";
import { selectStream } from "./_actions/select-stream.action.ts";
import { ConfirmStreamSelection } from "./_components/confirm-stream-selection.tsx";
import { RankedStreamTable } from "./_components/ranked-stream-table.tsx";

import type { MediaItemType } from "#app/_types/__generated__/graphql.ts";
import type {
  RankedStream,
  RankedStreamRow,
} from "./_components/ranked-stream-table.tsx";
import type { ManualScrapeMediaItemMutation } from "./_mutations/manual-scrape.mutation.typegen.ts";

export interface ManualScrapeActionProps {
  mediaItemId: string;
  title: string;
  mediaType: MediaItemType;
}

type ManualScrapeResult =
  ManualScrapeMediaItemMutation["manualScrapeMediaItem"];

function ScrapingStreams() {
  return (
    <output aria-label="Scraping" className="flex flex-col gap-3">
      <p className="text-muted-foreground">
        Scraping with every scraper. This can take up to a minute.
      </p>
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} className="h-14 w-full" />
      ))}
    </output>
  );
}

function describeScraper({
  displayName,
  succeeded,
  streamCount,
  error,
}: ManualScrapeResult["scrapers"][number]) {
  if (succeeded) {
    return `${displayName}: ${streamCount.toLocaleString()} found`;
  }

  return error ? `${displayName} failed: ${error}` : `${displayName} failed`;
}

interface ScrapeResultsProps {
  result: ManualScrapeResult;
  onScrapeAgain: () => void;
  onSelect: (stream: RankedStream) => void;
}

function ScrapeResults({
  result,
  onScrapeAgain,
  onSelect,
}: ScrapeResultsProps) {
  const cachedOnlyId = useId();
  const [query, setQuery] = useState("");
  const [isCachedOnly, setIsCachedOnly] = useState(
    result.isCacheChecked && result.showCachedOnlyByDefault,
  );

  const scraperNames = new Map(
    result.scrapers.map(({ plugin, displayName }) => [plugin, displayName]),
  );

  const normalisedQuery = query.trim().toLowerCase();
  const rows = result.streams
    .map<RankedStreamRow>((stream, index) => ({
      position: index + 1,
      stream,
    }))
    .filter(({ stream }) => !isCachedOnly || stream.cachedOn.length > 0)
    .filter(({ stream }) =>
      stream.rawTitle.toLowerCase().includes(normalisedQuery),
    );
  const cachedCount = result.streams.filter(
    ({ cachedOn }) => cachedOn.length > 0,
  ).length;

  const renderNoRows = () => {
    if (isCachedOnly && cachedCount === 0) {
      return (
        <EmptyState
          message="None of the ranked streams is cached"
          description="Riven only downloads streams that your downloaders have cached. Show every ranked stream to see the others."
          actionText="Show all streams"
          actionFn={() => {
            setIsCachedOnly(false);
          }}
        />
      );
    }

    return (
      <EmptyState
        message={`No ${isCachedOnly ? "cached " : ""}streams match “${query.trim()}”`}
      />
    );
  };

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">
          {result.streams.length === 1
            ? "1 ranked stream"
            : `${result.streams.length.toLocaleString()} ranked streams`}
        </p>
        {result.streams.length > 0 && (
          <p className="text-muted-foreground">
            {result.isCacheChecked
              ? `${cachedCount.toLocaleString()} cached`
              : "Couldn't check which are cached"}
          </p>
        )}
        <ul aria-label="Scrapers" className="flex flex-wrap gap-1">
          {result.scrapers.map((scraper) => (
            <li key={scraper.plugin}>
              <Badge
                variant="outline"
                className="max-w-full"
                title={describeScraper(scraper)}
              >
                {!scraper.succeeded && (
                  <TriangleAlert data-icon="inline-start" />
                )}
                <span className="truncate">{describeScraper(scraper)}</span>
              </Badge>
            </li>
          ))}
        </ul>
      </div>
      {result.streams.length === 0 ? (
        <EmptyState
          message="No streams passed ranking"
          description="None of the streams the scrapers found match the active ranking profile."
          actionText="Scrape again"
          actionFn={onScrapeAgain}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <InputGroup className="min-w-48 flex-1">
              <InputGroupInput
                aria-label="Search streams"
                placeholder="Search streams…"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
            </InputGroup>
            {result.isCacheChecked && (
              <div className="flex items-center gap-2">
                <Switch
                  id={cachedOnlyId}
                  checked={isCachedOnly}
                  onCheckedChange={setIsCachedOnly}
                />
                <Label htmlFor={cachedOnlyId}>Cached only</Label>
              </div>
            )}
            <Button variant="outline" onClick={onScrapeAgain}>
              <RefreshCw />
              Scrape again
            </Button>
          </div>
          <div className="min-h-0 overflow-y-auto">
            {rows.length > 0 ? (
              <RankedStreamTable
                rows={rows}
                scraperNames={scraperNames}
                onSelect={onSelect}
              />
            ) : (
              renderNoRows()
            )}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Scrapes the media item with every scraper, shows the streams that pass ranking,
 * and lets the user pick the one Riven downloads.
 */
export function ManualScrapeAction({
  mediaItemId,
  title,
  mediaType,
}: ManualScrapeActionProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [streamToSelect, setStreamToSelect] = useState<RankedStream | null>(
    null,
  );

  const scrape = useAction(manualScrape.bind(null, mediaItemId));

  const select = useAction(selectStream.bind(null, mediaItemId), {
    onSuccess({ data }) {
      setStreamToSelect(null);

      if (data.status === "failed") {
        toast.error(data.message);

        return;
      }

      toast.success(`Downloading the selected stream for “${title}”`);
      setIsOpen(false);
      router.refresh();
    },
    onError() {
      toast.error("Failed to select the stream.");
    },
  });

  const scrapeAgain = () => {
    scrape.execute();
  };

  const renderBody = () => {
    const { data } = scrape.result;

    if (scrape.isIdle || scrape.isPending) {
      return <ScrapingStreams />;
    }

    if (!data) {
      return (
        <ErrorDisplay
          title="Couldn't scrape"
          errorMessage="Something went wrong while scraping. Riven's logs have the details."
          buttonText="Scrape again"
          retryAction={scrapeAgain}
        />
      );
    }

    if (data.status === "failed") {
      return (
        <ErrorDisplay
          title="Couldn't scrape"
          errorMessage={data.message}
          buttonText="Scrape again"
          retryAction={scrapeAgain}
        />
      );
    }

    return (
      <ScrapeResults
        result={data.result}
        onScrapeAgain={scrapeAgain}
        onSelect={setStreamToSelect}
      />
    );
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);

        if (open) {
          scrape.execute();
        } else {
          startTransition(scrape.reset);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Search />
          Manual scrape
        </Button>
      </DialogTrigger>
      <DialogContent
        className="
          max-h-[90vh] grid-rows-[auto_minmax(0,1fr)] border border-white/10
          bg-zinc-950/95 backdrop-blur-2xl
          sm:max-w-4xl
        "
      >
        <DialogHeader>
          <DialogTitle>Manual scrape: {title}</DialogTitle>
          <DialogDescription>
            The streams that passed ranking, in the order Riven would try them.
            Pick one for Riven to download instead.
          </DialogDescription>
        </DialogHeader>
        {renderBody()}
        <ConfirmStreamSelection
          stream={streamToSelect}
          title={title}
          mediaType={mediaType}
          isExecuting={select.isPending}
          onConfirm={() => {
            if (streamToSelect) {
              select.execute({ infoHash: streamToSelect.infoHash });
            }
          }}
          onCancel={() => {
            setStreamToSelect(null);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
