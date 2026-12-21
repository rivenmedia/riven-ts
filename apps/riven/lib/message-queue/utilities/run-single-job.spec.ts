import { expect, vi } from "vitest";

import { it } from "#__tests__/test-context.ts";

import { createQueue } from "./create-queue.ts";
import { runSingleJob } from "./run-single-job.ts";

it("stops waiting for a job that has been removed", async ({
  onTestFinished,
}) => {
  const queue = createQueue("process-media-item");

  onTestFinished(async () => {
    await queue.close();
  });

  const job = await queue.add("job", {});
  const getStateSpy = vi.spyOn(job, "getState");

  const result = runSingleJob(job);

  // By the second poll, the job is also being waited for through its queue events
  await vi.waitFor(() => {
    expect(getStateSpy).toHaveBeenCalledTimes(2);
  });

  await queue.remove(String(job.id));

  await expect(result).rejects.toThrow(`Job ${String(job.id)} was removed`);
});
