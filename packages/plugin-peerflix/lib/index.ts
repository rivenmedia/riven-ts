import packageJson from "../package.json" with { type: "json" };
import { PeerflixAPI } from "./datasource/peerflix.datasource.ts";
import { pluginConfig } from "./peerflix-plugin.config.ts";
import { PeerflixSettings } from "./peerflix-settings.schema.ts";
import { PeerflixResolver } from "./schema/peerflix.resolver.ts";

import type { RivenPlugin } from "@repo/util-plugin-sdk";

export const plugin: RivenPlugin = {
  name: pluginConfig.name,
  version: packageJson.version,
  dataSources: [PeerflixAPI],
  resolvers: [PeerflixResolver],
  hooks: {
    "riven.media-item.scrape.requested": async ({ dataSources, event }) => {
      const api = dataSources.get(PeerflixAPI);
      const results = await api.scrape(event);

      return { id: event.item.id, results };
    },
  },
  settingsSchema: PeerflixSettings,
  async validator({ dataSources }) {
    return dataSources.get(PeerflixAPI).validate();
  },
};
