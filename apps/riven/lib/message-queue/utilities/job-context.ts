import { UUID } from "@repo/util-plugin-sdk/schemas/utilities/uuid.schema";

import z from "zod";

import type { FlowChildJob, FlowJob, Job } from "bullmq";

export const JobContext = z.object({
  mediaItemId: UUID.optional(),
});

export type JobContext = z.infer<typeof JobContext>;

declare module "bullmq" {
  interface BaseJobOptions {
    /**
     * Why the job exists, kept apart from its input data.
     */
    rivenContext?: JobContext;
  }
}

/**
 * Sets the context on a flow-tree node and on every descendant that has none.
 *
 * Returns a new tree; the input node is left untouched.
 */
export const withJobContext = <T extends FlowJob | FlowChildJob>(
  node: T,
  context: JobContext,
): T => ({
  ...node,
  opts: {
    ...node.opts,
    rivenContext: node.opts?.rivenContext ?? context,
  },
  ...(node.children && {
    children: node.children.map((child) => withJobContext(child, context)),
  }),
});

/**
 * Reads the context of a job, or an empty context when it is missing or invalid.
 */
export const contextOf = (job: Pick<Job, "opts">) => {
  const result = JobContext.safeParse(job.opts.rivenContext);

  return result.success ? result.data : JobContext.parse({});
};
