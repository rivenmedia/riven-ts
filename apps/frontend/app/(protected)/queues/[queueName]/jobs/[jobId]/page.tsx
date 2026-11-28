import { DateTime } from "luxon";
import { headers } from "next/headers";
import { notFound, unauthorized } from "next/navigation";

import { authClient } from "#lib/auth/client.ts";
import { resolveLocale } from "#lib/utils/resolve-locale.ts";

import { getJob, getQueue } from "../../../_data/queue-data.ts";
// The live status and the fixture clock stay until the live views replace them
import { getLiveStatus } from "../../../_fixtures/fixture-data.ts";
import { decodeRouteParam } from "../../../_utilities/queue-routes.ts";
import { JobPage } from "./page.client";

export default async function JobRoute({
  params,
}: PageProps<"/queues/[queueName]/jobs/[jobId]">) {
  const [{ queueName: rawQueueName, jobId: rawJobId }, headersList] =
    await Promise.all([params, headers()]);

  const queueName = decodeRouteParam(rawQueueName);
  const authData = await authClient.getSession({
    fetchOptions: {
      throw: true,
    },
  });

  if (!authData?.user) {
    unauthorized();
  }

  const [queue, job, { data: canManage }] = await Promise.all([
    getQueue(queueName),
    getJob(queueName, decodeRouteParam(rawJobId)),
    authClient.admin.hasPermission({
      permissions: { queue: ["manage"] },
      userId: authData.user.id,
    }),
  ]);

  if (!queue || !job) {
    notFound();
  }

  return (
    <JobPage
      job={job}
      queue={queue}
      liveStatus={getLiveStatus()}
      canManage={Boolean(canManage?.success)}
      now={DateTime.utc().toISO()}
      locale={resolveLocale(headersList.get("accept-language"))}
    />
  );
}
