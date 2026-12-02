import { PluginDataSource } from "@repo/util-plugin-sdk";

import { Authorized, Query, Resolver } from "type-graphql";

import { PeerflixAPI } from "../datasource/peerflix.datasource.ts";
import { pluginConfig } from "../peerflix-plugin.config.ts";

@Authorized()
@Resolver()
export class PeerflixResolver {
  @Query(() => Boolean)
  public async peerflixIsValid(
    @PluginDataSource(pluginConfig.name, PeerflixAPI) api: PeerflixAPI,
  ): Promise<boolean> {
    return api.validate();
  }
}
