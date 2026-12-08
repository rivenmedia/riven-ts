import { DateTime } from "luxon";
import { headers } from "next/headers";
import { notFound, unauthorized } from "next/navigation";

import { authClient } from "#lib/auth/client.ts";
import { resolveLocale } from "#lib/utils/resolve-locale.ts";

import { getJobs, getQueue, getThroughput } from "../_data/queue-data.ts";
import { parseJobStateParam } from "../_utilities/job-states.ts";
import {
  decodeRouteParam,
  parsePageParam,
} from "../_utilities/queue-routes.ts";
import { parseRangeParam } from "../_utilities/throughput-ranges.ts";
import { QueuePage } from "./page.client";

export default async function QueueRoute({
  params,
  searchParams,
}: PageProps<"/queues/[queueName]">) {
  const [{ queueName: rawQueueName }, search, headersList] = await Promise.all([
    params,
    searchParams,
    headers(),
  ]);

  const authData = await authClient.getSession({
    fetchOptions: {
      throw: true,
    },
  });

  if (!authData?.user) {
    unauthorized();
  }

  const [queue, { data: canManage }] = await Promise.all([
    getQueue(decodeRouteParam(rawQueueName)),
    authClient.admin.hasPermission({
      permissions: { queue: ["manage"] },
      userId: authData.user.id,
    }),
  ]);

  if (!queue) {
    notFound();
  }

  const { state: stateParam, page: pageParam, range: rangeParam } = search;
  const state = parseJobStateParam(stateParam);
  const [jobPage, throughput] = await Promise.all([
    getJobs(queue.name, state, parsePageParam(pageParam)),
    // Fetch queues record no throughput
    queue.kind === "fetch"
      ? undefined
      : getThroughput(queue.name, parseRangeParam(rangeParam)),
  ]);

  return (
    <QueuePage
      queue={queue}
      state={state}
      jobPage={jobPage}
      throughput={throughput}
      canManage={Boolean(canManage?.success)}
      serverNow={DateTime.utc().toISO()}
      locale={resolveLocale(headersList.get("accept-language"))}
    />
  );
}
