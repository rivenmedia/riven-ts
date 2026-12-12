import { createMockPluginSettings } from "@repo/util-plugin-testing/create-mock-plugin-settings";
import { it as pluginTestContext } from "@repo/util-plugin-testing/plugin-test-context";

import { plugin } from "../index.ts";
import { PeerflixSettings } from "../peerflix-settings.schema.ts";

export const it: typeof pluginTestContext = pluginTestContext
  .override("plugin", plugin)
  .override(
    "settings",
    createMockPluginSettings(PeerflixSettings, {
      manifestUrl: "https://peerflix.example/enc_test/manifest.json",
    }),
  );
