import { headers } from "next/headers";

import { resolveLocale } from "#lib/utils/resolve-locale.ts";

import { getQueues } from "./_data/queue-data.ts";
// The live status and the fixture clock stay until the live views replace them
import { getLiveStatus } from "./_fixtures/fixture-data.ts";
import { QueuesOverviewPage } from "./page.client";

export default async function QueuesPage() {
  const [headersList, queues] = await Promise.all([headers(), getQueues()]);
  const locale = resolveLocale(headersList.get("accept-language"));

  return (
    <QueuesOverviewPage
      queues={queues}
      liveStatus={getLiveStatus()}
      locale={locale}
    />
  );
}
