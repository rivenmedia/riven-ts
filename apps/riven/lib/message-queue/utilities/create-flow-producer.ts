import { FlowProducer } from "bullmq";

import { logger } from "#utilities/logger/logger.ts";
import { settings } from "#utilities/settings.ts";
import { telemetry } from "#utilities/telemetry.ts";

import { createPluginFlowJob } from "./create-flow-plugin-job.ts";
import { queueRegistry } from "./queue-registry.ts";

import type { Flow } from "#message-queue/flows/index.ts";
import type { JobContext } from "./job-context.ts";
import type { ParamsFor } from "@repo/util-plugin-sdk";
import type { RivenEvent } from "@repo/util-plugin-sdk/events";
import type {
  FlowChildJob,
  Job,
  JobNode,
  JobsOptions,
  NodeOpts,
  PluginJobNode,
  QueueBaseOptions,
  TypedJobNode,
} from "bullmq";
import type { ZodLiteral, ZodObject, ZodType, z } from "zod";

FlowProducer.setMaxListeners(200);

declare module "bullmq" {
  interface PluginJobNode<
    D = unknown,
    R = unknown,
    N extends string = string,
  > extends Pick<JobNode, "children"> {
    job: Job<D, R, N>;
  }

  interface TypedJobNode<D = unknown, R = unknown> extends JobNode {
    job: Job<D, R>;
  }
}

export class ExtendedFlowProducer extends FlowProducer {
  public async addPluginJob<
    I extends ZodObject<{
      type: ZodLiteral<RivenEvent["type"]>;
    }>,
    O extends ZodType,
  >(
    inputSchema: I,
    _outputSchema: O,
    jobName: string,
    pluginName: string,
    data: ParamsFor<z.input<I>>,
    opts: Partial<Omit<JobsOptions, "name" | "queueName" | "data">> = {},
    children?: FlowChildJob[],
    context?: JobContext,
  ): Promise<PluginJobNode<ParamsFor<z.input<I>>, z.infer<O>>> {
    const job = createPluginFlowJob(
      inputSchema,
      jobName,
      pluginName,
      data,
      opts,
      children,
      context,
    );

    const { jobId } = job.opts ?? {};

    if (jobId) {
      const queue = queueRegistry.get(job.queueName);

      if (queue) {
        const existingFlow = await this.getFlow<I, O>({
          id: jobId,
          queueName: job.queueName,
        });

        // oxlint-disable-next-line typescript/no-unnecessary-condition - BullMQ types are wrong here, existingFlow can be undefined
        if (existingFlow) {
          return existingFlow;
        }
      }
    }

    return this.add(job);
  }

  public override async getFlow<
    I extends ZodObject<{
      type: ZodLiteral<RivenEvent["type"]>;
    }>,
    O extends ZodType,
  >(opts: NodeOpts): Promise<PluginJobNode<ParamsFor<z.input<I>>, z.infer<O>>>;

  public override async getFlow<T extends Flow>(
    opts: NodeOpts,
  ): Promise<TypedJobNode<T["input"], T["output"]>>;

  public override async getFlow(opts: NodeOpts) {
    return super.getFlow(opts);
  }
}

export function createFlowProducer(
  options?: Omit<QueueBaseOptions, "connection" | "telemetry">,
): ExtendedFlowProducer {
  const flowProducer = new ExtendedFlowProducer({
    ...options,
    connection: {
      url: settings.redisUrl,
    },
    telemetry,
  });

  flowProducer.on("error", (error) => {
    logger.error(`FlowProducer error`, { err: error });
  });

  return flowProducer;
}
