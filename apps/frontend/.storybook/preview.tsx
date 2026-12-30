import "#lib/styles/themes/all.css";
import "#lib/styles/globals.css";
import { resetApolloClientSingletons } from "@apollo/client-integration-nextjs";
import addonA11y from "@storybook/addon-a11y";
import addonDocs from "@storybook/addon-docs";
import addonVitest from "@storybook/addon-vitest";
import { definePreview } from "@storybook/nextjs-vite";
import { headers } from "@storybook/nextjs-vite/headers.mock";
import mswAddon from "msw-storybook-addon";
import { setupWorker } from "msw/browser";
import { http } from "msw/http";
import { passthrough } from "msw/utils/passthrough";
import { Suspense, useLayoutEffect } from "react";
import { toast } from "sonner";
import addonVis from "storybook-addon-vis";
import { expect, mocked, sb } from "storybook/test";
import { themes } from "storybook/theming";

import { i18n } from "#.storybook/i18n.ts";
import { manualScrape } from "#app/(protected)/details/media/[type]/[id]/_components/item-action-toolbar/actions/manual-scrape/_actions/manual-scrape.action.ts";
import { selectStream } from "#app/(protected)/details/media/[type]/[id]/_components/item-action-toolbar/actions/manual-scrape/_actions/select-stream.action.ts";
import { cleanQueue } from "#app/(protected)/queues/[queueName]/_actions/clean-queue.action.ts";
import { pauseQueue } from "#app/(protected)/queues/[queueName]/_actions/pause-queue.action.ts";
import { removeJobs } from "#app/(protected)/queues/[queueName]/_actions/remove-jobs.action.ts";
import { resumeQueue } from "#app/(protected)/queues/[queueName]/_actions/resume-queue.action.ts";
import { retryJobs } from "#app/(protected)/queues/[queueName]/_actions/retry-jobs.action.ts";
import { useNow } from "#app/(protected)/queues/_hooks/use-now.ts";
import { fontMono, fontSansSerif, fontSerif } from "#app/fonts.ts";
import { Providers } from "#components/providers.tsx";
import { useLiveConnection } from "#components/providers/live-connection/live-connection.tsx";
import { resetLiveConnection } from "#components/providers/live-connection/ws-client.ts";
import { getSessionHandler } from "#mocks/handlers/get-session.handler.ts";
import { remoteAssetHandlers } from "#mocks/handlers/remote-assets.handler.ts";

import { WithI18n } from "./decorators/with-i18n.tsx";
import { WithReducedMotionCheck } from "./decorators/with-reduced-motion-check.tsx";
import { normaliseEnvironment } from "./test-utils/normalise-environment.ts";
import {
  prepareAutoSnapshot,
  resetAutoSnapshot,
  trackPendingRequests,
} from "./test-utils/visual-testing.ts";

import type { resetClient } from "#lib/graphql/__mocks__/client.ts";
import type { SnapshotParameters } from "./test-utils/visual-testing.ts";

// Storybook resolves mock paths with Node's require.resolve from its own package, so subpath imports don't work here
sb.mock(import("../lib/graphql/client.ts"));
sb.mock(import("../lib/graphql/service-client.ts"));
sb.mock(import("../lib/enabled-features.ts"));

sb.mock(import("next/cache"));

// Spied so stories can hold a connection state, such as disconnected, that a real socket only reaches after its retries
sb.mock(import("../components/providers/live-connection/live-connection.tsx"), {
  spy: true,
});
// Spied so stories can keep relative times at the fixtures' clock
sb.mock(import("../app/(protected)/queues/_hooks/use-now.ts"), { spy: true });
// Spied so stories can answer the queue actions, or hold one pending, without a request that never settles stalling the snapshot
sb.mock(
  import("../app/(protected)/queues/[queueName]/_actions/retry-jobs.action.ts"),
  { spy: true },
);
sb.mock(
  import("../app/(protected)/queues/[queueName]/_actions/remove-jobs.action.ts"),
  { spy: true },
);
sb.mock(
  import("../app/(protected)/queues/[queueName]/_actions/pause-queue.action.ts"),
  { spy: true },
);
sb.mock(
  import("../app/(protected)/queues/[queueName]/_actions/resume-queue.action.ts"),
  { spy: true },
);
sb.mock(
  import("../app/(protected)/queues/[queueName]/_actions/clean-queue.action.ts"),
  { spy: true },
);
// Spied so stories can answer a manual scrape and a stream selection, or hold one pending, without a running Riven
sb.mock(
  import("../app/(protected)/details/media/[type]/[id]/_components/item-action-toolbar/actions/manual-scrape/_actions/manual-scrape.action.ts"),
  { spy: true },
);
sb.mock(
  import("../app/(protected)/details/media/[type]/[id]/_components/item-action-toolbar/actions/manual-scrape/_actions/select-stream.action.ts"),
  { spy: true },
);

/**
 * Gives the mocked GraphQL client a fresh cache, so data doesn't leak between stories.
 *
 * The mock is served in place of the real module, so it must be imported via the real path to share its instance.
 */
const resetMockGraphqlClient = async () => {
  const mockGraphqlClient =
    (await import("#lib/graphql/client.ts")) as unknown as {
      resetClient: typeof resetClient;
    };

  mockGraphqlClient.resetClient();
};

normaliseEnvironment();

declare module "@storybook/nextjs-vite" {
  interface Parameters {
    snapshot?: SnapshotParameters;
  }
}

declare module "storybook/test" {
  interface Expect {
    assert: (value: unknown, message?: string) => asserts value;
    fail: (message?: string) => never;
  }
}

Object.assign(expect, {
  assert: (value: unknown): asserts value => {
    if (!value) {
      expect(value)
        .toBeDefined()
        .catch(() => {
          /* empty */
        });
    }
  },
});

const locales = [
  { value: "en-GB", title: "English (GB)" },
  { value: "en-US", title: "English (US)" },
  { value: "fr-FR", title: "Français" },
  { value: "fa-IR", title: "فارسی" },
] as const;

export type Locale = (typeof locales)[number]["value"];

declare module "storybook/internal/csf" {
  interface Parameters {
    i18n?: typeof i18n;
  }

  interface Globals {
    locale: Locale;
  }
}

export const preview = definePreview({
  tags: ["autodocs", "snapshot"],
  addons: [
    addonA11y(),
    addonDocs(),
    addonVitest(),
    mswAddon(async () => {
      const worker = setupWorker(
        getSessionHandler,
        ...remoteAssetHandlers,
        // Requests to Storybook's own server, whatever its host and port, such as the modules Vite loads lazily
        // (e.g. `/@id/virtual:next/image`), which MSW doesn't recognise as assets
        http.get("/*", passthrough),
      );

      await worker.start({ onUnhandledFrame: "error", quiet: true });

      return worker;
    }),
    addonVis({
      auto: prepareAutoSnapshot,
      createMissingBaseline: !import.meta.env.CI,
    }),
  ],
  parameters: {
    i18n,
    controls: {
      matchers: {
        color: /(background|color)$/iu,
        date: /Date$/iu,
      },
    },
    nextjs: {
      appDirectory: true,
    },
    a11y: {
      // 'todo' - show a11y violations in the test UI only
      // 'error' - fail CI on a11y violations
      // 'off' - skip a11y checks entirely
      test: "todo",
    },
    docs: {
      theme: themes.normal,
    },
    backgrounds: {
      disable: true,
    },
  },
  globalTypes: {
    locale: {
      name: "Locale",
      description: "Internationalization locale",
      toolbar: {
        icon: "globe",
        items: [...locales],
      },
    },
  },
  initialGlobals: {
    locale: "en-GB",
  },
  decorators: [
    WithReducedMotionCheck,
    WithI18n,
    (Story) => {
      useLayoutEffect(() => {
        // Add the font variables to the html tag
        document.documentElement.classList.add(
          fontSansSerif.variable,
          fontMono.variable,
          fontSerif.variable,
          "dark",
        );
      }, []);

      return (
        <Providers>
          <Suspense>
            <Story />
          </Suspense>
        </Providers>
      );
    },
  ],
  async beforeEach({ globals, msw }) {
    resetAutoSnapshot();
    trackPendingRequests(msw);

    // Clear the Apollo Client caches to prevent stale data between stories
    resetApolloClientSingletons();

    // Start each story with a fresh graphql-ws client, so no connection state or retries carry over
    resetLiveConnection();

    // Storybook only clears module mocks between stories, so a story's implementation would carry over to the next
    mocked(useLiveConnection).mockReset();
    mocked(useNow).mockReset();

    for (const action of [
      retryJobs,
      removeJobs,
      pauseQueue,
      resumeQueue,
      cleanQueue,
      manualScrape,
      selectStream,
    ]) {
      mocked(action).mockReset();
    }

    await resetMockGraphqlClient();

    toast.dismiss();

    headers().append("accept-language", globals.locale);
  },
});

export default preview;
