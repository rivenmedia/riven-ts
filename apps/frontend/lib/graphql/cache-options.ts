import type { InMemoryCacheConfig } from "@apollo/client";

export const cacheOptions = {
  possibleTypes: {
    MediaItem: ["Movie", "Show", "Season", "Episode"],
    ShowLikeMediaItem: ["Show", "Season", "Episode"],
    MediaItemUnion: ["Movie", "Show", "Season", "Episode"],
  },
  typePolicies: {
    // A job's ID is only unique within its queue
    QueueJob: { keyFields: ["queueName", "id"] },
    QueueJobDetail: { keyFields: ["queueName", "id"] },
    JobFlowEntry: { keyFields: ["queueName", "id"] },
    JobParent: { keyFields: ["queueName", "id"] },
    TmdbIndexerData: {
      keyFields: ["type", "id"],
    },
  },
} satisfies InMemoryCacheConfig;
