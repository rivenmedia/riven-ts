import { ContentServiceRequestedEvent } from "@repo/util-plugin-sdk/schemas/events/content-service-requested.event";

import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { createPluginFlowJob } from "./create-flow-plugin-job.ts";

it("sets the context on the plugin job and its children", () => {
  const context = { mediaItemId: randomUUID() };

  const job = createPluginFlowJob(
    ContentServiceRequestedEvent,
    "Request content service",
    "test",
    {},
    {},
    [{ name: "child", queueName: "child-queue" }],
    context,
  );

  expect(job.opts?.rivenContext).toStrictEqual(context);
  expect(job.children?.[0]?.opts?.rivenContext).toStrictEqual(context);
});

it("leaves the context unset when none is given", () => {
  const job = createPluginFlowJob(
    ContentServiceRequestedEvent,
    "Request content service",
    "test",
    {},
  );

  expect(job.opts).not.toHaveProperty("rivenContext");
});
