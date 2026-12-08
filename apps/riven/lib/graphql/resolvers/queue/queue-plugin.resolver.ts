import { Authorized, FieldResolver, Resolver, Root } from "type-graphql";

import { CoreContext } from "#graphql/decorators/core-context.ts";

import { QueuePlugin } from "./types/queue-plugin.type.ts";

import type { Permissions } from "@repo/util-auth/access-control";

@Authorized<Permissions>({ queue: ["read"] })
@Resolver(() => QueuePlugin)
export class QueuePluginResolver {
  @FieldResolver(() => String, {
    description: "The plugin's title, or its ID when it has none.",
  })
  public displayName(
    @Root() { id }: QueuePlugin,
    @CoreContext() { settingsManager }: CoreContext,
  ) {
    return settingsManager.getPluginTitle(id) ?? id;
  }
}
