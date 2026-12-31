import {
  MediaItemDownloadCacheCheckRequestedEvent,
  MediaItemDownloadCacheCheckRequestedResponse,
} from "@repo/util-plugin-sdk/schemas/events/media-item.download.cache-check-requested.event";

import assert from "node:assert";

import { describeProvider } from "#message-queue/flows/process-media-item/steps/download/steps/find-valid-torrent/utilities/describe-provider.ts";
import { getPluginProviderList } from "#message-queue/flows/process-media-item/steps/download/steps/find-valid-torrent/utilities/get-plugin-provider-list.ts";
import { flow } from "#message-queue/flows/producer.ts";
import { runSingleJob } from "#message-queue/utilities/run-single-job.ts";
import { getPluginEventSubscribers } from "#state-machines/main-runner/utilities/get-plugin-event-subscribers.ts";
import { logger } from "#utilities/logger/logger.ts";

import type { JobContext } from "#message-queue/utilities/job-context.ts";
import type { ValidPluginMap } from "#types/plugins.ts";
import type { RivenPlugin } from "@repo/util-plugin-sdk";
import type { DebridFile } from "@repo/util-plugin-sdk/schemas/torrents/debrid-file";

/**
 * A downloader plugin, and the provider if it has any, that has a stream cached.
 */
export interface CachedStream {
  plugin: string;
  provider: string | null;
  files: DebridFile[];
}

export interface GetCachedStreamsInput {
  infoHashes: string[];
  plugins: ValidPluginMap;
  rivenContext: JobContext;
}

export interface CachedStreams {
  /**
   * Where each stream is cached, keyed by info hash in lower case. Streams that aren't cached anywhere are left out.
   */
  cachedOn: Map<string, CachedStream[]>;
  /**
   * Whether at least one downloader's cache was checked. If not, `cachedOn` says nothing about the streams.
   */
  isChecked: boolean;
}

/**
 * @returns The providers to check, or `null` if the providers couldn't be listed
 */
async function getProviders(plugin: RivenPlugin, pluginName: string) {
  if (!plugin.hooks["riven.media-item.download.provider-list-requested"]) {
    return [null];
  }

  try {
    const { providers } = await getPluginProviderList(pluginName);

    return providers;
  } catch (error) {
    logger.warn(`Failed to get the providers of ${pluginName}`, {
      err: error,
    });

    return null;
  }
}

/**
 * @returns The cached files of each info hash, or `null` if the cache couldn't be checked
 */
async function checkProviderCache(
  pluginName: string,
  provider: string | null,
  { infoHashes, rivenContext }: GetCachedStreamsInput,
) {
  try {
    // No job ID, as a finished job with the same ID would be returned instead of checking again
    const node = await flow.addPluginJob(
      MediaItemDownloadCacheCheckRequestedEvent,
      MediaItemDownloadCacheCheckRequestedResponse,
      `Find cached torrents for ${pluginName}${describeProvider("on", provider)}`,
      pluginName,
      { infoHashes, provider },
      { removeDependencyOnFailure: true },
      [],
      rivenContext,
    );

    return await runSingleJob(node.job);
  } catch (error) {
    logger.warn(
      `Failed to check the cache of ${pluginName}${describeProvider("on", provider)}`,
      { err: error },
    );

    return null;
  }
}

/**
 * Asks every downloader that can check its cache which of the streams it has cached,
 * on each of its providers that isn't rate limited. This is the check Riven makes before it downloads a stream.
 *
 * A downloader or provider whose check fails is left out, rather than failing the whole check.
 */
export async function getCachedStreams(
  input: GetCachedStreamsInput,
): Promise<CachedStreams> {
  const cachedOn = new Map<string, CachedStream[]>();

  if (input.infoHashes.length === 0) {
    return { cachedOn, isChecked: false };
  }

  const downloaders = getPluginEventSubscribers(
    "riven.media-item.download.requested",
    input.plugins,
  ).filter(
    ({ hooks }) => hooks["riven.media-item.download.cache-check-requested"],
  );

  const checks = await Promise.all(
    downloaders.map(async (plugin) => {
      const pluginName = plugin.name.description;

      assert.ok(pluginName);

      const providers = (await getProviders(plugin, pluginName)) ?? [];

      return Promise.all(
        providers.map(async (provider) => ({
          plugin: pluginName,
          provider,
          filesByInfoHash: await checkProviderCache(
            pluginName,
            provider,
            input,
          ),
        })),
      );
    }),
  );

  let isChecked = false;

  for (const { plugin, provider, filesByInfoHash } of checks.flat()) {
    if (!filesByInfoHash) {
      continue;
    }

    isChecked = true;

    for (const [infoHash, files] of Object.entries(filesByInfoHash)) {
      if (files.length === 0) {
        continue;
      }

      const key = infoHash.toLowerCase();

      cachedOn.set(key, [
        ...(cachedOn.get(key) ?? []),
        { plugin, provider, files },
      ]);
    }
  }

  return { cachedOn, isChecked };
}
