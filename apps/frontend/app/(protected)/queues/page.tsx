import { DateTime } from "luxon";
import { headers } from "next/headers";

import { resolveLocale } from "#lib/utils/resolve-locale.ts";

import { getQueues, getThroughput } from "./_data/queue-data.ts";
import { parseRangeParam } from "./_utilities/throughput-ranges.ts";
import { QueuesOverviewPage } from "./page.client";

export default async function QueuesPage({
  searchParams,
}: PageProps<"/queues">) {
  const { range } = await searchParams;
  const [headersList, queues, throughput] = await Promise.all([
    headers(),
    getQueues(),
    getThroughput(undefined, parseRangeParam(range)),
  ]);
  const locale = resolveLocale(headersList.get("accept-language"));

  return (
    <QueuesOverviewPage
      queues={queues}
      throughput={throughput}
      serverNow={DateTime.utc().toISO()}
      locale={locale}
    />
  );
}
