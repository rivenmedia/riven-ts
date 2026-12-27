import { buildSchema } from "@repo/core-util-graphql-schema";

import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginCacheControl } from "@apollo/server/plugin/cacheControl";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { ApolloServerPluginLandingPageLocalDefault } from "@apollo/server/plugin/landingPage/default";
import { expressMiddleware } from "@as-integrations/express5";
import { RequestContext } from "@mikro-orm/core";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import cors from "cors";
import express from "express";
import { useServer } from "graphql-ws/use/ws";
import { createServer } from "node:http";
import { URL } from "node:url";
import { WebSocketServer } from "ws";
import { fromPromise } from "xstate";

import { initAuth } from "#auth/auth.ts";
import { services } from "#database/database.ts";
import { initApolloClient } from "#graphql/apollo-client.ts";
import { authChecker } from "#graphql/auth/auth-checker.ts";
import { buildContextFunction } from "#graphql/build-context-function.ts";
import { pubSub } from "#graphql/pubsub.ts";
import { resolvers } from "#graphql/resolvers/index.ts";
import { isMockTestMode } from "#mocks/utilities/is-mock-test-mode.ts";
import { invalidateRankingEngine } from "#ranking/ranking-engine.ts";
import { RankingManager } from "#ranking/ranking-manager.ts";
import { SettingsManager } from "#settings/settings-manager.ts";
import { buildSettingsSections } from "#settings/settings-sections.ts";
import { logger } from "#utilities/logger/logger.ts";
import { redisCache } from "#utilities/redis-cache.ts";
import { coreEnvironment, settings } from "#utilities/settings.ts";

import type { ApolloServerContext } from "#graphql/context.ts";
import type {
  mainRunnerMachine,
  MainRunnerMachineIntake,
} from "#state-machines/main-runner/index.ts";
import type { InstalledPlugin, ValidPluginMap } from "#types/plugins.ts";
import type { MikroORM } from "@mikro-orm/core";
import type { GraphQLContext } from "@repo/util-plugin-sdk/types/graphql-context";
import type { RequestHandler } from "express";
import type { ActorRefFromLogic } from "xstate";

const authErrorCodes = new Set<unknown>(["UNAUTHENTICATED", "UNAUTHORIZED"]);

export interface StartGQLServerInput {
  orm: MikroORM;
  mainRunnerRef: ActorRefFromLogic<typeof mainRunnerMachine>;
  validPlugins: ValidPluginMap;
  /** Every installed plugin, enabled or not. */
  installedPlugins: InstalledPlugin[];
  /** The raw plugin environment settings, keyed by package name. */
  pluginEnvironment: ReadonlyMap<string, Readonly<Record<string, string>>>;
}

export interface StartGQLServerOutput {
  server: ApolloServer<ApolloServerContext>;
  url: string;
}

export const startGqlServer = fromPromise<
  StartGQLServerOutput,
  StartGQLServerInput
>(
  async ({
    input: {
      orm,
      mainRunnerRef,
      validPlugins,
      installedPlugins,
      pluginEnvironment,
    },
  }) => {
    const pluginResolvers = validPlugins
      .values()
      .flatMap(({ config }) => config.resolvers)
      .toArray();

    const app = express();

    app.disable("x-powered-by");

    const httpServer = createServer((...args) => {
      app(...args);
    });

    const graphqlPath = "/graphql";

    const wsServer = new WebSocketServer({
      server: httpServer,
      path: graphqlPath,
    });

    const schema = await buildSchema({
      resolvers: [...resolvers, ...pluginResolvers],
      pubSub,
      authChecker,
    });

    const sendEvent: MainRunnerMachineIntake = (event) => {
      mainRunnerRef.send(event);
    };

    const sendExternalEvent: GraphQLContext["sendEvent"] = (event) => {
      if (!event.type.startsWith("riven-external.")) {
        throw new Error(
          "Only `riven-external.` events can be sent from the GraphQL server",
        );
      }

      mainRunnerRef.send(event);
    };

    const settingsManager = new SettingsManager({
      settingsService: services.settingsService,
      sections: buildSettingsSections({
        installedPlugins,
        pluginEnvironment,
        coreEnvironment,
        rankingProfileService: services.rankingProfileService,
        settingsService: services.settingsService,
      }),
      installedPlugins,
      coreEnvironment,
      onHotSectionChange: () => {
        invalidateRankingEngine();
      },
    });

    const rankingManager = new RankingManager({
      rankingProfileService: services.rankingProfileService,
      settingsService: services.settingsService,
    });

    const context = buildContextFunction(
      sendEvent,
      sendExternalEvent,
      validPlugins,
      settingsManager,
      rankingManager,
    );

    const serverCleanup = useServer(
      {
        schema,
        context: async ({ extra: { request }, connectionParams }) => {
          const headers = fromNodeHeaders(request.headers);
          const authorization = connectionParams?.["authorization"];

          if (typeof authorization === "string") {
            headers.set("authorization", authorization);
          }

          return RequestContext.create(orm.em, async () => context(headers));
        },
      },
      wsServer,
    );

    const server = new ApolloServer<ApolloServerContext>({
      cache: redisCache,
      schema,
      introspection: true,
      // Stops it from killing riven before cleanup sequence is over
      stopOnTerminationSignals: false,
      plugins: [
        ApolloServerPluginLandingPageLocalDefault(),
        {
          async requestDidStart({ request: { operationName } }) {
            if (operationName) {
              logger.silly(`Received ${operationName}`, {
                "riven.gql.operation-name": operationName,
              });
            }

            return Promise.resolve();
          },
        },
        ApolloServerPluginDrainHttpServer({ httpServer }),
        {
          serverWillStart() {
            return Promise.resolve({
              async drainServer() {
                await serverCleanup.dispose();
              },
            });
          },
        },
        ApolloServerPluginCacheControl(),
      ],
      formatError(formattedError, error) {
        const level = authErrorCodes.has(formattedError.extensions?.["code"])
          ? "debug"
          : "error";

        logger.log(level, "GraphQL Error:", { err: error });

        return formattedError;
      },
    });

    await server.start();

    const auth = initAuth(orm);
    const withRequestContext: RequestHandler = (_req, _res, next) => {
      RequestContext.create(orm.em, next);
    };

    if (isMockTestMode()) {
      const { createE2eControlRouter } =
        await import("#mocks/e2e/control-router.ts");

      app.use(
        "/__e2e__",
        express.json(),
        createE2eControlRouter({
          orm,
          services,
          settingsManager,
          isStarted: () => mainRunnerRef.getSnapshot().matches("Running"),
        }),
      );
    }

    app.all("/api/auth/*splat", withRequestContext, toNodeHandler(auth));

    app.use(
      graphqlPath,
      cors(),
      express.json(),
      withRequestContext,
      expressMiddleware(server, {
        context: async ({ req }) => context(fromNodeHeaders(req.headers)),
      }),
    );

    const url = new URL(
      graphqlPath,
      `http://${settings.host}:${settings.port.toString()}`,
    );

    await new Promise<void>((resolve) => {
      httpServer.listen(
        {
          host: url.hostname,
          port: url.port,
        },
        resolve,
      );
    });

    const address = httpServer.address();

    if (address !== null && typeof address === "object") {
      url.port = address.port.toString();
    }

    initApolloClient(url);

    return {
      server,
      url: url.toString(),
    };
  },
);
