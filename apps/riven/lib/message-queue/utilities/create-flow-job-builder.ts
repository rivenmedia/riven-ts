import assert from "node:assert";
import z, { ZodNever, ZodObject, ZodOptional } from "zod";

import type { FlowChildJob, FlowJob, ParentOptions } from "bullmq";
import type { ZodLiteral, ZodType } from "zod";

type PartialJobOptions = Partial<Omit<FlowJob, "name" | "queueName" | "data">>;

type FlowSchema = ZodObject<{
  name: ZodLiteral<string>;
  input?: ZodType;
  context?: ZodType;
}>;

type DeclaredContext<T extends FlowSchema> = T["shape"] extends {
  context: infer C extends ZodObject;
}
  ? z.infer<C>
  : never;

type ContextOpts<T extends FlowSchema> = Omit<
  NonNullable<PartialJobOptions["opts"]>,
  "rivenContext"
> & {
  rivenContext: DeclaredContext<T>;
};

type OptsFor<T extends FlowSchema> = [DeclaredContext<T>] extends [never]
  ? PartialJobOptions["opts"]
  : ContextOpts<T>;

type JobOptionsArgs<T extends FlowSchema, O> = [DeclaredContext<T>] extends [
  never,
]
  ? [jobOptions?: PartialJobOptions & { opts?: O }]
  : [
      jobOptions: Omit<PartialJobOptions, "opts"> & {
        opts: ContextOpts<T> & O;
      },
    ];

export const createFlowJobBuilder = <T extends FlowSchema>(schema: T) => {
  const inputIsNever =
    schema.shape.input instanceof ZodOptional &&
    schema.shape.input.def.innerType instanceof ZodNever;

  const contextSchema =
    schema.shape.context instanceof ZodObject ? schema.shape.context : null;

  const jobSchema = z.object({
    queueName: schema.shape.name,
    data: schema.shape.input,
  });

  const [queueName] = schema.shape.name.def.values;

  assert.ok(queueName, `No queue found for flow: ${schema.shape.name.value}`);

  return <O extends OptsFor<T>>(
    name: string,
    ...args: z.input<T>["input"] extends Record<string, never>
      ? JobOptionsArgs<T, O>
      : [data: z.input<T>["input"], ...JobOptionsArgs<T, O>]
  ): O extends { parent: ParentOptions } ? FlowChildJob : FlowJob => {
    const baseJob = jobSchema.parse({
      queueName,
      ...(!inputIsNever && { data: args[0] }),
    });

    const jobOptions = args[Number(!inputIsNever)] as
      | PartialJobOptions
      | undefined;

    return {
      ...baseJob,
      name,
      ...jobOptions,
      ...(contextSchema && {
        opts: {
          ...jobOptions?.opts,
          rivenContext: contextSchema.parse(jobOptions?.opts?.rivenContext),
        },
      }),
    };
  };
};
