import { Field, ObjectType } from "type-graphql";

import { JobFlowEntry } from "./job-flow-entry.type.ts";
import { JobJson } from "./job-json.type.ts";
import { JobLogs } from "./job-logs.type.ts";
import { QueueJob } from "./queue-job.type.ts";

@ObjectType()
export class QueueJobDetail extends QueueJob {
  @Field(() => [String])
  public stacktrace!: string[];

  @Field(() => JobLogs)
  public logs!: JobLogs;

  @Field(() => JobJson)
  public data!: JobJson;

  @Field(() => JobJson, { nullable: true })
  public returnValue?: JobJson | undefined;

  @Field(() => [JobFlowEntry])
  public flow!: JobFlowEntry[];
}
