// oxlint-disable node/no-sync

import { json } from "@repo/util-plugin-sdk/validation";

import dedent from "dedent";
import { readFileSync } from "node:fs";
import { isMainThread } from "node:worker_threads";
import z from "zod";

import { resolveApiKey } from "#utilities/api-key.ts";

export const RivenSettings = z.object({
  databaseUrl: z
    .url()
    .describe("The database connection URL.")
    .meta({ "wiki.section": "database" }),
  databaseDebugLogging: z
    .stringbool()
    .default(false)
    .describe("Enable debug logging for the database.")
    .meta({ "wiki.section": "database" }),
  databaseSslRootCert: z
    .string()
    .transform((val) => readFileSync(val, "utf8"))
    .optional()
    .describe(
      "The file path to the SSL root certificate for the database connection.",
    )
    .meta({ "wiki.section": "database-ssl" }),
  databaseSslCert: z
    .string()
    .transform((val) => readFileSync(val, "utf8"))
    .optional()
    .describe(
      "The file path to the SSL certificate for the database connection.",
    )
    .meta({ "wiki.section": "database-ssl" }),
  databaseSslKey: z
    .string()
    .transform((val) => readFileSync(val, "utf8"))
    .optional()
    .describe("The file path to the SSL key for the database connection.")
    .meta({ "wiki.section": "database-ssl" }),
  redisUrl: z
    .url()
    .describe("The Redis server URL.")
    .meta({ "wiki.section": "database" }),
  vfsDebugLogging: z
    .stringbool()
    .default(false)
    .describe("Enable debug logging for the virtual file system.")
    .meta({ "wiki.section": "vfs" }),
  vfsMountPath: z
    .string()
    .describe("The mount point for the virtual file system.")
    .meta({ "wiki.section": "vfs" }),
  vfsForceMount: z
    .stringbool()
    .default(true)
    .describe("If true, attempts to unmount the mount-point before remounting.")
    .meta({ "wiki.section": "vfs" }),
  unsafeWipeRedisOnStartup: z
    .stringbool()
    .default(false)
    .describe(
      "**UNSAFE**.\n \nIf true, all Redis data will be removed on application startup.",
    )
    .meta({ "wiki.section": "danger-zone" }),
  unsafeWipeDatabaseOnStartup: z
    .stringbool()
    .default(false)
    .describe(
      "**UNSAFE**.\n \nIf true, the database will be wiped on application startup.",
    )
    .meta({ "wiki.section": "danger-zone" }),
  unsafeWipeUsersOnStartup: z
    .stringbool()
    .default(false)
    .describe(
      "**UNSAFE**.\n \nIf true, all user data will be removed on application startup.",
    )
    .meta({ "wiki.section": "danger-zone" }),
  host: z
    .string()
    .default("localhost")
    .describe("The API server host.")
    .meta({ "wiki.section": "server" }),
  port: z.coerce
    .number()
    .int()
    .default(3000)
    .describe("The API server port.")
    .meta({ "wiki.section": "server" }),
  apiKey: z
    .string()
    .min(32)
    .optional()
    .describe(
      dedent`
        The API key for callers without a user account, such as the Seerr webhook and the TUI. They send it as \`Authorization: Bearer <key>\`. Must be at least 32 characters. Generate one with \`openssl rand -hex 32\`.

        **Note**: If not set, a random key is generated on every start. Riven's own workers use it, but external callers cannot authenticate until a key is set.
      `,
    )
    .transform((val) => resolveApiKey(val, isMainThread))
    .meta({ "wiki.section": "server" }),
  shutdownTimeoutSeconds: json(z.int().positive())
    .default(30)
    .describe("The timeout in seconds for shutting down the application."),
  queueLivePollIntervalSeconds: json(z.int().positive())
    .default(2)
    .describe(
      "How often, in seconds, open queue pages check Redis for changes. Raise it on low-powered hardware.",
    ),
  rankingConfigPath: z
    .string()
    .default("./riven-ranking-config.json")
    .describe(
      "Deprecated. Path to the legacy JSON torrent ranking configuration file. It is read once at startup to import it into the database, then ignored.",
    )
    .meta({
      deprecated: true,
      "wiki.section": "ranking",
    }),
  printConfigurationOnStartup: z
    .stringbool()
    .default(false)
    .describe(
      "Whether to print the effective configuration on application startup. Useful for debugging configuration issues.",
    )
    .meta({ "wiki.section": "debugging" }),
  adminUserCredentials: z
    .templateLiteral([z.string().min(1), z.literal(":"), z.string().min(1)])
    .optional()
    .transform((val, ctx) => {
      if (!val) {
        return null;
      }

      // Only the first colon separates the username, as passwords may contain colons
      const separatorIndex = val.indexOf(":");
      const username = val.slice(0, separatorIndex);
      const password = val.slice(separatorIndex + 1);

      if (!username || !password) {
        ctx.addIssue({
          code: "custom",
          message:
            "Invalid admin user credentials format. Expected 'username:password'",
        });

        return z.NEVER;
      }

      return { username, password };
    })
    .describe("The admin user credentials - in the format username:password"),
});

export type RivenSettings = z.infer<typeof RivenSettings>;
