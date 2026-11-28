import { randomUUID } from "node:crypto";
import { expect, expectTypeOf, it } from "vitest";
import { ZodError } from "zod";

import { createFlowJobBuilder } from "./create-flow-job-builder.ts";
import { createFlowSchema } from "./create-flow-schema.ts";
import { JobContext } from "./job-context.ts";

import type { FlowChildJob, FlowJob } from "bullmq";
import type { UUID } from "node:crypto";

const createContextFlowJob = createFlowJobBuilder(
  createFlowSchema("context-flow", {
    context: JobContext.required({ mediaItemId: true }),
  }),
);

it("requires opts.rivenContext when the schema declares a context", () => {
  expectTypeOf(createContextFlowJob)
    .parameter(1)
    .toHaveProperty("opts")
    .toHaveProperty("rivenContext")
    .toEqualTypeOf<{ mediaItemId: UUID }>();

  // @ts-expect-error - rivenContext is required
  createContextFlowJob.bind(null, "job", {});
});

it("sets the parsed context on the job", () => {
  const rivenContext = { mediaItemId: randomUUID() };

  const job = createContextFlowJob("job", { opts: { rivenContext } });

  expect(job.opts?.rivenContext).toStrictEqual(rivenContext);
});

it("returns a child job when a context-declared job has a parent", () => {
  const rivenContext = { mediaItemId: randomUUID() };

  expectTypeOf(
    createContextFlowJob("job", {
      opts: { rivenContext, parent: { id: "parent", queue: "bull:queue" } },
    }),
  ).toEqualTypeOf<FlowChildJob>();

  expectTypeOf(
    createContextFlowJob("job", { opts: { rivenContext } }),
  ).toEqualTypeOf<FlowJob>();
});

it("throws a ZodError when the context is missing", () => {
  expect(() =>
    // @ts-expect-error - rivenContext is required
    createContextFlowJob("job"),
  ).toThrow(ZodError);
});
