"use server";

import { z } from "zod";

import { getClient } from "#lib/graphql/client.ts";
import { permissionActionClient } from "#lib/server-actions/action-client.ts";

import { RESUME_QUEUE } from "../_mutations/resume-queue.mutation.ts";

const inputSchema = z.object({ queueName: z.string() });

/** Resumes a paused queue. */
export const resumeQueue = permissionActionClient
  .metadata({ permissions: { queue: ["manage"] } })
  .inputSchema(inputSchema)
  .action(async ({ parsedInput: { queueName } }) => {
    const { data } = await getClient().mutate({
      mutation: RESUME_QUEUE,
      variables: { queueName },
    });

    if (!data) {
      throw new Error("Failed to resume the queue");
    }

    return data.resumeQueue;
  });
