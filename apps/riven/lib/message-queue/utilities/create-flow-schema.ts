import z from "zod";

import type { services } from "#database/database.ts";
import type { MainRunnerMachineIntake } from "#state-machines/main-runner/index.ts";
import type { ValidPlugin } from "#types/plugins.ts";
import type { JobContext } from "./job-context.ts";
import type { Scope } from "@sentry/node";
import type { Job } from "bullmq";
import type { ZodNever, ZodObject, ZodOptional, ZodType } from "zod";

export const createFlowSchema = <
  Type extends string,
  Children extends ZodType,
  Output extends ZodType = ZodOptional<ZodNever>,
  Payload extends Record<string, ZodType> = Record<string, ZodNever>,
  Context extends (ZodObject & ZodType<JobContext>) | ZodOptional<ZodNever> =
    ZodOptional<ZodNever>,
>(
  type: Type,
  {
    children: childrenSchema = z.never().optional() as never,
    context: contextSchema = z.never().optional() as never,
    input: inputSchema = z.never().optional() as never,
    output: outputSchema = z.never().optional() as never,
  }: {
    children?: Children;
    context?: Context;
    input?: ZodObject<Payload>;
    output?: Output;
  },
) => {
  const childrenValuesSchema = z.record(z.string(), childrenSchema);

  return z.object({
    name: z.literal(type),
    input: inputSchema,
    children: childrenValuesSchema,
    context: contextSchema,
    output: outputSchema,
    processor: z.function({
      input: [
        z.object({
          job: z.custom<
            Omit<
              Job<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>>,
              "getChildrenValues"
            > & {
              getChildrenValues: () => Promise<
                z.infer<typeof childrenValuesSchema>
              >;
            }
          >(),
          signal: z.instanceof(AbortSignal).optional(),
          scope: z.custom<Scope>(),
          token: z.string().optional(),
        }),
        z.object({
          services: z.custom<typeof services>(),
          sendEvent: z.custom<MainRunnerMachineIntake>(),
          plugins: z.map(z.symbol(), z.custom<ValidPlugin>()),
        }),
      ],
      output: z.promise(outputSchema),
    }),
  });
};
