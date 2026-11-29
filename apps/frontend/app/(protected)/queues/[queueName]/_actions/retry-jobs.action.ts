"use server";

import { z } from "zod";

import { getClient } from "#lib/graphql/client.ts";
import { permissionActionClient } from "#lib/server-actions/action-client.ts";

import { RETRY_QUEUE_JOBS } from "../_mutations/retry-queue-jobs.mutation.ts";

const inputSchema = z.object({
  queueName: z.string(),
  jobIds: z.array(z.string()).min(1),
});

/** Retries failed top-level jobs. Riven refuses any that are part of a flow. */
export const retryJobs = permissionActionClient
  .metadata({ permissions: { queue: ["manage"] } })
  .inputSchema(inputSchema)
  .action(async ({ parsedInput: { queueName, jobIds } }) => {
    const { data } = await getClient().mutate({
      mutation: RETRY_QUEUE_JOBS,
      variables: { queueName, jobIds },
    });

    if (!data) {
      throw new Error("Failed to retry the jobs");
    }

    return data.retryQueueJobs;
  });
