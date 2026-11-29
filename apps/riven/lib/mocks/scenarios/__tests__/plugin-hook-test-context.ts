import { createE2eEnvironment } from "@repo/util-e2e";
import { DataSourceMap } from "@repo/util-plugin-sdk";
import { PluginSettings } from "@repo/util-plugin-sdk/utilities/plugin-settings";

import { constantCase } from "es-toolkit";

import { it as baseIt } from "#__tests__/test-context.ts";
import { getLeafPaths } from "#settings/utilities/leaf-paths.ts";
import { resolveSettings } from "#settings/utilities/resolve-settings.ts";
import { logger } from "#utilities/logger/logger.ts";
import { redisCache } from "#utilities/redis-cache.ts";
import { settings } from "#utilities/settings.ts";
import { telemetry } from "#utilities/telemetry.ts";

import type { RivenPlugin } from "@repo/util-plugin-sdk";

// The plugin settings every E2E Riven boots with
const e2eEnvironment = createE2eEnvironment({
  port: 9200,
  databaseUrl: "postgres://riven:riven@localhost:5432/riven_e2e_0",
  redisUrl: settings.redisUrl,
  vfsMountPath: "/var/lib/riven-e2e-0",
  apiKey: "e2e-api-key-0123456789abcdef0123456789",
  origin: "http://localhost:9000",
});

/** Runs plugin hooks against a scenario's handlers, with the settings an E2E Riven gives each plugin */
export const it = baseIt
  // Builds a plugin's hook context as Riven's plugin registrar does, with the E2E environment's settings
  .extend("createHookContext", ({}, { onCleanup }) => {
    const dataSourceMaps: DataSourceMap[] = [];

    onCleanup(async () => {
      await Promise.all(
        dataSourceMaps.flatMap((dataSources) =>
          [...dataSources.values()].map(async (dataSource) =>
            dataSource.close(true),
          ),
        ),
      );
    });

    return (plugin: RivenPlugin) => {
      const prefix = constantCase(plugin.name.description ?? "");
      const environmentPrefix = `RIVEN_PLUGIN_SETTING__${prefix}__`;
      // Takes a copy, as the settings delete the environment variables they read
      const pluginSettings = new PluginSettings(
        { ...e2eEnvironment },
        [prefix],
        logger,
        false,
      );
      const { value } = resolveSettings({
        schema: plugin.settingsSchema,
        stored: {},
        env: Object.fromEntries(
          Object.entries(e2eEnvironment)
            .filter(([key]) => key.startsWith(environmentPrefix))
            .map(([key, setting]) => [
              key.slice(environmentPrefix.length),
              setting,
            ]),
        ),
      });

      pluginSettings.set(
        prefix,
        plugin.settingsSchema,
        value,
        getLeafPaths(plugin.settingsSchema).keys(),
      );

      const dataSources = new DataSourceMap();

      for (const DataSource of plugin.dataSources ?? []) {
        dataSources.set(
          DataSource,
          new DataSource({
            pluginSymbol: plugin.name,
            cache: redisCache,
            logger,
            connection: { url: settings.redisUrl },
            settings: value,
            telemetry,
            userAgent: "Riven/e2e",
          }),
        );
      }

      dataSourceMaps.push(dataSources);

      return { dataSources, settings: pluginSettings, logger };
    };
  });
