import { Episode, Movie } from "@repo/util-plugin-sdk/dto/entities";

import { ref } from "@mikro-orm/core";
import { expect } from "vitest";

import { it } from "#__tests__/test-context.ts";

import type { Ref } from "@mikro-orm/core";
import type { Stream } from "@repo/util-plugin-sdk/dto/entities";

it("blacklists a stream for a media item", async ({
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

  const updatedBlacklistedStreams =
    await completedMovie.blacklistedStreams.loadItems({ refresh: true });

  expect(updatedBlacklistedStreams).toHaveLength(1);

  expect.assert(updatedBlacklistedStreams[0]);

  expect(updatedBlacklistedStreams[0].stream.infoHash).toBe(stream.infoHash);

  expect(updatedBlacklistedStreams[0].plugin).toBe("test-plugin");
  expect(updatedBlacklistedStreams[0].provider).toBe("test-provider");
});

it("clears the active stream for the media item", async ({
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

  await em.refreshOrFail(completedMovie, { populate: ["activeStream"] });

  expect(completedMovie.activeStream).toBeNull();
});

it('resets the media item state to "indexed" when blacklisting an active stream', async ({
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

  await em.refreshOrFail(completedMovie);

  expect(completedMovie.state).toBe("indexed");
});

it("resets an episode whose active stream was already blacklisted by a failed season download", async ({
  em,
  services: { streamService },
  completedShowContext: {
    seasons: [season],
    streams: [stream],
  },
}) => {
  expect.assert(season);
  expect.assert(stream);

  const [episode] = await season.episodes.loadItems();

  expect.assert(episode);

  // The download step blacklists the stream for the season and the episodes sharing it, but keeps their active streams.
  await streamService.blacklistStreamByInfoHash(
    season.id,
    stream.infoHash,
    "test-plugin",
    "test-provider",
  );

  await expect(
    em.fork().findOneOrFail(Episode, episode.id),
  ).resolves.toMatchObject({ activeStream: { infoHash: stream.infoHash } });

  await streamService.blacklistActiveStream({
    mediaItem: episode,
    provider: "test-provider",
    plugin: "test-plugin",
  });

  await em.refreshOrFail(episode, { populate: ["filesystemEntries"] });

  expect(episode.activeStream).toBeNull();
  expect(episode.filesystemEntries).toHaveLength(0);
  expect(episode.state).toBe("indexed");
});

it("blacklists a stream that returns to other episodes of a show it was blacklisted for", async ({
  em,
  services: { streamService },
  completedShowContext: {
    completedShow,
    streams: [deadStream, otherStream],
  },
}) => {
  expect.assert(deadStream);
  expect.assert(otherStream);

  const [firstEpisode, , ...otherEpisodes] =
    await completedShow.episodes.loadItems();

  expect.assert(firstEpisode);
  expect.assert(otherEpisodes[0]);

  const assignStream = async (
    episodes: Episode[],
    activeStream: Ref<Stream>,
  ) => {
    for (const episode of episodes) {
      em.persist(episode).assign(episode, { activeStream });
    }

    await em.flush();
  };

  await assignStream(otherEpisodes, ref(otherStream));

  await streamService.blacklistActiveStream({
    mediaItem: firstEpisode,
    provider: "test-provider",
    plugin: "test-plugin",
  });

  await assignStream(otherEpisodes, ref(deadStream));

  // The season and show already have a record from the first call
  const { blacklistedItems } = await streamService.blacklistActiveStream({
    mediaItem: otherEpisodes[0],
    provider: "test-provider",
    plugin: "test-plugin",
  });

  expect(blacklistedItems.map((item) => item.id)).toStrictEqual(
    expect.arrayContaining([
      completedShow.id,
      ...otherEpisodes.map((episode) => episode.id),
    ]),
  );

  for (const episode of otherEpisodes) {
    await em.refreshOrFail(episode);

    expect(episode.activeStream).toBeNull();
  }
});

it("leaves an item alone if its stream has been replaced since it was loaded", async ({
  em,
  services: { streamService },
  completedMovieContext: {
    completedMovie,
    streams: [deadStream, newStream],
  },
}) => {
  expect.assert(deadStream);
  expect.assert(newStream);

  const [firstCopy, secondCopy] = await Promise.all(
    [em.fork(), em.fork()].map(async (fork) =>
      fork.findOneOrFail(Movie, completedMovie.id, {
        populate: ["activeStream"],
      }),
    ),
  );

  expect.assert(firstCopy);
  expect.assert(secondCopy);

  await streamService.blacklistActiveStream({
    mediaItem: firstCopy,
    provider: "test-provider",
    plugin: "test-plugin",
  });

  em.persist(completedMovie).assign(completedMovie, {
    activeStream: ref(newStream),
  });

  await em.flush();

  await expect(
    streamService.blacklistActiveStream({
      mediaItem: secondCopy,
      provider: "test-provider",
      plugin: "test-plugin",
    }),
  ).rejects.toThrow(`no longer uses stream ${deadStream.infoHash}`);

  await expect(
    em.fork().findOneOrFail(Movie, completedMovie.id),
  ).resolves.toMatchObject({ activeStream: { infoHash: newStream.infoHash } });
});
