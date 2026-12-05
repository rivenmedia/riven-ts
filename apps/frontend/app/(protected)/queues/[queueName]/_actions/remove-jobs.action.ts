"use server";

import { z } from "zod";

import { getClient } from "#lib/graphql/client.ts";
import { permissionActionClient } from "#lib/server-actions/action-client.ts";

import { REMOVE_QUEUE_JOBS } from "../_mutations/remove-queue-jobs.mutation.ts";

const inputSchema = z.object({
  queueName: z.string(),
  jobIds: z.array(z.string()).min(1),
});

/**
 * Removes top-level jobs with their child jobs. Riven refuses any that are part of a flow or running, and can take
 * about 30 s while it stops running child jobs.
 */
export const removeJobs = permissionActionClient
  .metadata({ permissions: { queue: ["manage"] } })
  .inputSchema(inputSchema)
  .action(async ({ parsedInput: { queueName, jobIds } }) => {
    const { data } = await getClient().mutate({
      mutation: REMOVE_QUEUE_JOBS,
      variables: { queueName, jobIds },
    });

    if (!data) {
      throw new Error("Failed to remove the jobs");
    }

    return data.removeQueueJobs;
  });
