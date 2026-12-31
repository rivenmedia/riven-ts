import { CircleSlash, Zap } from "lucide-react";

import { Badge } from "#components/_ui/badge.tsx";
import { Button } from "#components/_ui/button.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#components/_ui/table.tsx";

import { describeStream } from "../_utilities/describe-stream.ts";

import type { ManualScrapeMediaItemMutation } from "../_mutations/manual-scrape.mutation.typegen.ts";

export type RankedStream =
  ManualScrapeMediaItemMutation["manualScrapeMediaItem"]["streams"][number];

export interface RankedStreamRow {
  /**
   * Where the stream comes in the order Riven tries the streams, from 1.
   */
  position: number;
  stream: RankedStream;
}

export interface RankedStreamTableProps {
  rows: RankedStreamRow[];
  /**
   * Each scraper's display name, by plugin name.
   */
  scraperNames: ReadonlyMap<string, string>;
  onSelect: (stream: RankedStream) => void;
}

function describeSource(
  { foundBy, previouslyFound }: RankedStream,
  scraperNames: ReadonlyMap<string, string>,
) {
  if (foundBy.length > 0) {
    return `Found by ${foundBy.map((plugin) => scraperNames.get(plugin) ?? plugin).join(", ")}`;
  }

  return previouslyFound ? "From an earlier scrape" : null;
}

/**
 * The streams that passed ranking, each with what it contains, where it's cached, and a button to download it.
 */
export function RankedStreamTable({
  rows,
  scraperNames,
  onSelect,
}: RankedStreamTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-12">Order</TableHead>
          <TableHead>Stream</TableHead>
          <TableHead
            className="
              hidden text-right
              sm:table-cell
            "
          >
            Rank
          </TableHead>
          <TableHead className="w-0">
            <span className="sr-only">Action</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ position, stream }) => {
          const source = describeSource(stream, scraperNames);

          return (
            <TableRow key={stream.infoHash}>
              <TableCell className="align-top text-muted-foreground tabular-nums">
                #{position}
              </TableCell>
              <TableCell className="align-top whitespace-normal">
                <p className="font-mono text-xs break-all">{stream.rawTitle}</p>
                <ul aria-label="Details" className="mt-2 flex flex-wrap gap-1">
                  {stream.isActive && (
                    <li>
                      <Badge>Active</Badge>
                    </li>
                  )}
                  {stream.cachedOn.map(({ plugin, displayName, provider }) => (
                    <li key={`cached-${plugin}-${provider ?? ""}`}>
                      <Badge variant="outline">
                        <Zap data-icon="inline-start" />
                        Cached on {displayName}
                        {provider ? ` (${provider})` : ""}
                      </Badge>
                    </li>
                  ))}
                  {stream.blacklistedOn.map(
                    ({ plugin, displayName, provider }) => (
                      <li key={`blacklisted-${plugin}-${provider ?? ""}`}>
                        <Badge variant="outline">
                          <CircleSlash data-icon="inline-start" />
                          Blacklisted on {displayName}
                          {provider ? ` (${provider})` : ""}
                        </Badge>
                      </li>
                    ),
                  )}
                  {describeStream(stream.parsedData).map((label, index) => (
                    <li key={`${index.toString()}-${label}`}>
                      <Badge variant="secondary">{label}</Badge>
                    </li>
                  ))}
                </ul>
                {source && (
                  <p className="mt-2 text-xs text-muted-foreground">{source}</p>
                )}
              </TableCell>
              <TableCell
                className="
                  hidden text-right align-top tabular-nums
                  sm:table-cell
                "
              >
                {stream.rank.toLocaleString()}
              </TableCell>
              <TableCell className="text-right align-top">
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Use stream #${position.toString()}`}
                  onClick={() => {
                    onSelect(stream);
                  }}
                >
                  Use
                </Button>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
