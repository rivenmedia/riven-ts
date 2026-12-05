"use server";

import { z } from "zod";

import { getClient } from "#lib/graphql/client.ts";
import { permissionActionClient } from "#lib/server-actions/action-client.ts";

import { CLEAN_QUEUE } from "../_mutations/clean-queue.mutation.ts";

import type { CleanableJobState } from "#app/_types/__generated__/graphql.ts";

const inputSchema = z.object({
  queueName: z.string(),
  state: z.enum(["completed", "failed"]),
});

const cleanableStates = {
  completed: "COMPLETED",
  failed: "FAILED",
} as const satisfies Record<
  z.infer<typeof inputSchema>["state"],
  CleanableJobState
>;

/** Removes every job of a queue in one finished state, and returns how many went. */
export const cleanQueue = permissionActionClient
  .metadata({ permissions: { queue: ["manage"] } })
  .inputSchema(inputSchema)
  .action(async ({ parsedInput: { queueName, state } }) => {
    const { data } = await getClient().mutate({
      mutation: CLEAN_QUEUE,
      variables: { queueName, state: cleanableStates[state] },
    });

    if (!data) {
      throw new Error("Failed to clean the queue");
    }

    return data.cleanQueue;
  });
