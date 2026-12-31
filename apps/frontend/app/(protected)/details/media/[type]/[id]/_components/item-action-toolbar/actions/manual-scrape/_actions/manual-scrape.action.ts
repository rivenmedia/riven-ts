"use server";

import { UUID } from "@repo/util-plugin-sdk/schemas/utilities/uuid.schema";

import { getClient } from "#lib/graphql/client.ts";
import { permissionActionClient } from "#lib/server-actions/action-client.ts";

import { MANUAL_SCRAPE_MEDIA_ITEM } from "../_mutations/manual-scrape.mutation.ts";
import { getUserErrorMessage } from "../_utilities/get-user-error-message.ts";

/**
 * Scrapes a media item with every scraper now, and returns the streams that pass ranking.
 *
 * Errors the user can act on, such as a scrape that takes too long, are returned with Riven's message.
 */
export const manualScrape = permissionActionClient
  .metadata({ permissions: { item: ["scrape"] } })
  .bindArgsSchemas([UUID])
  .action(async ({ bindArgsParsedInputs: [id] }) => {
    try {
      const { data } = await getClient().mutate({
        mutation: MANUAL_SCRAPE_MEDIA_ITEM,
        variables: { id },
      });

      if (!data) {
        throw new Error("Failed to manually scrape the item");
      }

      return {
        status: "scraped",
        result: data.manualScrapeMediaItem,
      } as const;
    } catch (error) {
      const message = getUserErrorMessage(error);

      if (message) {
        return { status: "failed", message } as const;
      }

      throw error;
    }
  });
