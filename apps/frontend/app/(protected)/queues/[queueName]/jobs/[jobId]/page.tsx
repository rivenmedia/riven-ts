import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { resolveLocale } from "#lib/utils/resolve-locale.ts";

import { getJob, getQueue } from "../../../_data/queue-data.ts";
// The live status and the fixture clock stay until the live views replace them
import { getLiveStatus, getNow } from "../../../_fixtures/fixture-data.ts";
import { decodeRouteParam } from "../../../_utilities/queue-routes.ts";
import { JobPage } from "./page.client";

export default async function JobRoute({
  params,
}: PageProps<"/queues/[queueName]/jobs/[jobId]">) {
  const [{ queueName: rawQueueName, jobId: rawJobId }, headersList] =
    await Promise.all([params, headers()]);

  const queueName = decodeRouteParam(rawQueueName);
  const [queue, job] = await Promise.all([
    getQueue(queueName),
    getJob(queueName, decodeRouteParam(rawJobId)),
  ]);

  if (!queue || !job) {
    notFound();
  }

  return (
    <JobPage
      job={job}
      queue={queue}
      liveStatus={getLiveStatus()}
      now={getNow()}
      locale={resolveLocale(headersList.get("accept-language"))}
    />
  );
}
