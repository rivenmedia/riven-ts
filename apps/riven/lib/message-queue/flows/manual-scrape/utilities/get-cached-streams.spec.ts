import { DataSourceMap } from "@repo/util-plugin-sdk";

import { faker } from "@faker-js/faker";
import { expect, vi } from "vitest";

import { it as baseIt } from "#__tests__/test-context.ts";

import { getCachedStreams } from "./get-cached-streams.ts";

import type { ValidPluginMap } from "#types/plugins.ts";
import type { DebridFile } from "@repo/util-plugin-sdk/schemas/torrents/debrid-file";
import type { Job } from "bullmq";

interface CacheCheckJobData {
  infoHashes: string[];
  provider: string | null;
}

const file = {
  name: "Movie.2024.1080p.mkv",
  size: 123_456_789,
  path: "/Movie.2024.1080p.mkv",
  link: "https://example.com/Movie.2024.1080p.mkv",
} satisfies DebridFile;

const it = baseIt.extend("plugins", async () => {
  const { plugin: testPlugin } = await import("@repo/plugin-test");

  const plugins: ValidPluginMap = new Map([
    [
      testPlugin.name,
      { config: testPlugin, dataSources: new DataSourceMap(), status: "valid" },
    ],
  ]);

  return plugins;
});

it("checks every stream at once on each provider, and lists where each stream is cached", async ({
  createPluginWorker,
  plugins,
}) => {
  const [cachedEverywhere, cachedOnTorbox, uncached] = Array.from(
    { length: 3 },
    () => faker.git.commitSha(),
  );

  expect.assert(cachedEverywhere && cachedOnTorbox && uncached);

  createPluginWorker(
    "riven.media-item.download.provider-list-requested",
    "@repo/plugin-test",
    vi.fn().mockResolvedValue({
      providers: ["torbox", "realdebrid"],
      rateLimitedProviders: {},
    }),
  );

  const cacheCheck = vi.fn<(job: Job<CacheCheckJobData>) => Promise<unknown>>(
    async ({ data: { provider } }) =>
      Promise.resolve({
        [cachedEverywhere]: [file],
        [cachedOnTorbox]: provider === "torbox" ? [file] : [],
      }),
  );

  createPluginWorker(
    "riven.media-item.download.cache-check-requested",
    "@repo/plugin-test",
    cacheCheck,
  );

  const { cachedOn, isChecked } = await getCachedStreams({
    infoHashes: [cachedEverywhere, cachedOnTorbox, uncached],
    plugins,
    rivenContext: {},
  });

  expect(isChecked).toBe(true);
  expect(cacheCheck).toHaveBeenCalledTimes(2);
  expect(
    cacheCheck.mock.calls.map(([job]) => job.data.infoHashes),
  ).toStrictEqual([
    [cachedEverywhere, cachedOnTorbox, uncached],
    [cachedEverywhere, cachedOnTorbox, uncached],
  ]);

  expect(
    cachedOn
      .get(cachedEverywhere)
      ?.map(({ provider }) => provider)
      .toSorted(),
  ).toStrictEqual(["realdebrid", "torbox"]);
  expect(cachedOn.get(cachedOnTorbox)).toStrictEqual([
    { plugin: "@repo/plugin-test", provider: "torbox", files: [file] },
  ]);
  expect(cachedOn.has(uncached)).toBe(false);
});

it("checks again rather than reusing an earlier check of the same streams", async ({
  createPluginWorker,
  plugins,
}) => {
  const infoHash = faker.git.commitSha();

  createPluginWorker(
    "riven.media-item.download.provider-list-requested",
    "@repo/plugin-test",
    vi
      .fn()
      .mockResolvedValue({ providers: ["torbox"], rateLimitedProviders: {} }),
  );

  const cacheCheck = vi
    .fn<() => Promise<unknown>>()
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({ [infoHash]: [file] });

  createPluginWorker(
    "riven.media-item.download.cache-check-requested",
    "@repo/plugin-test",
    cacheCheck,
  );

  const input = { infoHashes: [infoHash], plugins, rivenContext: {} };

  const first = await getCachedStreams(input);
  const second = await getCachedStreams(input);

  expect(first.cachedOn.has(infoHash)).toBe(false);
  expect(second.cachedOn.has(infoHash)).toBe(true);
});

it("reports that nothing was checked when every cache check fails", async ({
  createPluginWorker,
  plugins,
}) => {
  createPluginWorker(
    "riven.media-item.download.provider-list-requested",
    "@repo/plugin-test",
    vi
      .fn()
      .mockResolvedValue({ providers: ["torbox"], rateLimitedProviders: {} }),
  );

  createPluginWorker(
    "riven.media-item.download.cache-check-requested",
    "@repo/plugin-test",
    vi.fn().mockRejectedValue(new Error("TorBox is unreachable")),
  );

  await expect(
    getCachedStreams({
      infoHashes: [faker.git.commitSha()],
      plugins,
      rivenContext: {},
    }),
  ).resolves.toStrictEqual({ cachedOn: new Map(), isChecked: false });
});

it("checks nothing when there are no streams", async ({ plugins }) => {
  await expect(
    getCachedStreams({ infoHashes: [], plugins, rivenContext: {} }),
  ).resolves.toStrictEqual({ cachedOn: new Map(), isChecked: false });
});
