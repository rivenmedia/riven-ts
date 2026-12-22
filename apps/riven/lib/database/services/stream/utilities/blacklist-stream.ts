import { BlacklistedStream } from "@repo/util-plugin-sdk/dto/entities";

import { findCommonBlacklistItems } from "./find-common-blacklist-items.ts";

import type { EntityManager } from "@mikro-orm/core";
import type { UUID } from "node:crypto";

/**
 * Blacklists a stream for a media item and every item that shares it.
 *
 * An item may already have the stream blacklisted while it is still active, e.g. a failed season download
 * blacklists the stream for the episodes that are playing from it. Those records are kept as they are.
 */
export async function blacklistStream(
  em: EntityManager,
  mediaItemId: UUID,
  infoHash: string,
  plugin: string,
  provider: string | null,
) {
  const itemsToBlacklist = await findCommonBlacklistItems(
    em,
    mediaItemId,
    infoHash,
    plugin,
    provider,
  );

  const existingRecords = await em.find(
    BlacklistedStream,
    {
      mediaItem: { $in: itemsToBlacklist.map((item) => item.id) },
      stream: infoHash,
      plugin,
      provider,
    },
    // A tracked record without a provider has an incomplete primary key, so the next flush would insert it again
    { disableIdentityMap: true },
  );

  const alreadyBlacklistedIds = new Set(
    existingRecords.map((record) => record.mediaItem.id),
  );

  for (const item of itemsToBlacklist) {
    if (alreadyBlacklistedIds.has(item.id)) {
      continue;
    }

    em.create(BlacklistedStream, {
      mediaItem: item,
      stream: infoHash,
      plugin,
      provider,
    });
  }

  return {
    blacklistedItems: itemsToBlacklist,
    infoHash,
  };
}
