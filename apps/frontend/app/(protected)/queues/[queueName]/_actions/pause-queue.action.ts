"use server";

import { z } from "zod";

import { getClient } from "#lib/graphql/client.ts";
import { permissionActionClient } from "#lib/server-actions/action-client.ts";

import { PAUSE_QUEUE } from "../_mutations/pause-queue.mutation.ts";

const inputSchema = z.object({ queueName: z.string() });

/** Pauses a queue, so its workers take no new jobs. */
export const pauseQueue = permissionActionClient
  .metadata({ permissions: { queue: ["manage"] } })
  .inputSchema(inputSchema)
  .action(async ({ parsedInput: { queueName } }) => {
    const { data } = await getClient().mutate({
      mutation: PAUSE_QUEUE,
      variables: { queueName },
    });

    if (!data) {
      throw new Error("Failed to pause the queue");
    }

    return data.pauseQueue;
  });
