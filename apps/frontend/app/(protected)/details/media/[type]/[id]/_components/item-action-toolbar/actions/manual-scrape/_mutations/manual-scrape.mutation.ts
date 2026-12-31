import { gql } from "@apollo/client";

import type {
  ManualScrapeMediaItemMutation,
  ManualScrapeMediaItemMutationVariables,
} from "./manual-scrape.mutation.typegen";
import type { TypedDocumentNode } from "@apollo/client";

export const MANUAL_SCRAPE_MEDIA_ITEM: TypedDocumentNode<
  ManualScrapeMediaItemMutation,
  ManualScrapeMediaItemMutationVariables
> = gql`
  mutation ManualScrapeMediaItem($id: ID!) {
    manualScrapeMediaItem(mediaItemId: $id) {
      scrapedAt
      expiresAt
      scrapers {
        plugin
        displayName
        succeeded
        streamCount
        error
      }
      isCacheChecked
      showCachedOnlyByDefault
      streams {
        infoHash
        rawTitle
        parsedData
        rank
        isActive
        blacklistedOn {
          plugin
          displayName
          provider
        }
        cachedOn {
          plugin
          displayName
          provider
        }
        foundBy
        previouslyFound
      }
    }
  }
`;
