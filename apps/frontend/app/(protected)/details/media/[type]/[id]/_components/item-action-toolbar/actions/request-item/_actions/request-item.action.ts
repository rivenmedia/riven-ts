"use server";

import { getClient } from "#lib/graphql/client.ts";
import { permissionActionClient } from "#lib/server-actions/action-client.ts";

import { REQUEST_ITEM } from "../_mutations/request-item.mutation";
import { ExternalIds } from "../_schemas/external-ids.schema";
import { RequestItemFormSchema } from "../_schemas/request-item.form-schema";

export const requestItem = permissionActionClient
  .metadata({
    permissions: {
      item: ["request"],
    },
  })
  .inputSchema(RequestItemFormSchema)
  .bindArgsSchemas([ExternalIds])
  .action(
    async ({
      parsedInput: { requestedSeasons, preferredResolution },
      bindArgsParsedInputs: [{ tmdbId, tvdbId, imdbId }],
      ctx,
    }) => {
      const { data } = await getClient().mutate({
        mutation: REQUEST_ITEM,
        variables: {
          input: {
            ...(tmdbId && { tmdbId }),
            ...(tvdbId && { tvdbId }),
            ...(imdbId && { imdbId }),
            requestedBy: ctx.auth.user.email,
            ...(preferredResolution && { preferredResolution }),
            ...(requestedSeasons
              ? {
                  requestedSeasons: Object.keys(requestedSeasons)
                    .filter((season) => requestedSeasons[season])
                    .map(Number),
                  type: "show",
                }
              : {
                  type: "movie",
                }),
          },
        },
      });

      return {
        success: data?.requestItem ?? false,
      };
    },
  );
