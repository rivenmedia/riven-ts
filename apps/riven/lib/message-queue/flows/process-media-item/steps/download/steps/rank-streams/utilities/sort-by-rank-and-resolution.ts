import { normalizeResolution } from "@repo/util-plugin-sdk/schemas/media/preferred-resolution";
import { ResolutionRank } from "@repo/util-rank-torrent-name";

import type { PreferredResolution } from "@repo/util-plugin-sdk/schemas/media/preferred-resolution";
import type { RankedResult } from "@repo/util-rank-torrent-name";

export const sortByRankAndResolution = (
  a: RankedResult,
  b: RankedResult,
  preferredResolution?: PreferredResolution | null,
) => {
  const resA = normalizeResolution(a.data.resolution);
  const resB = normalizeResolution(b.data.resolution);
  const matchA = resA === preferredResolution;
  const matchB = resB === preferredResolution;

  if (matchA !== matchB) {
    return matchA ? -1 : 1;
  }

  if (a.rank !== b.rank) {
    return b.rank - a.rank;
  }

  return ResolutionRank[resB] - ResolutionRank[resA];
};
