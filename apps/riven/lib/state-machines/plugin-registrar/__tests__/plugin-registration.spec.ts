import { expect } from "vitest";
import { toPromise } from "xstate";

import { it } from "./helpers/test-context.ts";

it("instantiates plugin datasources", async ({ actor }) => {
  const testPlugin = await import("@repo/plugin-test");

  await toPromise(actor.start());

  const registeredPlugin = actor
    .getSnapshot()
    .context.validPlugins.get(Symbol.for("@repo/plugin-test"));

  expect(registeredPlugin).toBeDefined();

  const DataSourceConstructor = testPlugin.plugin.dataSources?.[0];

  expect.assert(DataSourceConstructor);

  const dataSourceInstance = registeredPlugin?.dataSources.get(
    DataSourceConstructor,
  );

  expect(dataSourceInstance).toBeInstanceOf(DataSourceConstructor);
});

it("registers each data source's fetch queue as a fetch queue of its plugin", async ({
  actor,
}) => {
  const { findQueue } =
    await import("#graphql/resolvers/queue/utilities/load-queue-views.ts");
  const { queueMetadataRegistry } =
    await import("#message-queue/utilities/queue-metadata-registry.ts");

  await toPromise(actor.start());

  const queueName = "@repo/plugin-test-TestAPI-fetch-queue";

  expect(findQueue(queueName)?.name).toBe(queueName);
  expect(queueMetadataRegistry.get(queueName)).toStrictEqual({
    kind: "fetch",
    pluginId: "@repo/plugin-test",
  });
});
