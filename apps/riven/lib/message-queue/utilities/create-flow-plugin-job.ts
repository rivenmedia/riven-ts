import assert from "node:assert";

import { serialiseEventData } from "#utilities/serialisers/serialise-event-data.ts";

import { withJobContext } from "./job-context.ts";
import { queueNameFor } from "./queue-name-for.ts";

import type { JobContext } from "./job-context.ts";
import type { ParamsFor } from "@repo/util-plugin-sdk";
import type { RivenEvent } from "@repo/util-plugin-sdk/events";
import type { FlowChildJob, JobsOptions } from "bullmq";
import type { ZodLiteral, ZodObject, z } from "zod";

export const createPluginFlowJob = <
  T extends ZodObject<{
    type: ZodLiteral<RivenEvent["type"]>;
  }>,
>(
  schema: T,
  jobName: string,
  pluginName: string,
  data: ParamsFor<z.input<T>>,
  opts: Partial<Omit<JobsOptions, "name" | "queueName" | "data">> = {},
  children: FlowChildJob[] = [],
  context?: JobContext,
): FlowChildJob => {
  const [eventType] = schema.shape.type.def.values;

  assert.ok(eventType);

  const job: FlowChildJob = {
    name: `${pluginName} - ${jobName}`,
    queueName: queueNameFor(eventType, pluginName),
    data: serialiseEventData(eventType, data),
    opts,
    children,
  };

  return context ? withJobContext(job, context) : job;
};
