"use server";

import { UUID } from "@repo/util-plugin-sdk/schemas/utilities/uuid.schema";

import { z } from "zod";

import { getClient } from "#lib/graphql/client.ts";
import { permissionActionClient } from "#lib/server-actions/action-client.ts";

import { SELECT_STREAM } from "../_mutations/select-stream.mutation.ts";
import { getUserErrorMessage } from "../_utilities/get-user-error-message.ts";

const inputSchema = z.object({ infoHash: z.string().min(1) });

/**
 * Makes Riven download the given stream for a media item, replacing what it has now.
 *
 * Errors the user can act on, such as a stream from an expired scrape, are returned with Riven's message.
 */
export const selectStream = permissionActionClient
  .metadata({ permissions: { item: ["scrape"] } })
  .bindArgsSchemas([UUID])
  .inputSchema(inputSchema)
  .action(async ({ bindArgsParsedInputs: [id], parsedInput: { infoHash } }) => {
    try {
      const { data } = await getClient().mutate({
        mutation: SELECT_STREAM,
        variables: { id, infoHash },
      });

      if (!data) {
        throw new Error("Failed to select the stream");
      }

      return { status: "selected" } as const;
    } catch (error) {
      const message = getUserErrorMessage(error);

      if (message) {
        return { status: "failed", message } as const;
      }

      throw error;
    }
  });
