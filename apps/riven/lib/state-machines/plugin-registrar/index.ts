import { DataSourceMap } from "@repo/util-plugin-sdk";

import chalk from "chalk";
import { assign, enqueueActions, setup } from "xstate";
import { ZodError } from "zod";

import {
  registerExternalQueue,
  unregisterExternalQueue,
} from "#message-queue/utilities/register-external-queue.ts";
import packageJson from "#package.json" with { type: "json" };
import { getLeafPaths } from "#settings/utilities/leaf-paths.ts";
import { resolveSettings } from "#settings/utilities/resolve-settings.ts";
import { withLogAction } from "#state-machines/utilities/with-log-action.ts";
import { logger } from "#utilities/logger/logger.ts";
import { redisCache } from "#utilities/redis-cache.ts";
import { settings } from "#utilities/settings.ts";
import { telemetry } from "#utilities/telemetry.ts";

import { collectPluginsForRegistration } from "./actors/collect-plugins-for-registration.actor.ts";
import { validatePlugin } from "./actors/validate-plugin.actor.ts";
import { registerPluginHookWorkers } from "./utilities/register-plugin-hook-workers.ts";

import type { SettingsService } from "#database/services/settings/settings.service.ts";
import type {
  InvalidPlugin,
  InvalidPluginMap,
  PendingPlugin,
  PendingPluginMap,
  PluginQueueMap,
  PluginWorkerMap,
  PublishableEventSet,
  ValidPlugin,
  ValidPluginMap,
} from "#types/plugins.ts";
import type { ParsedPlugins } from "./actors/collect-plugins-for-registration.actor.ts";
import type { RegisterPluginHookWorkersOutput } from "./utilities/register-plugin-hook-workers.ts";
import type { PluginSettings } from "@repo/util-plugin-sdk/utilities/plugin-settings";
import type { AnyActorRef, MachineContext } from "xstate";

export interface PluginRegistrarMachineContext extends MachineContext {
  rootRef: AnyActorRef;
  settingsService: SettingsService;
  parsedPlugins: ParsedPlugins | null;
  runningValidators: Map<symbol, AnyActorRef>;
  pendingPlugins: PendingPluginMap;
  invalidPlugins: InvalidPluginMap;
  validPlugins: ValidPluginMap;
  pluginQueues: PluginQueueMap;
  pluginWorkers: PluginWorkerMap;
  publishableEvents: PublishableEventSet;
  pluginSettings: PluginSettings | null;
}

export interface PluginRegistrarMachineInput {
  rootRef: AnyActorRef;
  settingsService: SettingsService;
}

export interface PluginRegistrarMachineOutput extends Pick<
  ParsedPlugins,
  "installedPlugins" | "pluginEnvironment"
> {
  validPlugins: ValidPluginMap;
  invalidPlugins: InvalidPluginMap;
  pluginQueues: PluginQueueMap;
  pluginWorkers: PluginWorkerMap;
  publishableEvents: PublishableEventSet;
  pluginSettings: PluginSettings;
}

export type PluginRegistrarMachineEvent =
  | { type: "riven.plugin-valid"; plugin: ValidPlugin }
  | { type: "riven.plugin-invalid"; plugin: InvalidPlugin };

type ParsedPlugin = ParsedPlugins["validPlugins"][number];

/**
 * Registers a plugin's settings schema against its config prefix,
 * resolving the settings from the environment and the stored values.
 *
 * @returns Whether the settings were registered successfully
 */
function registerPluginSettings(
  plugin: ParsedPlugin,
  {
    installedPlugins,
    pluginConfigPrefixMap,
    pluginEnvironment,
    pluginSettings,
    storedPluginSettings,
  }: ParsedPlugins,
) {
  const pluginName = plugin.name.description ?? "unknown";

  try {
    const pluginConfigPrefix = pluginConfigPrefixMap.get(plugin.name);

    if (!pluginConfigPrefix) {
      throw new Error(
        `No config prefix found for plugin "${String(plugin.name)}"`,
      );
    }

    const packageName = installedPlugins.find(
      (installedPlugin) => installedPlugin.plugin.name === plugin.name,
    )?.packageName;

    if (!packageName) {
      throw new Error(
        `No installed package found for plugin "${String(plugin.name)}"`,
      );
    }

    const { value, ignoredStored } = resolveSettings({
      schema: plugin.settingsSchema,
      stored: storedPluginSettings.get(packageName) ?? {},
      env: { ...pluginEnvironment.get(packageName) },
    });

    pluginSettings.set(
      pluginConfigPrefix,
      plugin.settingsSchema,
      value,
      getLeafPaths(plugin.settingsSchema).keys(),
    );

    for (const { leaf, message } of ignoredStored) {
      logger.warn(
        `Ignoring invalid stored setting "${leaf}" for plugin ${packageName}: ${message}`,
        { namespace: packageName, key: leaf },
      );
    }

    return true;
  } catch (error) {
    if (error instanceof ZodError) {
      logger.error(`Invalid settings provided for plugin ${pluginName}`, {
        err: error,
      });
    } else {
      logger.error(`Failed to set settings for plugin ${pluginName}`, {
        err: error,
      });
    }

    return false;
  }
}

function createPluginDataSources(
  plugin: ParsedPlugin,
  pluginSettings: PluginSettings,
) {
  const dataSources = new DataSourceMap();
  const pluginName = plugin.name.description ?? "unknown";

  for (const DataSource of plugin.dataSources ?? []) {
    try {
      const instance = new DataSource({
        pluginSymbol: plugin.name,
        cache: redisCache,
        logger,
        connection: {
          url: settings.redisUrl,
        },
        settings: pluginSettings.get(plugin.settingsSchema),
        telemetry,
        userAgent: `Riven/${packageJson.version} (${pluginName})`,
      });

      dataSources.set(DataSource, instance);
      registerExternalQueue(
        instance.queue,
        {
          kind: "fetch",
          pluginId: pluginName,
        },
        instance.worker,
      );
    } catch (error) {
      logger.error(
        `Failed to construct data source ${DataSource.name} for ${pluginName}`,
        { err: error },
      );
    }
  }

  return dataSources;
}

export const pluginRegistrarMachine = setup({
  types: {
    context: {} as PluginRegistrarMachineContext,
    input: {} as PluginRegistrarMachineInput,
    events: {} as PluginRegistrarMachineEvent,
    children: {} as {
      collectPluginsForRegistration: "collectPluginsForRegistration";
      validatePlugin: "validatePlugin";
    },
    output: {} as PluginRegistrarMachineOutput,
  },
  actions: {
    raiseError: (_, error: Error) => {
      throw error;
    },
    registerPlugins: assign({
      pendingPlugins: (_, parsedPlugins: ParsedPlugins) => {
        const { validPlugins, pluginSettings } = parsedPlugins;
        const pluginMap = new Map<symbol, PendingPlugin>();

        for (const plugin of validPlugins) {
          const didRegisterSettings = registerPluginSettings(
            plugin,
            parsedPlugins,
          );

          if (!didRegisterSettings) {
            continue;
          }

          const dataSources = createPluginDataSources(plugin, pluginSettings);

          pluginMap.set(plugin.name, {
            status: "registered",
            config: plugin,
            dataSources,
          });
        }

        pluginSettings.lock();

        return pluginMap;
      },
      pluginSettings: (_, { pluginSettings }) => pluginSettings,
    }),
    handleValidPlugin: assign(
      (
        { context: { pendingPlugins, validPlugins } },
        validPlugin: ValidPlugin,
      ) => {
        const existingPendingItem = pendingPlugins.get(validPlugin.config.name);

        if (!existingPendingItem) {
          logger.error(
            `Received valid plugin notification for unknown plugin: ${validPlugin.config.name.toString()}`,
          );

          return;
        }

        const newPendingPlugins = new Map(pendingPlugins);

        newPendingPlugins.delete(validPlugin.config.name);

        return {
          pendingPlugins: newPendingPlugins,
          validPlugins: validPlugins.set(validPlugin.config.name, validPlugin),
        };
      },
    ),
    handleInvalidPlugin: assign(
      (
        { context: { pendingPlugins, invalidPlugins } },
        invalidPlugin: InvalidPlugin,
      ) => {
        const existingPendingItem = pendingPlugins.get(
          invalidPlugin.config.name,
        );

        if (!existingPendingItem) {
          logger.error(
            `Received invalid plugin notification for unknown plugin: ${String(
              invalidPlugin.config.name,
            )}`,
          );

          return {};
        }

        // The plugin's data sources won't be used, so their fetch queues leave the job queue page
        for (const dataSource of existingPendingItem.dataSources.values()) {
          unregisterExternalQueue(dataSource.queue.name);
        }

        const newPendingPlugins = new Map(pendingPlugins);

        newPendingPlugins.delete(invalidPlugin.config.name);

        return {
          pendingPlugins: newPendingPlugins,
          invalidPlugins: invalidPlugins.set(
            invalidPlugin.config.name,
            invalidPlugin,
          ),
        };
      },
    ),
    spawnValidators: assign(
      ({ spawn, context: { pendingPlugins, pluginSettings } }) => {
        const validatorRefs = new Map<symbol, AnyActorRef>();

        if (!pluginSettings) {
          throw new Error(
            "PluginSettings is not initialised. Have the plugins been registered?",
          );
        }

        for (const [pluginSymbol, plugin] of pendingPlugins) {
          const validatorRef = spawn("validatePlugin", {
            id: "validatePlugin",
            input: {
              plugin,
              pluginSettings,
              dataSources: plugin.dataSources,
            },
          });

          validatorRefs.set(pluginSymbol, validatorRef);
        }

        return {
          runningValidators: validatorRefs,
        };
      },
    ),
    assignPluginHooks: assign(
      (
        _,
        {
          pluginQueues,
          pluginWorkers,
          publishableEvents,
        }: RegisterPluginHookWorkersOutput,
      ) => ({
        pluginQueues,
        pluginWorkers,
        publishableEvents,
      }),
    ),
  },
  actors: {
    collectPluginsForRegistration,
    validatePlugin,
  },
  guards: {
    allPluginsValidated: ({ context: { pendingPlugins } }) =>
      pendingPlugins.size === 0,
    isPluginValid: (_, isValid: boolean) => isValid,
  },
})
  .extend(withLogAction)
  .createMachine({
    context: ({ input }) => ({
      pendingPlugins: new Map(),
      invalidPlugins: new Map(),
      validPlugins: new Map(),
      runningValidators: new Map(),
      rootRef: input.rootRef,
      settingsService: input.settingsService,
      pluginQueues: new Map(),
      pluginWorkers: new Map(),
      publishableEvents: new Set(),
      pluginSettings: null,
      parsedPlugins: null,
    }),
    id: "Plugin registrar",
    initial: "Registering plugins",
    output: ({
      context: {
        validPlugins,
        invalidPlugins,
        pluginQueues,
        pluginWorkers,
        publishableEvents,
        pluginSettings,
        parsedPlugins,
      },
    }) => {
      if (!pluginSettings) {
        throw new Error(
          "PluginSettings is not available in the output context.",
        );
      }

      if (!parsedPlugins) {
        throw new Error(
          "Parsed plugins are not available in the output context.",
        );
      }

      return {
        validPlugins,
        invalidPlugins,
        pluginQueues,
        pluginWorkers,
        publishableEvents,
        pluginSettings,
        installedPlugins: parsedPlugins.installedPlugins,
        pluginEnvironment: parsedPlugins.pluginEnvironment,
      };
    },
    states: {
      "Registering plugins": {
        invoke: {
          id: "collectPluginsForRegistration",
          src: "collectPluginsForRegistration",
          input: ({ context: { settingsService } }) => ({ settingsService }),
          onDone: {
            target: "Validating",
            actions: [
              enqueueActions(
                ({ event: { output: parsedPlugins }, enqueue }) => {
                  if (parsedPlugins.validPlugins.length === 0) {
                    enqueue({
                      type: "log",
                      params: {
                        message: "No valid plugins found. Skipping validation.",
                        level: "error",
                      },
                    });
                  } else {
                    enqueue({
                      type: "log",
                      params: {
                        message: [
                          `Collected ${chalk.bold(parsedPlugins.validPlugins.length.toString())} plugins for validation:`,
                          parsedPlugins.validPlugins
                            .map(({ name }) =>
                              chalk.bold(name.description?.toString()),
                            )
                            .join(", "),
                        ].join(" "),
                        level: "verbose",
                      },
                    });
                  }

                  if (parsedPlugins.invalidPlugins.size > 0) {
                    enqueue({
                      type: "log",
                      params: {
                        message: [
                          `Found ${chalk.bold(parsedPlugins.invalidPlugins.size.toString())} invalid plugins:`,
                          parsedPlugins.invalidPlugins
                            .keys()
                            .map((pluginName) => chalk.bold(pluginName))
                            .toArray()
                            .join(", "),
                        ].join(" "),
                        level: "warn",
                      },
                    });
                  }
                },
              ),
              assign({
                parsedPlugins: ({ event: { output: parsedPlugins } }) =>
                  parsedPlugins,
              }),
              {
                type: "registerPlugins",
                params: ({ event: { output: parsedPlugins } }) => parsedPlugins,
              },
            ],
          },
          onError: {
            target: "Errored",
            actions: [
              {
                type: "log",
                params: ({ event: { error } }) => ({
                  message: "Failed to collect plugins for registration.",
                  level: "error",
                  error,
                }),
              },
              {
                type: "raiseError",
                params: ({ event }) => event.error as Error,
              },
            ],
          },
        },
      },
      Validating: {
        entry: "spawnValidators",
        always: {
          target: "Validated",
          guard: "allPluginsValidated",
          actions: [
            {
              type: "assignPluginHooks",
              params: ({ context: { validPlugins, pluginSettings } }) => {
                if (!pluginSettings) {
                  throw new Error(
                    "PluginSettings is not initialised. Have the plugins been registered?",
                  );
                }

                return registerPluginHookWorkers(validPlugins, pluginSettings);
              },
            },
            {
              type: "log",
              params: {
                message: "Plugin validation complete.",
              },
            },
          ],
        },
        on: {
          "riven.plugin-valid": {
            actions: [
              {
                type: "handleValidPlugin",
                params: ({ event: { plugin } }) => plugin,
              },
            ],
          },
          "riven.plugin-invalid": {
            actions: {
              type: "handleInvalidPlugin",
              params: ({ event: { plugin } }) => plugin,
            },
          },
        },
      },
      Validated: {
        type: "final",
      },
      Errored: {
        type: "final",
      },
    },
  });
