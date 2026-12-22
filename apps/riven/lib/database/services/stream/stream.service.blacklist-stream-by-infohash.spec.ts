import { BlacklistedStream } from "@repo/util-plugin-sdk/dto/entities";

import { expect } from "vitest";

import { it } from "#__tests__/test-context.ts";

it("creates a BlacklistedStream for the given infohash/provider/plugin combination", async ({
  services: { streamService },
  completedMovieContext: {
    completedMovie,
    streams: [, stream],
  },
}) => {
  expect.assert(stream);

  await streamService.blacklistStreamByInfoHash(
    completedMovie.id,
    stream.infoHash,
    "test-plugin",
    "test-provider",
  );

  const updatedBlacklistedStreams =
    await completedMovie.blacklistedStreams.loadItems({ refresh: true });

  expect(updatedBlacklistedStreams).toHaveLength(1);

  expect.assert(updatedBlacklistedStreams[0]);

  expect(updatedBlacklistedStreams[0].stream.infoHash).toBe(stream.infoHash);

  expect(updatedBlacklistedStreams[0].plugin).toBe("test-plugin");
  expect(updatedBlacklistedStreams[0].provider).toBe("test-provider");
});

it("allows provider to be null when creating the BlacklistedStream record", async ({
  services: { streamService },
  completedMovieContext: {
    completedMovie,
    streams: [stream],
  },
}) => {
  expect.assert(stream);

  await streamService.blacklistStreamByInfoHash(
    completedMovie.id,
    stream.infoHash,
    "test-plugin",
    null,
  );

  const updatedBlacklistedStreams =
    await completedMovie.blacklistedStreams.loadItems({ refresh: true });

  expect(updatedBlacklistedStreams).toHaveLength(1);

  expect.assert(updatedBlacklistedStreams[0]);

  expect(updatedBlacklistedStreams[0].stream.infoHash).toBe(stream.infoHash);

  expect(updatedBlacklistedStreams[0].plugin).toBe("test-plugin");
  expect(updatedBlacklistedStreams[0].provider).toBeNull();
});

it.for(["test-provider", null])(
  "keeps the existing record if the stream is already blacklisted with provider %s",
  async (
    provider,
    {
      em,
      services: { streamService },
      completedMovieContext: {
        completedMovie,
        streams: [stream],
      },
    },
  ) => {
    expect.assert(stream);

    for (let i = 0; i < 2; i += 1) {
      await streamService.blacklistStreamByInfoHash(
        completedMovie.id,
        stream.infoHash,
        "test-plugin",
        provider,
      );
    }

    await expect(
      em.fork().count(BlacklistedStream, {
        mediaItem: completedMovie.id,
        stream: stream.infoHash,
        plugin: "test-plugin",
        provider,
      }),
    ).resolves.toBe(1);
  },
);

it("does not reject duplicate info hashes for different plugins", async ({
  em,
  services: { streamService },
  completedMovieContext: {
    completedMovie,
    streams: [stream],
  },
}) => {
  expect.assert(stream);

  await streamService.blacklistStreamByInfoHash(
    completedMovie.id,
    stream.infoHash,
    "test-plugin",
    "test-provider",
  );

  em.assign(completedMovie, {
    activeStream: stream,
  });

  await expect(
    streamService.blacklistStreamByInfoHash(
      completedMovie.id,
      stream.infoHash,
      "different-plugin",
      "test-provider",
    ),
  ).resolves.not.toThrow();
});

it("does not reject duplicate info hashes for different providers within the same plugin", async ({
  em,
  services: { streamService },
  completedMovieContext: {
    completedMovie,
    streams: [stream],
  },
}) => {
  expect.assert(stream);

  await streamService.blacklistActiveStream({
    mediaItem: completedMovie,
    provider: "test-provider",
    plugin: "test-plugin",
  });

  await em.refresh(completedMovie);

  em.persist(completedMovie).assign(completedMovie, {
    activeStream: stream,
  });

  await em.flush();

  await expect(
    streamService.blacklistActiveStream({
      mediaItem: completedMovie,
      provider: "different-provider",
      plugin: "test-plugin",
    }),
  ).resolves.not.toThrow();
});

it("does not reject different info hashes for the same plugin", async ({
  em,
  services: { streamService },
  completedMovieContext: {
    completedMovie,
    streams: [firstStream, secondStream],
  },
}) => {
  expect.assert(firstStream);
  expect.assert(secondStream);

  await streamService.blacklistActiveStream({
    mediaItem: completedMovie,
    provider: "test-provider",
    plugin: "test-plugin",
  });

  em.persist(completedMovie).assign(completedMovie, {
    activeStream: secondStream,
  });

  await em.flush();

  await expect(
    streamService.blacklistActiveStream({
      mediaItem: completedMovie,
      provider: "test-provider",
      plugin: "test-plugin",
    }),
  ).resolves.not.toThrow();
});
