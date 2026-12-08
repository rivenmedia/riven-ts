import { DateTime } from "luxon";
import { headers } from "next/headers";

import { resolveLocale } from "#lib/utils/resolve-locale.ts";

import { getQueues } from "./_data/queue-data.ts";
import { QueuesOverviewPage } from "./page.client";

export default async function QueuesPage() {
  const [headersList, queues] = await Promise.all([headers(), getQueues()]);
  const locale = resolveLocale(headersList.get("accept-language"));

  return (
    <QueuesOverviewPage
      queues={queues}
      serverNow={DateTime.utc().toISO()}
      locale={locale}
    />
  );
}
