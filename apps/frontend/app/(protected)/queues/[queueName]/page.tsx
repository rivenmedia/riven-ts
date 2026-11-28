import { DateTime } from "luxon";
import { headers } from "next/headers";
import { notFound, unauthorized } from "next/navigation";

import { authClient } from "#lib/auth/client.ts";
import { resolveLocale } from "#lib/utils/resolve-locale.ts";

import { getJobs, getQueue } from "../_data/queue-data.ts";
// The live status and the fixture clock stay until the live views replace them
import { getLiveStatus } from "../_fixtures/fixture-data.ts";
import { parseJobStateParam } from "../_utilities/job-states.ts";
import {
  decodeRouteParam,
  parsePageParam,
} from "../_utilities/queue-routes.ts";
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

  const { state: stateParam, page: pageParam } = search;
  const state = parseJobStateParam(stateParam);
  const jobPage = await getJobs(queue.name, state, parsePageParam(pageParam));

  return (
    <QueuePage
      queue={queue}
      state={state}
      jobPage={jobPage}
      liveStatus={getLiveStatus()}
      canManage={Boolean(canManage?.success)}
      now={DateTime.utc().toISO()}
      locale={resolveLocale(headersList.get("accept-language"))}
    />
  );
}
