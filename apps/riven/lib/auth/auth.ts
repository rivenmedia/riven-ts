// Provides types needed to squash portability errors from @better-auth/passkey
// oxlint-disable-next-line import/no-unassigned-import
import "@simplewebauthn/server";
import { ac, roles } from "@repo/util-auth/access-control";

import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { mikroOrmAdapter } from "better-auth-mikro-orm";
import {
  admin as adminPlugin,
  genericOAuth,
  lastLoginMethod,
  openAPI,
  username,
} from "better-auth/plugins";
import { Duration } from "luxon";

import { frontendSettings } from "#utilities/frontend-settings.ts";
import { withLogContext } from "#utilities/logger/log-context.ts";
import { logger } from "#utilities/logger/logger.ts";
import { getRuntimeSettings } from "#utilities/runtime-settings.ts";
import { settings } from "#utilities/settings.ts";

import { generateSecret } from "./generate-secret.ts";
import { getRequestOrigins } from "./get-request-origins.ts";
import { getGenericOAuthProviders } from "./oauth-utils.ts";
import { defaultPlexOptions, plexOAuth } from "./plex-oauth.ts";

import type { MikroORM } from "@mikro-orm/core";
import type { Auth, BetterAuthOptions, LogLevel } from "better-auth";
import type { AdapterFactory } from "better-auth/adapters";

const transformLogLevel = (): Exclude<LogLevel, "success"> => {
  const { logLevel } = getRuntimeSettings().general.logging;

  switch (logLevel) {
    case "silly":
    case "verbose": {
      return "debug";
    }
    case "http": {
      return "info";
    }
    case "debug":
    case "info":
    case "warn":
    case "error": {
      return logLevel;
    }
  }
};

const sessionCheckRateLimit = { window: 1, max: 10_000 };

export const authConfig = {
  secret: frontendSettings.authSecret ?? generateSecret(),
  baseURL: `http://${settings.host}:${settings.port.toString()}`,
  logger: {
    get disabled() {
      return !getRuntimeSettings().general.logging.loggingEnabled;
    },
    get level() {
      return transformLogLevel();
    },
    log(level, message, ...args: unknown[]) {
      withLogContext({ "riven.log.source": "auth" }, () => {
        logger[level](message, ...args);
      });
    },
  },
  user: {
    changeEmail: {
      enabled: true,
    },
    deleteUser: {
      enabled: true,
    },
  },
  plugins: [
    username(),
    adminPlugin({
      ac,
      roles,
      defaultRole: "user",
      adminRoles: ["admin"],
    }),
    openAPI(),
    passkey({
      rpID: frontendSettings.passkeyRpId,
      rpName: frontendSettings.passkeyRpName,
      origin: frontendSettings.origin,
    }),
    lastLoginMethod({ storeInDatabase: true }),
    genericOAuth({
      config: [
        ...(!frontendSettings.disablePlex && frontendSettings.plexClientId
          ? [
              plexOAuth({
                ...defaultPlexOptions,
                baseURL: frontendSettings.origin,
              }),
            ]
          : []),
        ...getGenericOAuthProviders(process.env),
      ],
    }),
  ],
  account: {
    accountLinking: {
      enabled: true,
      allowDifferentEmails: true,
      trustedProviders: [
        ...(frontendSettings.disablePlex ? [] : ["plex"]),
        ...getGenericOAuthProviders(process.env).map(
          (provider) => provider.providerId,
        ),
      ],
    },
    encryptOAuthTokens: true,
  },
  emailAndPassword: {
    enabled: !frontendSettings.disableEmailPassword,
    disableSignUp: !frontendSettings.enableEmailPasswordSignup,
  },
  socialProviders: {},
  trustedOrigins: (request) => [
    "https://localhost:9000",
    "https://192.168.1.*:9000",
    frontendSettings.origin,
    ...getRequestOrigins(request),
  ],
  advanced: {
    cookiePrefix: "riven",
    database: {
      generateId: false as const,
    },
  },
  telemetry: {
    enabled: false,
  },
  rateLimit: {
    customRules: {
      "/get-session": sessionCheckRateLimit,
      "/admin/has-permission": sessionCheckRateLimit,
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: Duration.fromObject({ minutes: 1 }).as("seconds"),
    },
  },
} satisfies BetterAuthOptions;

// oxlint-disable-next-line import/no-mutable-exports init-declarations
export let auth: Auth<
  typeof authConfig & { database: AdapterFactory<BetterAuthOptions> }
>;

export function initAuth(orm: MikroORM): typeof auth {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  auth ??= betterAuth({
    ...authConfig,
    database: mikroOrmAdapter(orm),
  });

  return auth;
}
